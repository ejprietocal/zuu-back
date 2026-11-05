/** Estado compartido entre las etapas del generador (no se serializa: solo vive en memoria). */
import type { Azar } from './azar.js';
import type { Tamano } from './aliados-demo.js';
import type {
  AliadoJson,
  ConjuntoDatos,
  MunicipioJson,
  PedidoJson,
  ProductoJson,
  SlugCategoria,
  UsuarioJson,
} from './tipos.js';
import type { DatosBase } from './base.js';

export interface MetaAliado {
  json: AliadoJson;
  k: string;
  marca: string;
  tam: Tamano;
  principal: SlugCategoria;
  cats: readonly SlugCategoria[];
  /** Multiplicador de precios del proveedor. */
  precio: number;
  esBase: boolean;
  estado: 'aprobado' | 'pendiente' | 'suspendido';
  /** Alta, en ms locales. */
  altaMs: number;
  suspendidoMs: number | null;
  vendedor: UsuarioJson;
  /** Peso relativo del proveedor al repartir productos y pedidos. */
  peso: number;
  municipio: MunicipioJson;
}

export type PerfilComprador = 'avicola' | 'ganadero' | 'porcicultor' | 'piscicultor' | 'agricultor' | 'mixto';

export interface MetaComprador {
  json: UsuarioJson;
  perfil: PerfilComprador;
  creadoMs: number;
  municipio: MunicipioJson;
  /** Dirección base de entrega (finca y vereda). */
  direccion: string;
}

/** Datos de un producto que solo necesitan las etapas siguientes (pedidos, reseñas, favoritos). */
export interface MetaProducto {
  producto: ProductoJson;
  aliado: MetaAliado;
  categoria: SlugCategoria;
  /** Qué tanto se pide frente a otros productos. */
  rotacion: number;
  creadoMs: number;
  /** Cantidad típica por línea de pedido de cada unidad (mismo orden que `producto.unidades`). */
  rangosPedido: readonly (readonly [number, number])[];
}

/** Un pedido generado con lo que necesitan las reseñas y las liquidaciones. */
export interface RegistroPedido {
  json: PedidoJson;
  comprador: MetaComprador;
  aliado: MetaAliado;
  items: { meta: MetaProducto; cantidad: number }[];
  /** Instante de la última entrega, en ms locales (null si nunca se entregó). */
  entregadoMs: number | null;
  /** El comprador abrió una reclamación en algún momento. */
  huboReclamo: boolean;
}

export interface Mundo {
  base: DatosBase;
  azar: Azar;
  datos: ConjuntoDatos;
  municipios: Map<string, MunicipioJson>;
  categoriaId: Record<SlugCategoria, string>;
  categoriaSlug: Map<string, SlugCategoria>;
  aliados: MetaAliado[];
  compradores: MetaComprador[];
  admin: UsuarioJson;
  /** Se llena en la etapa de productos. */
  metaProductos: Map<string, MetaProducto>;
  /** Se llena en la etapa de pedidos. */
  pedidos: RegistroPedido[];
}

/** Categorías preferidas por cada perfil de comprador: [principal, secundarias]. */
export const AFINIDAD_PERFIL: Readonly<Record<PerfilComprador, readonly [SlugCategoria, readonly SlugCategoria[]]>> = {
  avicola: ['avicultura', ['agroindustria', 'maquinaria']],
  ganadero: ['ganaderia', ['agricultura', 'maquinaria']],
  porcicultor: ['porcicultura', ['agricultura', 'agroindustria']],
  piscicultor: ['piscicultura', ['maquinaria', 'agricultura']],
  agricultor: ['agricultura', ['maquinaria', 'agroindustria']],
  mixto: ['agricultura', ['ganaderia', 'avicultura', 'porcicultura']],
};
