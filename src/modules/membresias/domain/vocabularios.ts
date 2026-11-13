import { ROLES_CON_MEMBRESIA, type RolConMembresia } from '../../../common/membresias/limites.js';

export { ROLES_CON_MEMBRESIA, type RolConMembresia };

/*
 * Vocabularios cerrados de Membresías. Espejo de `zuu-front/src/app/core/models/membresias.ts` (contrato:
 * docs/contrato-membresias.md). Los `CHECK` de la migración 0005 imponen los mismos valores.
 */

/** Cómo se pagó. Un periodo promocional es un pago de método `cortesia` con monto 0. */
export const METODOS_PAGO = ['transferencia', 'nequi', 'daviplata', 'efectivo', 'cortesia', 'otro'] as const;
export type MetodoPago = (typeof METODOS_PAGO)[number];

/** Estados que se almacenan. `vencida` NO se almacena: es una `activa` cuya vigencia terminó. */
export const ESTADOS_ALMACENADOS = ['solicitada', 'activa', 'rechazada', 'cancelada'] as const;
export type EstadoAlmacenado = (typeof ESTADOS_ALMACENADOS)[number];

/** Estado ya resuelto que devuelve la API. */
export const ESTADOS_MEMBRESIA = ['solicitada', 'activa', 'vencida', 'rechazada', 'cancelada'] as const;
export type EstadoMembresia = (typeof ESTADOS_MEMBRESIA)[number];

/** Acciones del admin sobre una membresía (`PATCH /admin/membresias/:id`). */
export const ACCIONES_MEMBRESIA = ['aprobar', 'rechazar', 'cancelar'] as const;
export type AccionMembresia = (typeof ACCIONES_MEMBRESIA)[number];

/** Una membresía activa que vence en este número de días (o menos) cuenta como «por vencer». */
export const DIAS_POR_VENCER = 30;

/** Motivos que el sistema escribe solo (no los teclea nadie). */
export const MOTIVO_CAMBIO_DE_NIVEL = 'Cambio de nivel';
export const MOTIVO_ATENDIDA_POR_ADMIN = 'Atendida por el administrador';
export const MOTIVO_RETIRADA = 'Retirada por el usuario';
