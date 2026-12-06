import { Injectable } from '@nestjs/common';
import type { FotoGuardada, VersionesConocidas } from '../../common/archivos/servir-foto.js';
import { esUuid } from '../../common/utils/texto.js';
import type { PortadaPublicaDto } from './dto/portada-respuestas.dto.js';
import { ErroresPortada } from './portada.errores.js';
import { PortadaRepository } from './portada.repository.js';

/** Carrusel de la portada para el público (sin sesión). */
@Injectable()
export class PortadaService {
  constructor(private readonly repo: PortadaRepository) {}

  /** Configuración y SOLO las diapositivas activas, en orden. No lee los bytes de ninguna foto. */
  async portada(): Promise<PortadaPublicaDto> {
    const [config, slides] = await Promise.all([this.repo.config(), this.repo.slidesPublicos()]);
    return { ...config, slides };
  }

  /**
   * Foto subida de una diapositiva, ACTIVA O NO (el administrador previsualiza las inactivas). `SLIDE_NO_ENCONTRADO` si la
   * diapositiva no existe; `IMAGEN_NO_ENCONTRADA` si no tiene foto subida (un enlace externo no se sirve desde aquí).
   */
  async imagen(id: string, conocidas: VersionesConocidas): Promise<FotoGuardada> {
    if (!esUuid(id)) throw ErroresPortada.slideNoEncontrado();
    const foto = await this.repo.imagenSubida(id, conocidas);
    if (foto === undefined) throw ErroresPortada.slideNoEncontrado();
    if (foto === null) throw ErroresPortada.imagenNoEncontrada();
    return foto;
  }
}
