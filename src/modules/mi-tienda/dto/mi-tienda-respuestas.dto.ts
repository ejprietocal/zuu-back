import type { EstadoAliado, MetodoPago } from '../../../common/types/dominio.js';
import { AliadoCoberturaDto } from '../../aliados/dto/aliado.dto.js';
import { PedidoDto } from '../../pedidos/dto/pedido.dto.js';
import { ProductoUnidadDto } from '../../productos/dto/producto.dto.js';
import type { PeriodoPanel } from '../domain/periodos.js';

/*
 * Respuestas de «mi tienda». Tienen exactamente la forma de `zuu-front/src/app/core/models/vendedor.ts` (camelCase).
 */

export class PuntoVentaDiaDto {
  /** `YYYY-MM-DD` (hora de Colombia). */
  fecha: string;
  /** Ventas entregadas ese día, en COP (subtotal de productos, sin transporte). */
  ventas: number;
  /** Pedidos entregados ese día. */
  pedidos: number;
}

export class AlertaInventarioDto {
  productoId: string;
  productoNombre: string;
  unidadId: string;
  unidadNombre: string;
  cantidad: number;
  umbralBajo: number;
  estado: 'agotado' | 'bajo';
  actualizadoEn: string;
}

export class ResumenComisionesDto {
  /** Comisión de pedidos que aún no se entregan. */
  pendiente: number;
  /** Pedidos entregados (comisión confirmada) o ajustados que entran en una liquidación sin pagar. */
  porLiquidar: number;
  pagada: number;
}

export class ResumenTiendaIdentidadDto {
  id: string;
  slug: string;
  nombre: string;
  logo: string;
  estado: EstadoAliado;
  verificado: boolean;
}

export class ResumenVentasDto {
  /** Suma del subtotal de los pedidos **entregados** en el periodo (por día de entrega, hora de Colombia). */
  total: number;
  /** Cuántos pedidos entregados suman ese total. */
  pedidos: number;
  /** Lo mismo en el periodo anterior de igual duración (para la variación). */
  anterior: number;
  /** Pedidos confirmados (pago o acuerdo listo) que aún no se entregan, en COP. */
  porEntregar: number;
}

export class ResumenInventarioDto {
  agotados: number;
  bajos: number;
}

export class ResumenVisitasDto {
  /** Estimación: promedio diario de la vida de la tienda × días del periodo (aún no hay bitácora de visitas). */
  periodo: number;
  /** Visitas acumuladas de la tienda. */
  total: number;
}

export class ResumenAtencionDto {
  /** Pedidos en estado «Creado», los más antiguos primero (máximo 5). */
  pedidos: PedidoDto[];
  /** Unidades agotadas o con bajo inventario de productos activos, las agotadas primero (máximo 6). */
  inventario: AlertaInventarioDto[];
}

export class ResumenCatalogoDto {
  productos: number;
  activos: number;
}

/** `GET /mi-tienda/resumen`: cifras, serie diaria y pendientes del panel. Solo datos reales de la tienda del vendedor. */
export class ResumenTiendaDto {
  periodo: PeriodoPanel;
  /** `YYYY-MM-DD`, ambos incluidos. */
  desde: string;
  hasta: string;
  tienda: ResumenTiendaIdentidadDto;
  ventas: ResumenVentasDto;
  /** Pedidos creados en el periodo, sin importar su estado. */
  pedidosRecibidos: number;
  /** Pedidos en estado «Creado» (no depende del periodo). */
  pedidosPorAceptar: number;
  inventario: ResumenInventarioDto;
  comisiones: ResumenComisionesDto;
  visitas: ResumenVisitasDto;
  /** Un punto por cada día del periodo. */
  ventasPorDia: PuntoVentaDiaDto[];
  atencion: ResumenAtencionDto;
  catalogo: ResumenCatalogoDto;
  coberturaMunicipios: number;
}

/** Producto de la tienda (`Producto` del front). Incluye los inactivos. */
export class ProductoTiendaDto {
  id: string;
  slug: string;
  aliadoId: string;
  categoriaId: string;
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  /** URL de imagen; `null` si el front dibuja la ilustración de la categoría. */
  imagen: string | null;
  unidades: ProductoUnidadDto[];
  activo: boolean;
  destacado: boolean;
  calificacion: number;
  numCalificaciones: number;
  creadoEn: string;
  actualizadoEn: string;
}

export class InventarioFilaDto {
  cantidad: number;
  umbralBajo: number;
  actualizadoEn: string;
}

/** Una fila por unidad de comercialización. */
export class FilaInventarioDto {
  productoId: string;
  productoNombre: string;
  productoActivo: boolean;
  categoriaId: string;
  categoriaSlug: string;
  marca: string;
  unidadId: string;
  unidadNombre: string;
  abreviatura: string;
  esPrincipal: boolean;
  inventario: InventarioFilaDto;
}

export class PerfilTiendaDto {
  id: string;
  slug: string;
  nombre: string;
  /** Ruta o `data:` URL del logo. */
  logo: string;
  verificado: boolean;
  estado: EstadoAliado;
  municipioNombre: string;
  departamentoNombre: string;
  descripcion: string;
  direccion: string;
  telefono: string;
  horario: string;
  metodosPago: MetodoPago[];
  categoriaIds: string[];
  cobertura: AliadoCoberturaDto[];
  calificacion: number;
  numCalificaciones: number;
}
