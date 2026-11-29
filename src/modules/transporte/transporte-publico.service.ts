import { Injectable } from '@nestjs/common';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { hoyEnBogota } from '../experiencias/domain/fechas.js';
import { armarDetalle, armarResumen } from './domain/mapeo.js';
import { normalizarSolicitudFlete, validarSolicitudFlete } from './domain/solicitud.js';
import type { FiltroDirectorioDto, NuevaSolicitudFleteDto } from './dto/transporte.dto.js';
import type { TransportadorDto, TransportadorResumenDto } from './dto/transporte-respuestas.dto.js';
import { ErroresTransporte } from './transporte.errores.js';
import { TransporteRepository } from './transporte.repository.js';

/** Directorio público, perfil y lo que puede hacer un visitante sin cuenta: pedir un flete. */
@Injectable()
export class TransportePublicoService {
  constructor(private readonly repo: TransporteRepository) {}

  /** Transportadores visibles (cuenta activa con el rol, `activo`, perfil completo y membresía que los expone). */
  async directorio(filtro: FiltroDirectorioDto): Promise<Pagina<TransportadorResumenDto>> {
    const ventana = resolverPagina(filtro, 12);
    const { filas, total } = await this.repo.directorio(
      {
        departamentoId: filtro.departamentoId,
        municipioId: filtro.municipioId,
        vehiculo: filtro.vehiculo,
        capacidadMinKg: filtro.capacidadMinKg,
      },
      ventana,
    );
    return armarPagina(filas.map(armarResumen), total, ventana);
  }

  /** Perfil público. Uno que no es visible es 404 (no se revela que existe). */
  async detalle(slug: string): Promise<TransportadorDto> {
    const fila = await this.repo.detallePublico(slug);
    if (!fila) throw ErroresTransporte.transportadorNoEncontrado();
    return armarDetalle(fila);
  }

  /** Sin cuenta: se valida todo, el origen y el destino deben existir y se exige el consentimiento. */
  async solicitar(slug: string, dto: NuevaSolicitudFleteDto): Promise<void> {
    const transportadorId = await this.repo.idVisiblePorSlug(slug);
    if (!transportadorId) throw ErroresTransporte.transportadorNoEncontrado();

    const entrada = normalizarSolicitudFlete(dto);
    const errores = validarSolicitudFlete(entrada, hoyEnBogota());
    if (!errores['origenMunicipioId'] && !(await this.repo.municipioExiste(entrada.origenMunicipioId)))
      errores['origenMunicipioId'] = 'No encontramos ese municipio de origen';
    if (!errores['destinoMunicipioId'] && !(await this.repo.municipioExiste(entrada.destinoMunicipioId)))
      errores['destinoMunicipioId'] = 'No encontramos ese municipio de destino';
    if (Object.keys(errores).length) throw ErroresTransporte.validacion(errores);
    await this.repo.insertarSolicitud(transportadorId, entrada);
  }
}
