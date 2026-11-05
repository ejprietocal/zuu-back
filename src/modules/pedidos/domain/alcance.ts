import type { QuienActua } from './pedido-estados.js';

/** A qué pedidos (o cotizaciones) tiene acceso quien consulta: según su rol. */
export type AlcancePedidos =
  | { tipo: 'todos' }
  | { tipo: 'tienda'; aliadoId: string }
  | { tipo: 'comprador'; usuarioId: string }
  | { tipo: 'ninguno' };

/** Admin ve todo; vendedor lo de su tienda; comprador lo suyo; cualquier otro rol, nada. */
export function alcanceDe(usuario: QuienActua): AlcancePedidos {
  if (usuario.roles.includes('admin')) return { tipo: 'todos' };
  if (usuario.roles.includes('vendedor'))
    return usuario.aliadoId ? { tipo: 'tienda', aliadoId: usuario.aliadoId } : { tipo: 'ninguno' };
  if (usuario.roles.includes('comprador')) return { tipo: 'comprador', usuarioId: usuario.id };
  return { tipo: 'ninguno' };
}
