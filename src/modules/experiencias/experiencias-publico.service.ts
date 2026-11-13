import { Injectable } from '@nestjs/common';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { hoyEnBogota } from './domain/fechas.js';
import { armarExperiencia, armarPublico, armarResumen } from './domain/mapeo.js';
import { normalizarSolicitud, validarSolicitud } from './domain/solicitud.js';
import type { EventoEstablecimiento } from './domain/vocabularios.js';
import type { FiltroCatalogoDto, NuevaSolicitudDto } from './dto/experiencias.dto.js';
import type { EstablecimientoDto, EstablecimientoResumenDto } from './dto/experiencias-respuestas.dto.js';
import { ErroresExperiencias } from './experiencias.errores.js';
import { ExperienciasRepository } from './experiencias.repository.js';

/** Lectura pública (catálogo y perfil) y lo que puede hacer un visitante sin cuenta: pedir información y medir interés. */
@Injectable()
export class ExperienciasPublicoService {
  constructor(private readonly repo: ExperienciasRepository) {}

  /** Establecimientos publicados, con filtros y orden (contrato §3.4). */
  async catalogo(filtro: FiltroCatalogoDto): Promise<Pagina<EstablecimientoResumenDto>> {
    const ventana = resolverPagina(filtro, 12);
    const { filas, total } = await this.repo.catalogo(filtro, ventana);
    return armarPagina(filas.map(armarResumen), total, ventana);
  }

  /** Perfil con sus experiencias activas. Un establecimiento no publicado es 404 (no se revela que existe). */
  async detalle(slug: string): Promise<EstablecimientoDto> {
    const fila = await this.repo.detallePublico(slug);
    if (!fila) throw ErroresExperiencias.establecimientoNoEncontrado();
    const experiencias = await this.repo.experienciasDe(fila.id, true);
    const hoy = hoyEnBogota();
    return armarPublico(
      fila,
      experiencias.map((e) => armarExperiencia(e, hoy)),
    );
  }

  /** X3. Sin cuenta: se valida todo, la experiencia debe ser activa y del establecimiento, y se exige el consentimiento. */
  async enviarSolicitud(slug: string, dto: NuevaSolicitudDto): Promise<void> {
    const establecimientoId = await this.repo.idPublicadoPorSlug(slug);
    if (!establecimientoId) throw ErroresExperiencias.establecimientoNoEncontrado();

    const entrada = normalizarSolicitud(dto);
    const errores = validarSolicitud(entrada, hoyEnBogota());
    if (entrada.experienciaId) {
      const disponible =
        esUuid(entrada.experienciaId) &&
        (await this.repo.experienciaActivaDe(establecimientoId, entrada.experienciaId));
      if (!disponible) errores['experienciaId'] = 'Esa experiencia no está disponible en este establecimiento';
    }
    if (Object.keys(errores).length) throw ErroresExperiencias.validacion(errores);
    await this.repo.insertarSolicitud(establecimientoId, entrada);
  }

  /** X4. Medición anónima: solo cuenta. */
  async registrarEvento(slug: string, tipo: EventoEstablecimiento): Promise<void> {
    const establecimientoId = await this.repo.idPublicadoPorSlug(slug);
    if (!establecimientoId) throw ErroresExperiencias.establecimientoNoEncontrado();
    await this.repo.insertarEvento(establecimientoId, tipo);
  }
}
