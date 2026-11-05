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
