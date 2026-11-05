import { Injectable } from '@nestjs/common';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { ErroresAdmin } from './admin.errores.js';
import { esDiaValido } from './domain/periodos.js';
import type { FiltroOperacionesDto } from './dto/admin.dto.js';
import type { OperacionEventoDto } from './dto/admin-respuestas.dto.js';
import { OperacionesAdminRepository } from './operaciones-admin.repository.js';

@Injectable()
export class OperacionesAdminService {
  constructor(private readonly repo: OperacionesAdminRepository) {}

  /** Bitácora global de trazabilidad, de lo más reciente a lo más antiguo. */
  async listar(filtro: FiltroOperacionesDto): Promise<Pagina<OperacionEventoDto>> {
    if (filtro.desde && !esDiaValido(filtro.desde)) throw ErroresAdmin.diaInvalido('desde');
    if (filtro.hasta && !esDiaValido(filtro.hasta)) throw ErroresAdmin.diaInvalido('hasta');
    const ventana = resolverPagina(filtro, 30);
    const { eventos, total } = await this.repo.listar(
      {
        estado: filtro.estado,
        aliadoId: filtro.aliadoId,
        actorRol: filtro.actorRol,
        desde: filtro.desde,
        hasta: filtro.hasta,
        q: filtro.q,
      },
      ventana,
    );
    return armarPagina(eventos, total, ventana);
  }
}
