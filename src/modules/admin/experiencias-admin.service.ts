import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { DatabaseService } from '../../database/database.service.js';
import { limpiar } from '../experiencias/domain/campos.js';
import {
  detallesDeFaltantes,
  faltantesDeEstablecimiento,
  MOTIVO_MAX,
  MOTIVO_MIN,
} from '../experiencias/domain/establecimiento.js';
import { armarAdmin } from '../experiencias/domain/mapeo.js';
import type {
  CambiosEstablecimientoDto,
  CambiosExperienciaAdminDto,
  CambiosSolicitudDto,
  ControlEstablecimientoDto,
  FiltroEstablecimientosAdminDto,
  FiltroSolicitudesAdminDto,
} from '../experiencias/dto/experiencias.dto.js';
import type {
  EstablecimientoAdminDto,
  EstablecimientoGestionDto,
  ExperienciaDto,
  SolicitudDto,
} from '../experiencias/dto/experiencias-respuestas.dto.js';
import { ErroresExperiencias } from '../experiencias/experiencias.errores.js';
import { ExperienciasRepository } from '../experiencias/experiencias.repository.js';
import { GestionExperienciasService } from '../experiencias/gestion-experiencias.service.js';

/**
 * Administración de Experiencias (`/admin/experiencias/*`): lista, crea, edita, publica, suspende, verifica, destaca y
 * asigna plan, tienda y dueño a los establecimientos; gestiona sus experiencias y la bandeja global de solicitudes. La
 * edición reutiliza `GestionExperienciasService` (la misma que el panel del anfitrión), así que cumple la invariante I1.
 */
@Injectable()
export class ExperienciasAdminService {
  constructor(
    private readonly repo: ExperienciasRepository,
    private readonly gestion: GestionExperienciasService,
    private readonly db: DatabaseService,
  ) {}

  async listar(filtro: FiltroEstablecimientosAdminDto): Promise<Pagina<EstablecimientoAdminDto>> {
    const ventana = resolverPagina(filtro, 20);
    const { filas, total } = await this.repo.listarAdmin(
      {
        q: filtro.q,
        estado: filtro.estado,
        tipo: filtro.tipo,
        plan: filtro.plan,
        verificado: filtro.verificado,
        destacado: filtro.destacado,
        departamentoId: filtro.departamentoId,
        sinPropietario: filtro.sinPropietario,
      },
      ventana,
    );
    return armarPagina(filas.map(armarAdmin), total, ventana);
  }

  obtener(id: string): Promise<EstablecimientoGestionDto> {
    return this.gestion.gestion(id);
  }

  crear(dto: CambiosEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    return this.gestion.crearEstablecimiento(dto);
  }

  guardar(id: string, dto: CambiosEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    return this.gestion.guardarEstablecimiento(id, dto);
  }

  /**
   * M5: un único PATCH con los controles del admin (al menos un campo). Todo o nada, con el establecimiento bloqueado:
   *  - `estado: 'publicado'` exige el perfil completo (`PERFIL_INCOMPLETO`); `estado: 'suspendido'` exige `motivo`;
   *  - `verificado` fija o limpia `verificadoEn`; `plan` y `destacado` son etiquetas sin cobro;
   *  - `aliadoId` debe ser una tienda aprobada (`ALIADO_NO_ENCONTRADO`) y `usuarioId` un usuario activo con rol
   *    `anfitrion` sin otro establecimiento (`PROPIETARIO_NO_VALIDO`); `null` en cualquiera de los dos los suelta.
   * `motivo` solo tiene sentido junto con `estado`: sin él no cuenta como cambio.
   */
  async controlar(id: string, dto: ControlEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    if (!esUuid(id)) throw ErroresExperiencias.establecimientoNoEncontrado();
    const hayCambio = [dto.estado, dto.verificado, dto.destacado, dto.plan, dto.aliadoId, dto.usuarioId].some(
      (v) => v !== undefined,
    );
    if (!hayCambio) throw ErroresExperiencias.sinCambios();

    const motivo = limpiar(dto.motivo);
    if (dto.estado === 'suspendido' && (motivo.length < MOTIVO_MIN || motivo.length > MOTIVO_MAX))
      throw ErroresExperiencias.validacion({
        motivo: `Escribe el motivo de la suspensión (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres)`,
      });

    await this.db.transaccion(async (tx) => {
      const base = await this.repo.bloquear(tx, id);
      if (!base) throw ErroresExperiencias.establecimientoNoEncontrado();

      if (dto.estado === 'publicado' && base.estado !== 'publicado') {
        const faltantes = faltantesDeEstablecimiento(base);
        if (faltantes.length) throw ErroresExperiencias.perfilIncompleto(detallesDeFaltantes(faltantes));
      }
      if (dto.aliadoId && !(await this.repo.aliadoAprobado(dto.aliadoId, tx))) throw Errores.aliadoNoEncontrado();
      if (dto.usuarioId) {
        const u = await this.repo.usuarioComoPropietario(dto.usuarioId, id, tx);
        const problema = !u
          ? 'No encontramos a ese usuario'
          : !u.activo
            ? 'El usuario está desactivado'
            : !u.esAnfitrion
              ? 'El usuario no tiene el rol de anfitrión'
              : u.ocupado
                ? 'Ese usuario ya administra otro establecimiento'
                : undefined;
        if (problema) throw ErroresExperiencias.propietarioNoValido({ usuarioId: problema });
      }

      await this.repo.controlar(tx, id, {
        estado: dto.estado,
        motivo,
        verificado: dto.verificado,
        destacado: dto.destacado,
        plan: dto.plan,
        aliadoId: dto.aliadoId,
        usuarioId: dto.usuarioId,
      });
    });
    return this.gestion.gestion(id);
  }

  // ───────────── experiencias ─────────────

  crearExperiencia(establecimientoId: string, dto: CambiosExperienciaAdminDto): Promise<ExperienciaDto> {
    return this.gestion.crearExperiencia(establecimientoId, dto, true);
  }

  guardarExperiencia(id: string, dto: CambiosExperienciaAdminDto): Promise<ExperienciaDto> {
    return this.gestion.guardarExperiencia(id, dto, {}, true);
  }

  eliminarExperiencia(id: string): Promise<void> {
    return this.gestion.eliminarExperiencia(id, {});
  }

  // ───────────── solicitudes ─────────────

  solicitudes(filtro: FiltroSolicitudesAdminDto): Promise<Pagina<SolicitudDto>> {
    return this.gestion.listarSolicitudes(filtro, {});
  }

  actualizarSolicitud(id: string, cambio: CambiosSolicitudDto): Promise<SolicitudDto> {
    return this.gestion.actualizarSolicitud(id, cambio, {});
  }
}
