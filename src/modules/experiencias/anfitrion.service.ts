import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { completitudDe } from './domain/establecimiento.js';
import { armarExperiencia } from './domain/mapeo.js';
import type {
  CambiosEstablecimientoDto,
  CambiosExperienciaDto,
  CambiosSolicitudDto,
  FiltroSolicitudesDto,
} from './dto/experiencias.dto.js';
import type {
  EstablecimientoGestionDto,
  ExperienciaDto,
  ResumenAnfitrionDto,
  SolicitudDto,
} from './dto/experiencias-respuestas.dto.js';
import { ErroresExperiencias } from './experiencias.errores.js';
import { ExperienciasRepository } from './experiencias.repository.js';
import { GestionExperienciasService } from './gestion-experiencias.service.js';

/**
 * Panel del anfitrión (`/anfitrion/*`). El establecimiento se resuelve SIEMPRE por `usuario_id` de la sesión (nunca por un
 * id de la URL ni del cuerpo) y el rol y el estado de la cuenta se comprueban en la base, además del JWT: un anfitrión al
 * que le quitan el rol o lo desactivan pierde el acceso de inmediato, aunque su token siga vigente.
 */
@Injectable()
export class AnfitrionService {
  constructor(
    private readonly repo: ExperienciasRepository,
    private readonly gestion: GestionExperienciasService,
    private readonly db: DatabaseService,
  ) {}

  /**
   * Id del establecimiento del usuario. Si tiene el rol y aún no tiene establecimiento, lo crea vacío en `pendiente`
   * (es la única escritura de un GET; nunca responde «sin establecimiento»).
   */
  private async establecimientoId(usuarioId: string): Promise<string> {
    await this.exigirAnfitrion(this.db, usuarioId);
    const existente = await this.repo.idPorUsuario(usuarioId);
    if (existente) return existente;
    const creado = await this.db.transaccion((tx) => this.repo.asegurarParaUsuario(tx, usuarioId));
    if (!creado) throw Errores.noAutenticado();
    return creado;
  }

  /** `USUARIO_INACTIVO` si la cuenta está desactivada y `SIN_PERMISO` si ya no tiene el rol `anfitrion` en la base. */
  private async exigirAnfitrion(ejecutor: Consulta, usuarioId: string): Promise<void> {
    const cuenta = await this.repo.cuentaAnfitrion(usuarioId, ejecutor);
    if (!cuenta) throw Errores.noAutenticado();
    if (!cuenta.activo) throw Errores.usuarioInactivo();
    if (!cuenta.esAnfitrion) throw ErroresExperiencias.sinPermiso();
  }

  // ───────────── establecimiento ─────────────

  async miEstablecimiento(usuarioId: string): Promise<EstablecimientoGestionDto> {
    return this.gestion.gestion(await this.establecimientoId(usuarioId));
  }

  async guardarMiEstablecimiento(
    usuarioId: string,
    dto: CambiosEstablecimientoDto,
  ): Promise<EstablecimientoGestionDto> {
    return this.gestion.guardarEstablecimiento(await this.establecimientoId(usuarioId), dto);
  }

  async resumen(usuarioId: string): Promise<ResumenAnfitrionDto> {
    const id = await this.establecimientoId(usuarioId);
    const [fila, base] = await Promise.all([this.repo.resumenAnfitrion(id), this.repo.datosDeCompletitud(id, this.db)]);
    if (!fila || !base) throw ErroresExperiencias.establecimientoNoEncontrado();
    return {
      estado: fila.estado,
      motivoSuspension: fila.motivoSuspension,
      vistas30d: fila.vistas30d,
      whatsapp30d: fila.whatsapp30d,
      telefono30d: fila.telefono30d,
      solicitudes30d: fila.solicitudes30d,
      solicitudesNuevas: fila.solicitudesNuevas,
      experienciasActivas: fila.experienciasActivas,
      completitud: completitudDe(base),
    };
  }

  // ───────────── experiencias ─────────────

  async experiencias(usuarioId: string): Promise<ExperienciaDto[]> {
    const filas = await this.repo.experienciasDe(await this.establecimientoId(usuarioId), false);
    return filas.map((e) => armarExperiencia(e));
  }

  async crearExperiencia(usuarioId: string, dto: CambiosExperienciaDto): Promise<ExperienciaDto> {
    return this.gestion.crearExperiencia(await this.establecimientoId(usuarioId), dto, false);
  }

  async guardarExperiencia(usuarioId: string, id: string, dto: CambiosExperienciaDto): Promise<ExperienciaDto> {
    return this.gestion.guardarExperiencia(
      id,
      dto,
      { establecimientoId: await this.establecimientoId(usuarioId) },
      false,
    );
  }

  async activarExperiencia(usuarioId: string, id: string, activa: boolean): Promise<ExperienciaDto> {
    return this.gestion.activarExperiencia(id, activa, { establecimientoId: await this.establecimientoId(usuarioId) });
  }

  async eliminarExperiencia(usuarioId: string, id: string): Promise<void> {
    await this.gestion.eliminarExperiencia(id, { establecimientoId: await this.establecimientoId(usuarioId) });
  }

  // ───────────── solicitudes ─────────────

  async solicitudes(usuarioId: string, filtro: FiltroSolicitudesDto): Promise<Pagina<SolicitudDto>> {
    return this.gestion.listarSolicitudes(filtro, { establecimientoId: await this.establecimientoId(usuarioId) });
  }

  async actualizarSolicitud(usuarioId: string, id: string, cambio: CambiosSolicitudDto): Promise<SolicitudDto> {
    return this.gestion.actualizarSolicitud(id, cambio, { establecimientoId: await this.establecimientoId(usuarioId) });
  }
}
