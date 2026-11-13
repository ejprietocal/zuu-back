import { Injectable } from '@nestjs/common';
import { ErroresMembresia, limitesDe, publicacionesActivas, superaLimite } from '../../common/membresias/limites.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { limpiar } from './domain/campos.js';
import {
  completitudDe,
  detallesDeFaltantes,
  faltantesDeEstablecimiento,
  normalizarEstablecimiento,
  validarEstablecimiento,
} from './domain/establecimiento.js';
import { normalizarExperiencia, validarExperiencia } from './domain/experiencia.js';
import { armarExperiencia, armarGestion, armarSolicitud, type FilaExperiencia } from './domain/mapeo.js';
import { NOTA_MAX } from './domain/solicitud.js';
import type { CambiosEstablecimientoDto, CambiosExperienciaDto, CambiosSolicitudDto } from './dto/experiencias.dto.js';
import type { EstablecimientoGestionDto, ExperienciaDto, SolicitudDto } from './dto/experiencias-respuestas.dto.js';
import { ErroresExperiencias } from './experiencias.errores.js';
import {
  ExperienciasRepository,
  type BaseDeCompletitud,
  type FiltroSolicitudesRepo,
} from './experiencias.repository.js';

/** Quién llama: el dueño solo toca lo de su establecimiento; el admin (`establecimientoId` ausente) toca todo. */
export interface Alcance {
  establecimientoId?: string;
}

/**
 * Núcleo de gestión de un establecimiento, compartido por el panel del anfitrión (`/anfitrion/*`) y el del admin
 * (`/admin/experiencias/*`): leer, guardar el perfil, CRUD de experiencias y bandeja de solicitudes. Cada escritura es una
 * transacción con el establecimiento bloqueado y, al final, comprueba la invariante I1 (contrato §3.2): un establecimiento
 * `publicado` siempre queda completo; si no, `PERFIL_INCOMPLETO` y se deshace todo.
 *
 * Los límites de la membresía del dueño (contrato de membresías, R7) se aplican aquí para los dos paneles: publicaciones
 * activas, fotos de galería y video. Un establecimiento sin dueño (lo administra Zu-Agroo) no tiene límites, y bajar de
 * plan nunca quita nada: solo frena lo que AGREGA.
 */
@Injectable()
export class GestionExperienciasService {
  constructor(
    private readonly repo: ExperienciasRepository,
    private readonly db: DatabaseService,
  ) {}

  // ───────────── establecimiento ─────────────

  /** Vista de gestión: todo lo del perfil, todas las experiencias y la completitud. */
  async gestion(id: string, ejecutor: Consulta = this.db): Promise<EstablecimientoGestionDto> {
    if (!esUuid(id)) throw ErroresExperiencias.establecimientoNoEncontrado();
    const fila = await this.repo.gestionPorId(id, ejecutor);
    if (!fila) throw ErroresExperiencias.establecimientoNoEncontrado();
    const experiencias = await this.repo.experienciasDe(id, false, ejecutor);
    // `numExperiencias` cuenta solo las activas: es lo que importa para la completitud.
    const completitud = completitudDe({ ...fila, experienciasActivas: fila.numExperiencias });
    return armarGestion(
      fila,
      experiencias.map((e) => armarExperiencia(e)),
      completitud,
    );
  }

  /** Reemplazo total de los campos editables (A2, M4). */
  async guardarEstablecimiento(id: string, dto: CambiosEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    if (!esUuid(id)) throw ErroresExperiencias.establecimientoNoEncontrado();
    const entrada = normalizarEstablecimiento(dto);
    const errores = validarEstablecimiento(entrada);
    await this.db.transaccion(async (tx) => {
      const base = await this.repo.bloquear(tx, id);
      if (!base) throw ErroresExperiencias.establecimientoNoEncontrado();
      if (!errores['municipioId'] && !(await this.repo.municipioExiste(entrada.municipioId, tx)))
        errores['municipioId'] = 'Ese municipio no existe';
      if (Object.keys(errores).length) throw ErroresExperiencias.validacion(errores);
      await this.exigirMedios(tx, base.usuarioId, { galeria: entrada.galeria, previa: base.galeria });
      await this.repo.actualizar(tx, id, entrada);
      await this.exigirCompleto(tx, id);
    });
    return this.gestion(id);
  }

  /** Crea un establecimiento desde el formulario del admin (M3): en `pendiente` y sin dueño. */
  async crearEstablecimiento(dto: CambiosEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    const entrada = normalizarEstablecimiento(dto);
    const errores = validarEstablecimiento(entrada);
    const id = await this.db.transaccion(async (tx) => {
      if (!errores['municipioId'] && !(await this.repo.municipioExiste(entrada.municipioId, tx)))
        errores['municipioId'] = 'Ese municipio no existe';
      if (Object.keys(errores).length) throw ErroresExperiencias.validacion(errores);
      return this.repo.crearDesdeFormulario(tx, entrada);
    });
    return this.gestion(id);
  }

  /**
   * Invariante I1: si el establecimiento está `publicado`, lo que acaba de cambiar no puede dejarlo incompleto. Se llama
   * DESPUÉS de escribir y dentro de la misma transacción: si falla, todo se revierte.
   */
  async exigirCompleto(tx: Consulta, id: string): Promise<void> {
    const datos = await this.repo.datosDeCompletitud(id, tx);
    if (!datos || datos.estado !== 'publicado') return;
    const faltantes = faltantesDeEstablecimiento(datos);
    if (faltantes.length) throw ErroresExperiencias.perfilIncompleto(detallesDeFaltantes(faltantes));
  }

  // ───────────── experiencias ─────────────

  async crearExperiencia(establecimientoId: string, dto: CambiosExperienciaDto): Promise<ExperienciaDto> {
    if (!esUuid(establecimientoId)) throw ErroresExperiencias.establecimientoNoEncontrado();
    const entrada = normalizarExperiencia(dto);
    const errores = validarExperiencia(entrada);
    if (Object.keys(errores).length) throw ErroresExperiencias.validacion(errores);
    const id = await this.db.transaccion(async (tx) => {
      const base = await this.repo.bloquear(tx, establecimientoId);
      if (!base) throw ErroresExperiencias.establecimientoNoEncontrado();
      if (entrada.activa) await this.exigirCupo(tx, base.usuarioId);
      await this.exigirMedios(tx, base.usuarioId, {
        galeria: entrada.galeria,
        previa: [],
        videoUrl: entrada.videoUrl,
        videoPrevio: null,
      });
      return this.repo.insertarExperiencia(tx, establecimientoId, entrada);
    });
    return this.experiencia(id);
  }

  async guardarExperiencia(id: string, dto: CambiosExperienciaDto, alcance: Alcance): Promise<ExperienciaDto> {
    const entrada = normalizarExperiencia(dto);
    const errores = validarExperiencia(entrada);
    await this.sobreExperiencia(id, alcance, async (tx, { base, previa }) => {
      if (Object.keys(errores).length) throw ErroresExperiencias.validacion(errores);
      // Mostrar una experiencia que estaba oculta cuenta como una publicación nueva; editar una activa, no.
      if (entrada.activa && !previa.activa) await this.exigirCupo(tx, base.usuarioId);
      await this.exigirMedios(tx, base.usuarioId, {
        galeria: entrada.galeria,
        previa: previa.galeria,
        videoUrl: entrada.videoUrl,
        videoPrevio: previa.videoUrl,
      });
      await this.repo.actualizarExperiencia(tx, id, entrada);
    });
    return this.experiencia(id);
  }

  async activarExperiencia(id: string, activa: boolean, alcance: Alcance): Promise<ExperienciaDto> {
    await this.sobreExperiencia(id, alcance, async (tx, { base, previa }) => {
      if (activa && !previa.activa) await this.exigirCupo(tx, base.usuarioId);
      await this.repo.activarExperiencia(tx, id, activa);
    });
    return this.experiencia(id);
  }

  async eliminarExperiencia(id: string, alcance: Alcance): Promise<void> {
    await this.sobreExperiencia(id, alcance, (tx) => this.repo.eliminarExperiencia(tx, id));
  }

  /**
   * Escribe sobre una experiencia existente y comprueba I1 del establecimiento al que pertenece. Orden de candados:
   * primero el establecimiento y luego la experiencia (siempre el mismo, para no provocar interbloqueos). Una experiencia
   * ajena (o inexistente) es 404, nunca 403.
   */
  private async sobreExperiencia(
    id: string,
    alcance: Alcance,
    escribir: (tx: Consulta, contexto: { base: BaseDeCompletitud; previa: FilaExperiencia }) => Promise<void>,
  ): Promise<void> {
    if (!esUuid(id)) throw ErroresExperiencias.experienciaNoEncontrada();
    const previa = await this.repo.experienciaPorId(id);
    if (!previa || (alcance.establecimientoId && previa.establecimientoId !== alcance.establecimientoId))
      throw ErroresExperiencias.experienciaNoEncontrada();
    await this.db.transaccion(async (tx) => {
      const base = await this.repo.bloquear(tx, previa.establecimientoId);
      if (!base) throw ErroresExperiencias.experienciaNoEncontrada();
      const exp = await this.repo.bloquearExperiencia(tx, id);
      if (!exp || exp.establecimientoId !== previa.establecimientoId)
        throw ErroresExperiencias.experienciaNoEncontrada();
      await escribir(tx, { base, previa });
      await this.exigirCompleto(tx, previa.establecimientoId);
    });
  }

  /**
   * Límite de publicaciones de la membresía del dueño: agregar una experiencia activa más no puede pasar el máximo del plan
   * vigente. Sin dueño, sin membresía vigente o sin exigir membresía no se restringe nada.
   */
  private async exigirCupo(tx: Consulta, usuarioId: string | null): Promise<void> {
    if (!usuarioId) return;
    const { publicaciones } = await limitesDe(tx, usuarioId);
    if (publicaciones === null) return;
    if (superaLimite(await publicacionesActivas(tx, usuarioId, 'anfitrion'), publicaciones)) {
      throw ErroresMembresia.limitePublicaciones(publicaciones);
    }
  }

  /**
   * Fotos de galería y video según el plan vigente del dueño. Solo frena lo que AGREGA: la galería nueva no puede pasar el
   * límite a menos que ya fuera igual de larga, y el video solo se rechaza si antes no había uno.
   */
  private async exigirMedios(
    tx: Consulta,
    usuarioId: string | null,
    medios: {
      galeria: readonly string[];
      previa: readonly string[];
      videoUrl?: string | null;
      videoPrevio?: string | null;
    },
  ): Promise<void> {
    if (!usuarioId) return;
    const limites = await limitesDe(tx, usuarioId);
    if (
      limites.fotos !== null &&
      medios.galeria.length > limites.fotos &&
      medios.galeria.length > medios.previa.length
    ) {
      throw ErroresMembresia.limiteFotos(limites.fotos);
    }
    if (!limites.video && medios.videoUrl && !medios.videoPrevio) throw ErroresMembresia.sinVideo();
  }

  private async experiencia(id: string): Promise<ExperienciaDto> {
    const fila = await this.repo.experienciaPorId(id);
    if (!fila) throw ErroresExperiencias.experienciaNoEncontrada();
    return armarExperiencia(fila);
  }

  // ───────────── solicitudes ─────────────

  async listarSolicitudes(
    filtro: FiltroSolicitudesRepo & { page?: number; perPage?: number },
    alcance: Alcance,
  ): Promise<Pagina<SolicitudDto>> {
    const ventana = resolverPagina(filtro, 20);
    const { filas, total } = await this.repo.listarSolicitudes(
      {
        estado: filtro.estado,
        experienciaId: filtro.experienciaId,
        establecimientoId: alcance.establecimientoId ?? filtro.establecimientoId,
      },
      ventana,
    );
    return armarPagina(filas.map(armarSolicitud), total, ventana);
  }

  /** Cambia el estado y/o las notas internas. Una solicitud de otro establecimiento es 404 para el dueño. */
  async actualizarSolicitud(id: string, cambio: CambiosSolicitudDto, alcance: Alcance): Promise<SolicitudDto> {
    if (!esUuid(id)) throw ErroresExperiencias.solicitudNoEncontrada();
    const estado = cambio.estado;
    const nota = typeof cambio.notaInterna === 'string' ? limpiar(cambio.notaInterna) : undefined;
    if (estado === undefined && nota === undefined) throw ErroresExperiencias.sinCambios();
    if (nota !== undefined && nota.length > NOTA_MAX)
      throw ErroresExperiencias.validacion({ notaInterna: `Máximo ${NOTA_MAX} caracteres` });

    await this.db.transaccion(async (tx) => {
      const s = await this.repo.bloquearSolicitud(tx, id);
      if (!s || (alcance.establecimientoId && s.establecimientoId !== alcance.establecimientoId))
        throw ErroresExperiencias.solicitudNoEncontrada();
      await this.repo.actualizarSolicitud(tx, id, { estado, notaInterna: nota });
    });
    const fila = await this.repo.solicitudPorId(id);
    if (!fila) throw ErroresExperiencias.solicitudNoEncontrada();
    return armarSolicitud(fila);
  }
}
