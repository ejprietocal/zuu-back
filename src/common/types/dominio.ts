/** Uniones de cadenas del dominio: espejo de los modelos TypeScript del front (`zuu-front/src/app/core/models`). */

export const METODOS_PAGO = ['transferencia', 'contraentrega', 'efectivo', 'acuerdo'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

export const ESTADOS_ALIADO = ['pendiente', 'aprobado', 'suspendido'] as const;
export type EstadoAliado = (typeof ESTADOS_ALIADO)[number];

export const ESTADOS_PEDIDO = [
  'creado',
  'aceptado',
  'rechazado',
  'confirmado',
  'entregado',
  'cancelado',
  'devuelto',
  'en_reclamacion',
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const ORIGENES_PEDIDO = ['carrito', 'cotizacion'] as const;
export type OrigenPedido = (typeof ORIGENES_PEDIDO)[number];

export const ESTADOS_COMISION = ['pendiente', 'confirmada', 'ajustada', 'pagada', 'anulada'] as const;
export type EstadoComision = (typeof ESTADOS_COMISION)[number];

export const ESTADOS_LIQUIDACION = ['abierta', 'cerrada', 'pagada'] as const;
export type EstadoLiquidacion = (typeof ESTADOS_LIQUIDACION)[number];

export const ESTADOS_PAGO = ['pendiente', 'confirmado', 'rechazado'] as const;
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

export const ESTADOS_COTIZACION = ['enviada', 'respondida', 'aceptada', 'vencida'] as const;
export type EstadoCotizacion = (typeof ESTADOS_COTIZACION)[number];

export const ALCANCES_COMISION = ['global', 'aliado', 'categoria', 'operacion'] as const;
export type AlcanceComision = (typeof ALCANCES_COMISION)[number];

// ───────────── Profesionales del agro (Entrega 2A) ─────────────

export const ESPECIALIDADES = [
  'zootecnia',
  'veterinaria',
  'agronomia',
  'piscicultura',
  'ingenieria_agricola',
  'administracion_agropecuaria',
] as const;
export type Especialidad = (typeof ESPECIALIDADES)[number];

/** Modalidad de atención del PERFIL (no confundir con `servicios.modalidad` de la BD: presencial | virtual). */
export const MODALIDADES_ATENCION = ['visita', 'virtual'] as const;
export type ModalidadAtencion = (typeof MODALIDADES_ATENCION)[number];

export const UNIDADES_SERVICIO = ['consulta', 'visita', 'hora', 'proyecto', 'mes'] as const;
export type UnidadServicio = (typeof UNIDADES_SERVICIO)[number];

/** En orden canónico: la API siempre entrega los días en este orden. */
export const DIAS_SEMANA = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'] as const;
export type DiaSemana = (typeof DIAS_SEMANA)[number];

export const CANALES_CONTACTO = ['telefono', 'correo', 'whatsapp'] as const;
export type CanalContacto = (typeof CANALES_CONTACTO)[number];

export const ESTADOS_FICHA = ['incompleta', 'en_revision', 'publicada', 'desactivada'] as const;
export type EstadoFichaProfesional = (typeof ESTADOS_FICHA)[number];
