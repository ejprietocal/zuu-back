import { Injectable } from '@nestjs/common';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { DatabaseService } from '../../database/database.service.js';
import { armarGestion, completitudDe } from './domain/mapeo.js';
import { detallesDeFaltantes } from './domain/perfil.js';
import type {
  ControlTransportadorDto,
  FiltroSolicitudesFleteAdminDto,
  FiltroTransportadoresAdminDto,
} from './dto/transporte.dto.js';
import type { SolicitudFleteDto, TransportadorGestionDto } from './dto/transporte-respuestas.dto.js';
import { GestionTransporteService } from './gestion-transporte.service.js';
import { ErroresTransporte } from './transporte.errores.js';
import { TransporteRepository } from './transporte.repository.js';

/**
 * Administración de Transporte (`/admin/transporte/*`): lista los perfiles con su estado derivado, los verifica (exige el
 * perfil completo) y los activa o desactiva; ve todas las solicitudes de flete (solo lectura).
 */
@Injectable()
export class TransporteAdminService {
  constructor(
    private readonly repo: TransporteRepository,
    private readonly gestion: GestionTransporteService,
    private readonly db: DatabaseService,
  ) {}

  async listar(filtro: FiltroTransportadoresAdminDto): Promise<Pagina<TransportadorGestionDto>> {
    const ventana = resolverPagina(filtro, 20);
    const { filas, total } = await this.repo.listarAdmin(
      { q: filtro.q, estado: filtro.estado, verificado: filtro.verificado, activo: filtro.activo },
      ventana,
    );
    return armarPagina(filas.map(armarGestion), total, ventana);
  }

  /** Verificar y/o activar en una sola operación, con la fila bloqueada. Verificar un perfil incompleto es `PERFIL_INCOMPLETO`. */
  async controlar(id: string, c: ControlTransportadorDto): Promise<TransportadorGestionDto> {
    if (!esUuid(id)) throw ErroresTransporte.transportadorNoEncontrado();
    if (c.verificado === undefined && c.activo === undefined) throw ErroresTransporte.sinCambios();
    return this.db.transaccion(async (tx) => {
      const actual = await this.repo.bloquear(tx, id);
      if (!actual) throw ErroresTransporte.transportadorNoEncontrado();
      if (c.verificado === true && !actual.verificado) {
        const fila = await this.repo.gestionPorId(id, tx);
        const completitud = fila ? completitudDe(fila) : { completo: false, faltantes: [] };
        if (!completitud.completo) throw ErroresTransporte.perfilIncompleto(detallesDeFaltantes(completitud.faltantes));
      }
      await this.repo.controlar(tx, id, c);
      return this.gestion.gestion(id, tx);
    });
  }

  solicitudes(filtro: FiltroSolicitudesFleteAdminDto): Promise<Pagina<SolicitudFleteDto>> {
    return this.gestion.listarSolicitudes(filtro, {});
  }
}
