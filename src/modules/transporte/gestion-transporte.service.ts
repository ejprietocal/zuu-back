import { Injectable } from '@nestjs/common';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { limpiar } from '../experiencias/domain/campos.js';
import { armarGestion, armarSolicitud } from './domain/mapeo.js';
import { depurarZonas, normalizarPerfil, validarPerfil, type ZonaEntrada } from './domain/perfil.js';
import { NOTA_INTERNA_MAX } from './domain/solicitud.js';
import type { EstadoSolicitudFlete } from './domain/vocabularios.js';
import type { CambiosSolicitudFleteDto, CambiosTransportadorDto } from './dto/transporte.dto.js';
import type { SolicitudFleteDto, TransportadorGestionDto } from './dto/transporte-respuestas.dto.js';
import { ErroresTransporte } from './transporte.errores.js';
import { TransporteRepository } from './transporte.repository.js';

/** Quién llama: el dueño solo toca lo suyo; el admin (`transportadorId` ausente) ve todo. */
export interface Alcance {
  transportadorId?: string;
}

/**
 * Núcleo compartido por el panel del transportador (`/transportador/*`) y la administración (`/admin/transporte/*`): vista de
 * gestión, guardado del perfil y bandeja de solicitudes de flete.
 */
@Injectable()
export class GestionTransporteService {
  constructor(
    private readonly repo: TransporteRepository,
    private readonly db: DatabaseService,
  ) {}

  async gestion(id: string, ejecutor: Consulta = this.db): Promise<TransportadorGestionDto> {
    if (!esUuid(id)) throw ErroresTransporte.transportadorNoEncontrado();
    const fila = await this.repo.gestionPorId(id, ejecutor);
    if (!fila) throw ErroresTransporte.transportadorNoEncontrado();
    return armarGestion(fila);
  }

  /**
   * Reemplazo total del perfil. Un perfil incompleto SÍ se guarda (no sale en el directorio hasta completarse). Las zonas se
   * depuran (repetidas, municipios de un departamento ya completo) y cada municipio debe ser del departamento indicado.
   */
  async guardarPerfil(id: string, dto: CambiosTransportadorDto): Promise<TransportadorGestionDto> {
    const entrada = normalizarPerfil(dto);
    const errores = validarPerfil(entrada);
    if (!errores['municipioBaseId'] && !(await this.repo.municipioExiste(entrada.municipioBaseId)))
      errores['municipioBaseId'] = 'No encontramos ese municipio';
    if (!Object.keys(errores).some((k) => k === 'zonas' || k.startsWith('zonas.')))
      Object.assign(errores, await this.erroresDeZonas(entrada.zonas));
    if (Object.keys(errores).length) throw ErroresTransporte.validacion(errores);

    const perfil = { ...entrada, zonas: depurarZonas(entrada.zonas) };
    return this.db.transaccion(async (tx) => {
      if (!(await this.repo.bloquear(tx, id))) throw ErroresTransporte.transportadorNoEncontrado();
      await this.repo.guardarPerfil(tx, id, perfil);
      return this.gestion(id, tx);
    });
  }

  /** Cada zona: departamento existente y, si trae municipio, que exista y sea de ese departamento. */
  private async erroresDeZonas(zonas: ZonaEntrada[]): Promise<Record<string, string>> {
    const errores: Record<string, string> = {};
    const [departamentos, municipios] = await Promise.all([
      this.repo.departamentosExistentes([...new Set(zonas.map((z) => z.departamentoId))]),
      this.repo.departamentosDeMunicipios([...new Set(zonas.flatMap((z) => (z.municipioId ? [z.municipioId] : [])))]),
    ]);
    zonas.forEach((z, i) => {
      if (!departamentos.has(z.departamentoId)) errores[`zonas.${i}`] = 'No encontramos ese departamento';
      else if (z.municipioId !== null && municipios.get(z.municipioId) !== z.departamentoId)
        errores[`zonas.${i}`] = 'Ese municipio no pertenece al departamento';
    });
    return errores;
  }

  async listarSolicitudes(
    filtro: { estado?: EstadoSolicitudFlete; transportadorId?: string; page?: number; perPage?: number },
    alcance: Alcance,
  ): Promise<Pagina<SolicitudFleteDto>> {
    const ventana = resolverPagina(filtro, 20);
    const { filas, total } = await this.repo.listarSolicitudes(
      { estado: filtro.estado, transportadorId: alcance.transportadorId ?? filtro.transportadorId },
      ventana,
    );
    return armarPagina(filas.map(armarSolicitud), total, ventana);
  }

  /** Cambia el estado y/o la nota interna. Una solicitud de otro transportador es 404 para el dueño. */
  async actualizarSolicitud(id: string, cambio: CambiosSolicitudFleteDto, alcance: Alcance): Promise<SolicitudFleteDto> {
    if (!esUuid(id)) throw ErroresTransporte.solicitudNoEncontrada();
    const estado = cambio.estado;
    const nota = typeof cambio.notaInterna === 'string' ? limpiar(cambio.notaInterna) : undefined;
    if (estado === undefined && nota === undefined) throw ErroresTransporte.sinCambios();
    if (nota !== undefined && nota.length > NOTA_INTERNA_MAX)
      throw ErroresTransporte.validacion({ notaInterna: `Máximo ${NOTA_INTERNA_MAX} caracteres` });

    await this.db.transaccion(async (tx) => {
      const s = await this.repo.bloquearSolicitud(tx, id);
      if (!s || (alcance.transportadorId && s.transportadorId !== alcance.transportadorId))
        throw ErroresTransporte.solicitudNoEncontrada();
      await this.repo.actualizarSolicitud(tx, id, { estado, notaInterna: nota });
    });
    const fila = await this.repo.solicitudPorId(id);
    if (!fila) throw ErroresTransporte.solicitudNoEncontrada();
    return armarSolicitud(fila);
  }
}
