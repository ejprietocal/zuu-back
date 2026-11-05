import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { Errores } from '../../common/exceptions/api-error.js';
import type { MetodoPago } from '../../common/types/dominio.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import {
  buscarTransicion,
  efectoComision,
  efectoInventario,
  ETIQUETA_ESTADO,
  puedeVerPedido,
  rolEnPedido,
} from './domain/pedido-estados.js';
import type { CambioEstadoDto, FiltroPedidosDto, PagoDto, PedidoDto, PedidoEventoDto } from './dto/pedido.dto.js';
import { PedidosRepository, type AlcancePedidos } from './pedidos.repository.js';

const PREFIJO_REFERENCIA: Record<MetodoPago, string> = {
  transferencia: 'TRF',
  acuerdo: 'ACU',
  contraentrega: 'ENT',
  efectivo: 'ENT',
};

@Injectable()
export class PedidosService {
  constructor(
    private readonly repo: PedidosRepository,
    private readonly db: DatabaseService,
  ) {}

  /** Admin ve todos; vendedor los de su tienda; comprador los suyos. */
  async listar(usuario: UsuarioAutenticado, filtro: FiltroPedidosDto): Promise<Pagina<PedidoDto>> {
    const ventana = resolverPagina(filtro, 10);
    const { pedidos, total } = await this.repo.listar(
      this.alcanceDe(usuario),
      { estados: filtro.estado, aliadoId: filtro.aliado, q: filtro.q },
      ventana,
    );
    return armarPagina(pedidos, total, ventana);
  }

  obtener(usuario: UsuarioAutenticado, idOCodigo: string): Promise<PedidoDto> {
    return this.exigirVisible(usuario, idOCodigo);
  }

  async eventos(usuario: UsuarioAutenticado, idOCodigo: string): Promise<PedidoEventoDto[]> {
    const pedido = await this.exigirVisible(usuario, idOCodigo);
    return this.repo.eventos(pedido.id);
  }

  async pagos(usuario: UsuarioAutenticado, idOCodigo: string): Promise<PagoDto[]> {
    const pedido = await this.exigirVisible(usuario, idOCodigo);
    return this.repo.pagos(pedido.id);
  }

  /**
   * Cambia el estado aplicando la máquina de estados, todo en UNA transacción: el pedido, el evento de trazabilidad
   * (solo se agrega), el inventario, el pago y la comisión/liquidación se mueven juntos o no se mueve nada.
   */
  async cambiarEstado(usuario: UsuarioAutenticado, idOCodigo: string, cambio: CambioEstadoDto): Promise<PedidoDto> {
    const id = await this.db.transaccion(async (tx) => {
      const pedido = await this.repo.bloquear(tx, idOCodigo);
      if (!pedido || !puedeVerPedido(usuario, pedido)) throw Errores.pedidoNoEncontrado();

      const rol = rolEnPedido(usuario, pedido);
      const transicion = buscarTransicion(pedido.estado, cambio.estado, rol);
      if (!transicion) throw Errores.transicionInvalida(ETIQUETA_ESTADO[pedido.estado], ETIQUETA_ESTADO[cambio.estado]);
      const nota = cambio.nota?.trim() || undefined;
      if (transicion.requiereNota && !nota) throw Errores.notaRequerida();

      await this.repo.actualizarEstado(tx, pedido.id, cambio.estado);
      await this.repo.registrarEvento(tx, {
        pedidoId: pedido.id,
        anterior: pedido.estado,
        estado: cambio.estado,
        actorId: usuario.id,
        actorNombre: usuario.nombre,
        actorRol: rol,
        nota,
      });

      const inventario = efectoInventario(pedido.estado, cambio.estado);
      if (inventario !== 0) await this.repo.ajustarInventario(tx, pedido.id, inventario);

      if (cambio.estado === 'confirmado') {
        const referencia =
          cambio.referenciaPago?.trim() || `${PREFIJO_REFERENCIA[pedido.metodoPago]}-${randomInt(100000, 1000000)}`;
        await this.repo.confirmarPago(tx, pedido, referencia);
      } else if (cambio.estado === 'cancelado' || cambio.estado === 'rechazado') {
        await this.repo.rechazarPagoPendiente(tx, pedido.id);
      }

      const comision = efectoComision(cambio.estado);
      if (comision) await this.repo.aplicarEfectoComision(tx, pedido, comision);
      return pedido.id;
    });
    return this.exigirVisible(usuario, id);
  }

  // ───────────── reglas de alcance ─────────────

  private alcanceDe(usuario: UsuarioAutenticado): AlcancePedidos {
    if (usuario.roles.includes('admin')) return { tipo: 'todos' };
    if (usuario.roles.includes('vendedor'))
      return usuario.aliadoId ? { tipo: 'tienda', aliadoId: usuario.aliadoId } : { tipo: 'ninguno' };
    if (usuario.roles.includes('comprador')) return { tipo: 'comprador', usuarioId: usuario.id };
    return { tipo: 'ninguno' };
  }

  /** Un pedido ajeno se responde como «no encontrado» (no se confirma ni que existe). */
  private async exigirVisible(usuario: UsuarioAutenticado, idOCodigo: string): Promise<PedidoDto> {
    const pedido = await this.repo.buscar(idOCodigo);
    if (!pedido || !puedeVerPedido(usuario, pedido)) throw Errores.pedidoNoEncontrado();
    return pedido;
  }
}
