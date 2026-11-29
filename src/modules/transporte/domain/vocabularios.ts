/*
 * Vocabularios cerrados de Transporte y logística. Espejo de `zuu-front/src/app/core/models/transporte.ts` (la fuente de
 * verdad de las formas del contrato, docs/contrato-transporte.md): si cambias uno, cambia el otro y el CHECK de la
 * migración 0008. El orden de los arreglos es el orden de presentación.
 */

/** Tipo de vehículo, de menor a mayor capacidad. */
export const TIPOS_VEHICULO = [
  'motocarro',
  'camioneta',
  'camion_pequeno',
  'turbo',
  'camion_sencillo',
  'doble_troque',
  'tractomula',
] as const;
export type TipoVehiculo = (typeof TIPOS_VEHICULO)[number];

/** Lo que se quiere mover en una solicitud de flete. */
export const TIPOS_CARGA = [
  'animales_vivos',
  'cosecha',
  'concentrado_insumos',
  'maquinaria_equipos',
  'refrigerada',
  'materiales',
  'otra',
] as const;
export type TipoCarga = (typeof TIPOS_CARGA)[number];

export const ESTADOS_SOLICITUD_FLETE = ['nueva', 'atendida', 'descartada'] as const;
export type EstadoSolicitudFlete = (typeof ESTADOS_SOLICITUD_FLETE)[number];

/**
 * Estado DERIVADO del perfil (no se guarda), en el orden en que se evalúa: `desactivado` (el admin lo apagó o la cuenta ya no
 * está activa con el rol), `incompleto` (le falta algo para mostrarse), `sin_membresia` (completo, pero su membresía no lo
 * expone) y `visible` (sale en el directorio).
 */
export const ESTADOS_PERFIL_TRANSPORTE = ['visible', 'incompleto', 'sin_membresia', 'desactivado'] as const;
export type EstadoPerfilTransporte = (typeof ESTADOS_PERFIL_TRANSPORTE)[number];

/** Claves de lo que le falta a un perfil para mostrarse (`completitud.faltantes`), en el orden del formulario. */
export const CAMPOS_COMPLETITUD = ['nombre', 'vehiculo', 'capacidadKg', 'zonas', 'contacto', 'descripcion'] as const;
export type CampoCompletitud = (typeof CAMPOS_COMPLETITUD)[number];

export const esDe = <T extends string>(vocabulario: readonly T[], valor: unknown): valor is T =>
  typeof valor === 'string' && (vocabulario as readonly string[]).includes(valor);
