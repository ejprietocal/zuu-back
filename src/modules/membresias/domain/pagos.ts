import { esEnteroEnRango, limpiar } from './campos.js';
import { esDiaValido } from './vigencia.js';
import { METODOS_PAGO, type MetodoPago } from './vocabularios.js';

/*
 * Reglas del pago de una membresía (lo registra el admin a mano). Puras, con prueba unitaria. Contrato: §2 R3/R4.
 */

export const MESES_MIN = 1;
export const MESES_MAX = 24;
export const MONTO_MAX = 100_000_000;
export const REFERENCIA_MAX = 80;
export const NOTA_MAX = 500;

/** Datos de pago de un cuerpo ya parseado (`AprobarMembresiaDto`, `AsignarMembresiaDto`, `NuevoPagoDto` lo cumplen). */
export interface PagoEntrada {
  /** Obligatorios para aprobar/asignar/renovar, pero un cuerpo de `PATCH …/:id` con otra acción puede no traerlos: la validación lo dice. */
  meses?: number;
  metodo?: string;
  monto?: number;
  referencia?: string | null;
  pagadoEn?: string | null;
}

export interface PagoNormalizado {
  meses: number;
  metodo: string;
  monto: number;
  referencia: string;
  /** `AAAA-MM-DD`; si no se envía, hoy. */
  pagadoEn: string;
}

export function normalizarPago(p: PagoEntrada, hoy: string): PagoNormalizado {
  return {
    // Si faltan, `validarPago` los rechaza antes de que nadie los use como número.
    meses: p.meses as number,
    metodo: limpiar(p.metodo),
    monto: p.monto as number,
    referencia: limpiar(p.referencia),
    pagadoEn: limpiar(p.pagadoEn) || hoy,
  };
}

/** Errores por campo de un pago normalizado (vacío = válido). `hoy` es `AAAA-MM-DD` en hora de Colombia. */
export function validarPago(p: PagoNormalizado, hoy: string): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!esEnteroEnRango(p.meses, MESES_MIN, MESES_MAX)) errores['meses'] = `Indica entre ${MESES_MIN} y ${MESES_MAX} meses`;
  if (!(METODOS_PAGO as readonly string[]).includes(p.metodo)) errores['metodo'] = 'Elige cómo se pagó';
  if (!esEnteroEnRango(p.monto, 0, MONTO_MAX)) errores['monto'] = 'Indica el valor pagado en pesos, como número entero (0 o más)';
  else if (p.metodo === 'cortesia' && p.monto !== 0) errores['monto'] = 'Una cortesía no tiene valor: el monto debe ser 0';
  if (p.referencia.length > REFERENCIA_MAX) errores['referencia'] = `Máximo ${REFERENCIA_MAX} caracteres`;
  if (!esDiaValido(p.pagadoEn)) errores['pagadoEn'] = 'Usa el formato AAAA-MM-DD';
  else if (p.pagadoEn > hoy) errores['pagadoEn'] = 'La fecha del pago no puede ser futura';
  return errores;
}

export const metodoDe = (p: PagoNormalizado): MetodoPago => p.metodo as MetodoPago;
