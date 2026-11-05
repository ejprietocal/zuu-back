import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { Errores } from '../../common/exceptions/api-error.js';
import { esUuid } from '../../common/utils/texto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { ErroresComisiones } from './comisiones.errores.js';
import { ComisionesRepository } from './comisiones.repository.js';
import { calcularComision, resolverPorcentaje, type ContextoComision } from './domain/comisiones.js';
import type { ComisionDto, FiltroComisionesDto, FiltroLiquidacionesDto, LiquidacionDto } from './dto/comision.dto.js';

@Injectable()
export class ComisionesService {
  constructor(
    private readonly repo: ComisionesRepository,
    private readonly db: DatabaseService,
  ) {}

  async listar(usuario: UsuarioAutenticado, filtro: FiltroComisionesDto): Promise<Pagina<ComisionDto>> {
    const ventana = resolverPagina(filtro, 10);
    const { comisiones, total } = await this.repo.listarComisiones(
      {
        aliadoId: this.aliadoVisible(usuario, filtro.aliadoId ?? filtro.aliado),
        estado: filtro.estado,
        periodo: filtro.periodo,
      },
      ventana,
    );
    return armarPagina(comisiones, total, ventana);
  }

  liquidaciones(usuario: UsuarioAutenticado, filtro: FiltroLiquidacionesDto): Promise<LiquidacionDto[]> {
    return this.repo.listarLiquidaciones({
      aliadoId: this.aliadoVisible(usuario, filtro.aliadoId ?? filtro.aliado),
      estado: filtro.estado,
      periodo: filtro.periodo,
    });
  }

  /**
   * Paga la liquidación (la usa el administrador): pasa a «pagada» con la fecha de hoy y sus comisiones también.
   * Todo en una transacción, con la liquidación bloqueada: dos pagos simultáneos no se duplican.
   */
  async pagarLiquidacion(id: string): Promise<LiquidacionDto> {
    if (!esUuid(id)) throw ErroresComisiones.liquidacionNoEncontrada();
    await this.db.transaccion(async (tx) => {
      const liquidacion = await this.repo.bloquearLiquidacion(tx, id);
      if (!liquidacion) throw ErroresComisiones.liquidacionNoEncontrada();
      if (liquidacion.estado === 'pagada') throw ErroresComisiones.yaPagada();
      await this.repo.marcarPagada(tx, id);
    });
    const pagada = await this.repo.liquidacion(id);
    if (!pagada) throw ErroresComisiones.liquidacionNoEncontrada();
    return pagada;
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
