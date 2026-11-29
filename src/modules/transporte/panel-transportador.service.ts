import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { DatabaseService } from '../../database/database.service.js';
import { normalizarWhatsapp, whatsappValido } from '../experiencias/domain/campos.js';
import type { CambiosSolicitudFleteDto, CambiosTransportadorDto, FiltroSolicitudesFleteDto } from './dto/transporte.dto.js';
import type { SolicitudFleteDto, TransportadorGestionDto } from './dto/transporte-respuestas.dto.js';
import { GestionTransporteService } from './gestion-transporte.service.js';
import { ErroresTransporte } from './transporte.errores.js';
import { TransporteRepository } from './transporte.repository.js';

/** WhatsApp a partir del teléfono de la cuenta, solo si es un celular colombiano. */
const whatsappDeTelefono = (telefono: string): string | null => {
  const n = normalizarWhatsapp(telefono);
  return n && whatsappValido(n) ? n : null;
};

/**
 * Panel del transportador (`/transportador/*`). El perfil se resuelve SIEMPRE por `usuario_id` de la sesión (nunca por un
 * id de la URL) y el rol y el estado de la cuenta se comprueban en la base, además del JWT: a quien le quitan el rol o lo
 * desactivan pierde el acceso de inmediato aunque su token siga vigente.
 */
@Injectable()
export class PanelTransportadorService {
  constructor(
    private readonly repo: TransporteRepository,
    private readonly gestion: GestionTransporteService,
    private readonly db: DatabaseService,
  ) {}

  /** Id del perfil del usuario; si tiene el rol y aún no tiene perfil, lo crea vacío (única escritura de un GET). */
  private async perfilId(usuarioId: string): Promise<string> {
    const cuenta = await this.repo.cuentaTransportador(usuarioId);
    if (!cuenta) throw Errores.noAutenticado();
    if (!cuenta.activo) throw Errores.usuarioInactivo();
    if (!cuenta.esTransportador) throw ErroresTransporte.sinPermiso();
    const existente = await this.repo.idPorUsuario(usuarioId);
    if (existente) return existente;
    const creado = await this.db.transaccion((tx) => this.repo.asegurarParaUsuario(tx, usuarioId, whatsappDeTelefono));
    if (!creado) throw Errores.noAutenticado();
    return creado;
  }

  async miPerfil(usuarioId: string): Promise<TransportadorGestionDto> {
    return this.gestion.gestion(await this.perfilId(usuarioId));
  }

  async guardarMiPerfil(usuarioId: string, dto: CambiosTransportadorDto): Promise<TransportadorGestionDto> {
    return this.gestion.guardarPerfil(await this.perfilId(usuarioId), dto);
  }

  async solicitudes(usuarioId: string, filtro: FiltroSolicitudesFleteDto): Promise<Pagina<SolicitudFleteDto>> {
    return this.gestion.listarSolicitudes(filtro, { transportadorId: await this.perfilId(usuarioId) });
  }

  async actualizarSolicitud(usuarioId: string, id: string, cambio: CambiosSolicitudFleteDto): Promise<SolicitudFleteDto> {
    return this.gestion.actualizarSolicitud(id, cambio, { transportadorId: await this.perfilId(usuarioId) });
  }
}
