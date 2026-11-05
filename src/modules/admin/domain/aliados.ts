import type { EstadoAliado } from '../../../common/types/dominio.js';

/**
 * Transiciones de estado de una tienda (aliado) que hace el administrador:
 *   pendiente → aprobado (aprobar) · aprobado → suspendido (suspender, con motivo) · suspendido → aprobado (reactivar).
 */
export type AccionAliado = 'aprobar' | 'suspender' | 'reactivar';

export const DESDE: Record<AccionAliado, EstadoAliado> = {
  aprobar: 'pendiente',
  suspender: 'aprobado',
  reactivar: 'suspendido',
};
export const HACIA: Record<AccionAliado, EstadoAliado> = {
  aprobar: 'aprobado',
  suspender: 'suspendido',
  reactivar: 'aprobado',
};

export const MENSAJE_TRANSICION: Record<AccionAliado, string> = {
  aprobar: 'Solo se puede aprobar un aliado que está pendiente.',
  suspender: 'Solo se puede suspender un aliado aprobado.',
  reactivar: 'Solo se puede reactivar un aliado suspendido.',
};

export const puedeHacer = (accion: AccionAliado, estado: EstadoAliado): boolean => DESDE[accion] === estado;

export const MOTIVO_MIN = 5;

/** El motivo de suspensión recortado, o `undefined` si es demasiado corto. */
export function motivoValido(motivo: string | undefined): string | undefined {
  const limpio = (motivo ?? '').trim();
  return limpio.length >= MOTIVO_MIN ? limpio : undefined;
}
