/*
 * Vocabularios cerrados de Zu-Agroo Experiencias. Espejo de `zuu-front/src/app/core/models/experiencias.ts` (la fuente de
 * verdad de las formas del contrato, docs/contrato-experiencias.md): si cambias uno, cambia el otro. El orden de los
 * arreglos es el orden de presentación y de desempate.
 */

export const TIPOS_ESTABLECIMIENTO = [
  'finca_productiva',
  'hospedaje_rural',
  'recreacion_naturaleza',
  'gastronomia_cultura',
  'familiar_educativa',
] as const;
export type TipoEstablecimiento = (typeof TIPOS_ESTABLECIMIENTO)[number];

export const CATEGORIAS_EXPERIENCIA = [
  'hospedaje',
  'camping',
  'recorrido_finca',
  'cabalgata',
  'senderismo',
  'pesca',
  'aire_libre',
  'gastronomia',
  'taller',
  'educativa',
] as const;
export type CategoriaExperiencia = (typeof CATEGORIAS_EXPERIENCIA)[number];

export const UNIDADES_PRECIO_EXPERIENCIA = ['persona', 'noche', 'grupo'] as const;
export type UnidadPrecioExperiencia = (typeof UNIDADES_PRECIO_EXPERIENCIA)[number];

export const ESTADOS_ESTABLECIMIENTO = ['pendiente', 'publicado', 'suspendido'] as const;
export type EstadoEstablecimiento = (typeof ESTADOS_ESTABLECIMIENTO)[number];

export const ESTADOS_SOLICITUD = ['nueva', 'atendida', 'descartada'] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

export const EVENTOS_ESTABLECIMIENTO = ['vista', 'whatsapp', 'telefono'] as const;
export type EventoEstablecimiento = (typeof EVENTOS_ESTABLECIMIENTO)[number];

export const ORDENES_CATALOGO = ['relevancia', 'precio_asc', 'recientes'] as const;
export type OrdenCatalogo = (typeof ORDENES_CATALOGO)[number];

/** Estados a los que el admin puede llevar un establecimiento con `PATCH` (`pendiente` no es un destino). */
export const ESTADOS_DESTINO_ADMIN = ['publicado', 'suspendido'] as const;
export type EstadoDestinoAdmin = (typeof ESTADOS_DESTINO_ADMIN)[number];

/** Orden de las categorías en `EstablecimientoResumen.categorias` (el del vocabulario). */
export const ordenarCategorias = (categorias: readonly string[]): CategoriaExperiencia[] =>
  CATEGORIAS_EXPERIENCIA.filter((c) => categorias.includes(c));
