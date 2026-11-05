import { HttpStatus, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { ApiError } from '../exceptions/api-error.js';

/** Mensajes en español para las restricciones de class-validator que no traen uno propio en el DTO. */
const MENSAJES: Record<string, string> = {
  isNotEmpty: 'Obligatorio',
  isDefined: 'Obligatorio',
  isString: 'Debe ser texto',
  isEmail: 'Correo no válido',
  isUUID: 'Identificador no válido',
  isInt: 'Debe ser un número entero',
  isNumber: 'Debe ser un número',
  isBoolean: 'Debe ser verdadero o falso',
  isPositive: 'Debe ser mayor que cero',
  min: 'Valor demasiado bajo',
  max: 'Valor demasiado alto',
  minLength: 'Es demasiado corto',
  maxLength: 'Es demasiado largo',
  isIn: 'Valor no permitido',
  isEnum: 'Valor no permitido',
  isArray: 'Debe ser una lista',
  arrayNotEmpty: 'Debe tener al menos un elemento',
  arrayMinSize: 'Debe tener más elementos',
  isObject: 'Debe ser un objeto',
  whitelistValidation: 'Campo no permitido',
};

/** Con varias restricciones fallando a la vez, se muestra la más básica (p. ej. «Obligatorio» antes que «Máximo 128 caracteres»). */
const PRIORIDAD = Object.keys(MENSAJES);
const rango = (clave: string): number => {
  const i = PRIORIDAD.indexOf(clave);
  return i === -1 ? PRIORIDAD.length : i;
};

/** Aplana el árbol de errores de class-validator a `{ 'items.0.cantidad': 'Debe ser un número entero' }`. */
export function aplanarErrores(errores: ValidationError[], prefijo = ''): Record<string, string> {
  const detalles: Record<string, string> = {};
  for (const error of errores) {
    const ruta = prefijo ? `${prefijo}.${error.property}` : error.property;
    if (error.constraints) {
      const [clave, mensaje] = Object.entries(error.constraints).sort(([a], [b]) => rango(a) - rango(b))[0];
      // Los mensajes por defecto de class-validator empiezan por el nombre del campo (en inglés): se traducen.
      detalles[ruta] = mensaje.startsWith(`${error.property} `) ? (MENSAJES[clave] ?? 'Valor no válido') : mensaje;
    }
    if (error.children?.length) Object.assign(detalles, aplanarErrores(error.children, ruta));
  }
  return detalles;
}

/** ValidationPipe global: elimina campos desconocidos, convierte tipos y responde `VALIDACION_FALLIDA` con detalle por campo. */
export const crearValidationPipe = (): ValidationPipe =>
  new ValidationPipe({
    whitelist: true,
    transform: true,
    exceptionFactory: (errores) =>
      new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa los datos enviados.', aplanarErrores(errores)),
  });
