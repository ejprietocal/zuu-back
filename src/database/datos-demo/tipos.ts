/**
 * Forma de los JSON del juego de datos: la de `src/database/seeds/data/*.json` (a su vez la de los modelos del front).
 * El `seed-runner` ignora los campos de solo lectura (nombres derivados, resúmenes) pero se conservan por paridad.
 */
export interface DepartamentoJson {
  id: string;
  nombre: string;
  codigoDane: string;
}
export interface MunicipioJson {
  id: string;
  departamentoId: string;
  nombre: string;
  codigoDane: string;
  lat: number;
  lng: number;
}
export interface CategoriaJson {
  id: string;
  slug: string;
  nombre: string;
  descripcion: string;
  icono: string;
}
export interface UsuarioJson {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  roles: string[];
  municipioId: string;
  aliadoId?: string;
  finca?: string;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso?: string;
  password: string;
}
export interface CoberturaJson {
  municipioId: string;
  costoEnvio: number;
  diasEntrega: number;
}
export interface AliadoJson {
  id: string;
  slug: string;
  nombre: string;
  logo: string;
  verificado: boolean;
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  calificacion: number;
  numCalificaciones: number;
  usuarioId: string;
  descripcion: string;
  direccion: string;
  telefono: string;
  email: string;
  horario: string;
  metodosPago: string[];
  cobertura: CoberturaJson[];
  categoriaIds: string[];
  estado: string;
  visitas: number;
  lat: number;
  lng: number;
  creadoEn: string;
  /** Auditoría de la aprobación (columnas de la migración 0002; el seed-runner las ignora). */
  aprobadoEn?: string;
  suspendidoEn?: string;
  motivoSuspension?: string;
}
export interface PrecioVolumenJson {
  id: string;
  cantidadMinima: number;
  precio: number;
}
export interface UnidadJson {
  id: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  preciosVolumen: PrecioVolumenJson[];
  inventario: { cantidad: number; umbralBajo: number; actualizadoEn: string };
}
export interface ProductoJson {
  id: string;
  slug: string;
  aliadoId: string;
  categoriaId: string;
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  imagen: string | null;
  unidades: UnidadJson[];
  activo: boolean;
  destacado: boolean;
  calificacion: number;
  numCalificaciones: number;
  creadoEn: string;
  actualizadoEn: string;
}
export interface PedidoItemJson {
  id: string;
  productoId: string;
  unidadId: string;
  nombreProducto: string;
  nombreUnidad: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}
export interface ComisionResumenJson {
  id: string;
  porcentaje: number;
  valor: number;
  netoAliado: number;
  estado: string;
}
export interface PedidoJson {
  id: string;
  codigo: string;
  origen: string;
  compradorId: string;
  compradorNombre: string;
  aliadoId: string;
  aliadoNombre: string;
  estado: string;
  items: PedidoItemJson[];
  subtotal: number;
  costoTransporte: number;
  total: number;
  metodoPago: string;
  municipioEntregaId: string;
  municipioEntregaNombre: string;
  direccionEntrega: string;
  notas?: string;
  comision: ComisionResumenJson;
  creadoEn: string;
  actualizadoEn: string;
}
export interface PedidoEventoJson {
  id: string;
  pedidoId: string;
  estadoAnterior: string | null;
  estado: string;
  actorId: string | null;
  actorNombre: string;
  actorRol: string;
  nota?: string;
  creadoEn: string;
}
export interface PagoJson {
  id: string;
  pedidoId: string;
  metodo: string;
  valor: number;
  estado: string;
  referencia?: string;
  fecha: string;
}
export interface ComisionJson {
  id: string;
  pedidoId: string;
  pedidoCodigo: string;
  aliadoId: string;
  aliadoNombre: string;
  categoriaId: string;
  base: number;
  porcentaje: number;
  valor: number;
  netoAliado: number;
  estado: string;
  liquidacionId?: string;
  creadoEn: string;
  actualizadoEn: string;
}
export interface ComisionConfigJson {
  id: string;
  alcance: string;
  aliadoId?: string;
  categoriaId?: string;
  tipoOperacion?: string;
  porcentaje: number;
  activo: boolean;
  actualizadoEn: string;
}
export interface LiquidacionJson {
  id: string;
  aliadoId: string;
  aliadoNombre: string;
  periodo: string;
  numPedidos: number;
  totalVentas: number;
  totalComisiones: number;
  netoAliado: number;
  estado: string;
  pagadaEn?: string;
  creadoEn: string;
}
export interface CalificacionJson {
  id: string;
  aliadoId: string;
  productoId?: string;
  compradorId: string;
  compradorNombre: string;
  puntaje: number;
  comentario: string;
  creadoEn: string;
}
export interface CotizacionItemJson {
  productoId: string;
  unidadId: string;
  nombreProducto: string;
  nombreUnidad: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}
export interface CotizacionJson {
  id: string;
  codigo: string;
  compradorId: string;
  aliadoId: string;
  aliadoNombre: string;
  items: CotizacionItemJson[];
  municipioEntregaId: string;
  municipioEntregaNombre: string;
  subtotal: number;
  transporteEstimado: number;
  totalEstimado: number;
  estado: string;
  pedidoId?: string;
  notas?: string;
  creadoEn: string;
  vigenteHasta: string;
}
export interface FavoritoJson {
  usuarioId: string;
  productoId: string;
}
export interface ListaRecurrenteJson {
  id: string;
  usuarioId: string;
  nombre: string;
  items: { productoId: string; unidadId: string; cantidad: number }[];
}

// ───────── Etapa 2 (no las siembra el seed-runner: las inserta el pipeline del SQL de demostración) ─────────
export interface TransportadorJson {
  id: string;
  usuarioId: string;
  nombreComercial: string;
  tipoVehiculo: string;
  capacidadKg: number;
  placa: string;
  municipioBaseId: string;
  activo: boolean;
}
export interface ProfesionalJson {
  id: string;
  usuarioId: string;
  especialidad: string;
  descripcion: string;
  municipioId: string;
  verificado: boolean;
}
export interface ServicioJson {
  id: string;
  profesionalId: string;
  nombre: string;
  descripcion: string;
  modalidad: string;
  precio: number;
  activo: boolean;
}

/** Todo el juego de datos (un arreglo por archivo JSON). */
export interface ConjuntoDatos {
  departamentos: DepartamentoJson[];
  municipios: MunicipioJson[];
  categorias: CategoriaJson[];
  usuarios: UsuarioJson[];
  aliados: AliadoJson[];
  productos: ProductoJson[];
  'comision-config': ComisionConfigJson[];
  pedidos: PedidoJson[];
  'pedido-eventos': PedidoEventoJson[];
  pagos: PagoJson[];
  liquidaciones: LiquidacionJson[];
  comisiones: ComisionJson[];
  calificaciones: CalificacionJson[];
  cotizaciones: CotizacionJson[];
  favoritos: FavoritoJson[];
  'listas-recurrentes': ListaRecurrenteJson[];
  transportadores: TransportadorJson[];
  profesionales: ProfesionalJson[];
  servicios: ServicioJson[];
}

export type NombreArchivo = keyof ConjuntoDatos;

/** Orden en que se escriben/leen los archivos. */
export const ARCHIVOS: readonly NombreArchivo[] = [
  'departamentos',
  'municipios',
  'categorias',
  'usuarios',
  'aliados',
  'productos',
  'comision-config',
  'pedidos',
  'pedido-eventos',
  'pagos',
  'liquidaciones',
  'comisiones',
  'calificaciones',
  'cotizaciones',
  'favoritos',
  'listas-recurrentes',
  'transportadores',
  'profesionales',
  'servicios',
];

export type SlugCategoria =
  'avicultura' | 'ganaderia' | 'porcicultura' | 'piscicultura' | 'agricultura' | 'maquinaria' | 'agroindustria';

export const SLUGS_CATEGORIA: readonly SlugCategoria[] = [
  'avicultura',
  'ganaderia',
  'porcicultura',
  'piscicultura',
  'agricultura',
  'maquinaria',
  'agroindustria',
];
