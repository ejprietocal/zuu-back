import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { Errores } from '../../common/exceptions/api-error.js';
import type { MetodoPago, OrigenPedido } from '../../common/types/dominio.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { calcularComision, resolverPorcentaje } from '../comisiones/domain/comisiones.js';
import { alcanceDe } from './domain/alcance.js';
import {
  armarLineas,
  totalesPedido,
  type ItemSolicitado,
  type LineaPedido,
  type TotalesPedido,
} from './domain/nuevo-pedido.js';
import {
  buscarTransicion,
  efectoComision,
  efectoInventario,
  ETIQUETA_ESTADO,
  puedeVerPedido,
  rolEnPedido,
} from './domain/pedido-estados.js';
import type {
  CambioEstadoDto,
  FiltroPedidosDto,
  NuevoPedidoDto,
  PagoDto,
  PedidoDto,
  PedidoEventoDto,
} from './dto/pedido.dto.js';
import { CodigosRepository } from './codigos.repository.js';
import { ErroresPedido } from './pedidos.errores.js';
import { PedidosCreacionRepository } from './pedidos-creacion.repository.js';
import { PedidosRepository } from './pedidos.repository.js';

const PREFIJO_REFERENCIA: Record<MetodoPago, string> = {
  transferencia: 'TRF',
  acuerdo: 'ACU',
  contraentrega: 'ENT',
  efectivo: 'ENT',
};

/** Lo que hace falta para crear un pedido (lo comparten el carrito y las cotizaciones). */
export interface DatosPedido {
  aliadoId: string;
  items: ItemSolicitado[];
  municipioEntregaId: string;
  direccionEntrega: string;
  metodoPago: MetodoPago;
  notas?: string;
}

/** Resultado de crear un pedido dentro de una transacción. */
export interface PedidoCreado {
  id: string;
  codigo: string;
  lineas: LineaPedido[];
  totales: TotalesPedido;
}

@Injectable()
export class PedidosService {
  constructor(
    private readonly repo: PedidosRepository,
    private readonly creacion: PedidosCreacionRepository,
    private readonly codigos: CodigosRepository,
    private readonly db: DatabaseService,
  ) {}

  /**
   * Un pedido de UN proveedor, en estado «Creado»: valida tienda, productos, stock, cobertura y dirección; valora con
   * precio por volumen + transporte; congela la comisión (pendiente) y deja el evento inicial. Todo en una transacción.
   */
  async crear(usuario: UsuarioAutenticado, dto: NuevoPedidoDto): Promise<PedidoDto> {
    const creado = await this.db.transaccion((tx) =>
      this.crearEnTransaccion(
        tx,
        usuario,
        {
          aliadoId: dto.aliadoId,
          items: dto.items,
          municipioEntregaId: dto.municipioEntregaId,
          direccionEntrega: dto.direccionEntrega,
          metodoPago: dto.metodoPago,
          notas: dto.notas?.trim() || undefined,
        },
        'carrito',
      ),
    );
    return this.exigirVisible(usuario, creado.id);
  }

  /**
   * Núcleo de la creación, dentro de la transacción de quien llama (así una cotización crea su pedido en la misma
   * transacción). No lee por el pool: todo va por `tx`.
   */
  async crearEnTransaccion(
    tx: Consulta,
    usuario: UsuarioAutenticado,
    datos: DatosPedido,
    origen: OrigenPedido,
  ): Promise<PedidoCreado> {
    if (!usuario.roles.includes('comprador')) throw Errores.sinPermiso();
    const comprador = await this.creacion.comprador(tx, usuario.id);
    if (!comprador) throw Errores.noAutenticado();
    if (!comprador.activo) throw Errores.usuarioInactivo();

    const aliado = await this.creacion.aliado(tx, datos.aliadoId);
    if (aliado?.estado !== 'aprobado') throw ErroresPedido.tiendaNoDisponible();
    if (!datos.items.length) throw ErroresPedido.pedidoVacio();
    const direccion = datos.direccionEntrega.trim();
    if (origen === 'carrito' && !direccion) throw ErroresPedido.direccionRequerida();

    if (!(await this.creacion.existeMunicipio(tx, datos.municipioEntregaId))) throw Errores.municipioNoEncontrado();
    const cobertura = await this.creacion.cobertura(tx, datos.aliadoId, datos.municipioEntregaId);
    if (!cobertura) throw Errores.sinCobertura(aliado.nombre);

    const unidades = await this.creacion.unidadesDeLaTienda(tx, datos.aliadoId, [
      ...new Set(datos.items.map((i) => i.unidadId)),
    ]);
    const lineas = armarLineas(datos.items, new Map(unidades.map((u) => [u.unidadId, u])));
    const totales = totalesPedido(lineas, cobertura.costoEnvio);

    // Comisión: aliado → categoría → operación → global. La categoría es la del primer renglón (igual que el mock).
    const categoriaId = lineas[0].categoriaId;
    const porcentaje = resolverPorcentaje(await this.creacion.reglasDeComision(tx), {
      aliadoId: datos.aliadoId,
      categoriaId,
      origen,
    });
    const comision = calcularComision(totales.subtotal, porcentaje);

    // Lo último antes de insertar: el bloqueo del consecutivo se retiene solo hasta el COMMIT.
    const codigo = await this.codigos.siguiente(tx, 'ZA');

    const id = await this.creacion.insertarPedido(tx, {
      codigo,
      origen,
      compradorId: usuario.id,
      aliadoId: datos.aliadoId,
      ...totales,
      metodoPago: datos.metodoPago,
      municipioEntregaId: datos.municipioEntregaId,
      direccionEntrega: direccion,
      notas: datos.notas,
    });
    await this.creacion.insertarItems(tx, id, lineas);
    await this.creacion.insertarComision(tx, {
      pedidoId: id,
      aliadoId: datos.aliadoId,
      categoriaId,
      base: totales.subtotal,
      porcentaje,
      ...comision,
    });
    await this.repo.registrarEvento(tx, {
      pedidoId: id,
      anterior: null,
      estado: 'creado',
      actorId: usuario.id,
      actorNombre: comprador.nombre,
      actorRol: 'comprador',
      nota: origen === 'cotizacion' ? 'Cotización enviada.' : undefined,
    });
    return { id, codigo, lineas, totales };
  }

  /** Admin ve todos; vendedor los de su tienda; comprador los suyos. */
  async listar(usuario: UsuarioAutenticado, filtro: FiltroPedidosDto): Promise<Pagina<PedidoDto>> {
    const ventana = resolverPagina(filtro, 10);
    const { pedidos, total } = await this.repo.listar(
      alcanceDe(usuario),
      { estados: filtro.estado, aliadoId: filtro.aliadoId ?? filtro.aliado, q: filtro.q },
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

  /** Un pedido ajeno se responde como «no encontrado» (no se confirma ni que existe). */
  private async exigirVisible(usuario: UsuarioAutenticado, idOCodigo: string): Promise<PedidoDto> {
    const pedido = await this.repo.buscar(idOCodigo);
    if (!pedido || !puedeVerPedido(usuario, pedido)) throw Errores.pedidoNoEncontrado();
    return pedido;
  }
}
