import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { ComisionesRepository } from './comisiones.repository.js';
import { calcularComision, resolverPorcentaje, type ContextoComision } from './domain/comisiones.js';
import type { ComisionDto, FiltroComisionesDto, FiltroLiquidacionesDto, LiquidacionDto } from './dto/comision.dto.js';

@Injectable()
export class ComisionesService {
  constructor(private readonly repo: ComisionesRepository) {}

  async listar(usuario: UsuarioAutenticado, filtro: FiltroComisionesDto): Promise<Pagina<ComisionDto>> {
    const ventana = resolverPagina(filtro, 10);
    const { comisiones, total } = await this.repo.listarComisiones(
      { aliadoId: this.aliadoVisible(usuario, filtro.aliado), estado: filtro.estado, periodo: filtro.periodo },
      ventana,
    );
    return armarPagina(comisiones, total, ventana);
  }

  liquidaciones(usuario: UsuarioAutenticado, filtro: FiltroLiquidacionesDto): Promise<LiquidacionDto[]> {
    return this.repo.listarLiquidaciones({
      aliadoId: this.aliadoVisible(usuario, filtro.aliado),
      estado: filtro.estado,
    });
  }

  /** Comisión de una venta nueva con las reglas vigentes (la usará `POST /pedidos`). */
  async calcularParaVenta(base: number, ctx: ContextoComision) {
    const porcentaje = resolverPorcentaje(await this.repo.reglas(), ctx);
    return { porcentaje, ...calcularComision(base, porcentaje) };
  }

  /** El vendedor solo ve su tienda; el administrador, la que pida o todas. */
  private aliadoVisible(usuario: UsuarioAutenticado, aliadoPedido?: string): string | undefined {
    if (usuario.roles.includes('admin')) return aliadoPedido;
    if (usuario.roles.includes('vendedor') && usuario.aliadoId) return usuario.aliadoId;
    throw Errores.sinPermiso();
  }
}
