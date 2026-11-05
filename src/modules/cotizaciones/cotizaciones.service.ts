import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { alcanceDe } from '../pedidos/domain/alcance.js';
import { VIGENCIA_COTIZACION_DIAS } from '../pedidos/domain/nuevo-pedido.js';
import { puedeVerPedido } from '../pedidos/domain/pedido-estados.js';
import { CodigosRepository } from '../pedidos/codigos.repository.js';
import { PedidosService } from '../pedidos/pedidos.service.js';
import { CotizacionesRepository } from './cotizaciones.repository.js';
import { ErroresCotizacion } from './cotizaciones.errores.js';
import type { CotizacionDto, NuevaCotizacionDto } from './dto/cotizacion.dto.js';

@Injectable()
export class CotizacionesService {
  constructor(
    private readonly repo: CotizacionesRepository,
    private readonly pedidos: PedidosService,
    private readonly codigos: CodigosRepository,
    private readonly db: DatabaseService,
  ) {}

  /**
   * Crea la cotización y, en la MISMA transacción, el pedido en «Creado» (origen `cotizacion`, pago por acuerdo
   * comercial, comisión de la operación «cotizacion»). Código `CT-AAAA-NNNN`, vigente 7 días.
   */
  async crear(usuario: UsuarioAutenticado, dto: NuevaCotizacionDto): Promise<CotizacionDto> {
    const notas = dto.notas?.trim() || undefined;
    const id = await this.db.transaccion(async (tx) => {
      const pedido = await this.pedidos.crearEnTransaccion(
        tx,
        usuario,
        {
          aliadoId: dto.aliadoId,
          items: dto.items,
          municipioEntregaId: dto.municipioEntregaId,
          direccionEntrega: dto.direccionEntrega ?? '',
          metodoPago: 'acuerdo',
          notas,
        },
        'cotizacion',
      );
      const codigo = await this.codigos.siguiente(tx, 'CT');
      const cotizacionId = await this.repo.insertar(tx, {
        codigo,
        compradorId: usuario.id,
        aliadoId: dto.aliadoId,
        municipioEntregaId: dto.municipioEntregaId,
        subtotal: pedido.totales.subtotal,
        transporteEstimado: pedido.totales.costoTransporte,
        totalEstimado: pedido.totales.total,
        pedidoId: pedido.id,
        notas,
        vigenciaDias: VIGENCIA_COTIZACION_DIAS,
      });
      await this.repo.insertarItems(tx, cotizacionId, pedido.lineas);
      return cotizacionId;
    });
    return this.exigirVisible(usuario, id);
  }

  /** Comprador: las suyas; vendedor: las de su tienda; administrador: todas. */
  listar(usuario: UsuarioAutenticado): Promise<CotizacionDto[]> {
    return this.repo.listar(alcanceDe(usuario));
  }

  obtener(usuario: UsuarioAutenticado, idOCodigo: string): Promise<CotizacionDto> {
    return this.exigirVisible(usuario, idOCodigo);
  }

  /** Una cotización ajena se responde como «no encontrada» (no se confirma ni que existe). */
  private async exigirVisible(usuario: UsuarioAutenticado, idOCodigo: string): Promise<CotizacionDto> {
    const cotizacion = await this.repo.buscar(idOCodigo);
    if (!cotizacion || !puedeVerPedido(usuario, cotizacion)) throw ErroresCotizacion.noEncontrada();
    return cotizacion;
  }
}
