import { esEnteroEnRango } from './campos.js';

/*
 * Reglas de la configuración general de membresías (`membresia_config`, una sola fila). Contrato: §1.
 */

export const PRECIO_TOPE = 10_000_000;

export interface ConfigEntrada {
  precioMinimo: number;
  precioMaximo: number;
  exigirMembresia: boolean;
}

/** Errores por campo de la configuración (vacío = válida). */
export function validarConfig(c: ConfigEntrada): Record<string, string> {
  const errores: Record<string, string> = {};
  if (!esEnteroEnRango(c.precioMinimo, 0, PRECIO_TOPE)) errores['precioMinimo'] = 'Indica un precio mínimo en pesos, como número entero';
  if (!esEnteroEnRango(c.precioMaximo, 0, PRECIO_TOPE)) errores['precioMaximo'] = 'Indica un precio máximo en pesos, como número entero';
  else if (!errores['precioMinimo'] && c.precioMaximo < c.precioMinimo)
    errores['precioMaximo'] = 'El precio máximo no puede ser menor que el mínimo';
  if (typeof c.exigirMembresia !== 'boolean') errores['exigirMembresia'] = 'Debe ser verdadero o falso';
  return errores;
}
