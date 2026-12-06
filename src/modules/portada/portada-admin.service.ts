import { Injectable } from '@nestjs/common';
import { validarFoto } from '../../common/archivos/foto.js';
import { errorFoto, type ArchivoSubido } from '../../common/archivos/subida-foto.js';
import { esUuid } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  aplicarCambios,
  errorDeOrden,
  hayCambios,
  MAX_SLIDES,
  SLIDE_NUEVO,
  validarSlide,
  type CambiosSlide,
  type ContenidoSlide,
} from './domain/slide.js';
import type { PortadaAdminDto, SlideAdminDto } from './dto/portada-respuestas.dto.js';
import { ErroresPortada } from './portada.errores.js';
import { PortadaRepository, type ConfigPortada } from './portada.repository.js';

/**
 * Administración del carrusel de la portada: configuración (intervalo y avance automático), diapositivas (crear, editar,
 * borrar, reordenar) y su foto de fondo (se guarda en la base, no en disco: el contenedor se recrea en cada despliegue).
 *
 * Crear, borrar y reordenar bloquean la fila de configuración (`bloquearPortada`): quedan en fila, así el máximo de 10 y el
 * orden 1..n sin huecos se mantienen aunque lleguen peticiones simultáneas. Editar o cambiar la foto bloquean solo su
 * diapositiva.
 */
@Injectable()
export class PortadaAdminService {
  constructor(
    private readonly repo: PortadaRepository,
    private readonly db: DatabaseService,
  ) {}

  /** Configuración y TODAS las diapositivas (activas e inactivas), en orden. */
  portada(): Promise<PortadaAdminDto> {
    return this.leerPortada(this.db);
  }

  /** Cambia el intervalo y/o el avance automático (al menos uno; ya validados por el DTO). */
  async guardarConfig(cambios: Partial<ConfigPortada>): Promise<PortadaAdminDto> {
    if (cambios.intervaloSegundos === undefined && cambios.autoplay === undefined) throw ErroresPortada.sinCambios();
    return this.db.transaccion(async (tx) => {
      await this.repo.bloquearPortada(tx);
      await this.repo.guardarConfig(tx, cambios);
      return this.leerPortada(tx);
    });
  }

  /** Crea una diapositiva al final. `PORTADA_LLENA` si ya hay 10. */
  async crear(cambios: CambiosSlide): Promise<SlideAdminDto> {
    const slide = this.validada(aplicarCambios(SLIDE_NUEVO, cambios));
    return this.db.transaccion(async (tx) => {
      await this.repo.bloquearPortada(tx);
      if ((await this.repo.contar(tx)) >= MAX_SLIDES) throw ErroresPortada.portadaLlena();
      const id = await this.repo.crear(tx, slide);
      return this.encontrada(await this.repo.slideAdmin(id, tx));
    });
  }

  /** Cambia los campos que vengan (al menos uno). Se valida el resultado: el botón queda completo o sin botón. */
  async actualizar(id: string, cambios: CambiosSlide): Promise<SlideAdminDto> {
    if (!esUuid(id)) throw ErroresPortada.slideNoEncontrado();
    if (!hayCambios(cambios)) throw ErroresPortada.sinCambios();
    return this.db.transaccion(async (tx) => {
      const actual = await this.repo.bloquearSlide(tx, id);
      if (!actual) throw ErroresPortada.slideNoEncontrado();
      await this.repo.actualizar(tx, id, this.validada(aplicarCambios(actual, cambios)));
      return this.encontrada(await this.repo.slideAdmin(id, tx));
    });
  }

  /** Borra la diapositiva (y su foto subida); las demás quedan con `orden` 1..n sin huecos. */
  async eliminar(id: string): Promise<void> {
    if (!esUuid(id)) throw ErroresPortada.slideNoEncontrado();
    await this.db.transaccion(async (tx) => {
      await this.repo.bloquearPortada(tx);
      if (!(await this.repo.eliminar(tx, id))) throw ErroresPortada.slideNoEncontrado();
      await this.repo.compactar(tx);
    });
  }

  /** Nuevo orden: `ids` debe ser EXACTAMENTE el conjunto de diapositivas existentes (sin repetidas, extrañas ni faltantes). */
  async reordenar(ids: readonly string[]): Promise<PortadaAdminDto> {
    return this.db.transaccion(async (tx) => {
      await this.repo.bloquearPortada(tx);
      const error = errorDeOrden(ids, await this.repo.ids(tx));
      if (error) throw ErroresPortada.validacion({ ids: error });
      await this.repo.reordenar(tx, ids);
      return this.leerPortada(tx);
    });
  }

  /**
   * Guarda o reemplaza la foto de fondo: tipo por los bytes (JPEG, PNG o WebP), máximo 2 MB. Sube la versión (la URL pública
   * cambia). Con la diapositiva bloqueada: dos subidas simultáneas no se pisan a medias.
   */
  async subirImagen(adminId: string, id: string, archivo: ArchivoSubido | undefined): Promise<SlideAdminDto> {
    if (!esUuid(id)) throw ErroresPortada.slideNoEncontrado();
    const foto = validarFoto(archivo);
    if (!foto.ok) throw errorFoto(foto.mensaje);
    return this.db.transaccion(async (tx) => {
      if (!(await this.repo.bloquearSlide(tx, id))) throw ErroresPortada.slideNoEncontrado();
      await this.repo.guardarImagen(tx, id, foto.tipo, foto.datos, adminId);
      return this.encontrada(await this.repo.slideAdmin(id, tx));
    });
  }

  /** Quita la foto subida Y el enlace: la diapositiva queda sin foto (`imagen: null`). Idempotente. */
  async quitarImagen(id: string): Promise<SlideAdminDto> {
    if (!esUuid(id)) throw ErroresPortada.slideNoEncontrado();
    return this.db.transaccion(async (tx) => {
      if (!(await this.repo.bloquearSlide(tx, id))) throw ErroresPortada.slideNoEncontrado();
      await this.repo.quitarImagen(tx, id);
      return this.encontrada(await this.repo.slideAdmin(id, tx));
    });
  }

  private async leerPortada(ejecutor: Consulta): Promise<PortadaAdminDto> {
    const config = await this.repo.config(ejecutor);
    return { ...config, slides: await this.repo.slidesAdmin(ejecutor) };
  }

  private validada(slide: ContenidoSlide): ContenidoSlide {
    const errores = validarSlide(slide);
    if (Object.keys(errores).length) throw ErroresPortada.validacion(errores);
    return slide;
  }

  private encontrada(slide: SlideAdminDto | undefined): SlideAdminDto {
    if (!slide) throw ErroresPortada.slideNoEncontrado();
    return slide;
  }
}
