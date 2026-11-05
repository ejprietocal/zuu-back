import type { ValidationError } from 'class-validator';
import { aplanarErrores } from './validacion.pipe.js';

const error = (property: string, constraints?: Record<string, string>, children?: ValidationError[]): ValidationError =>
  ({ property, constraints, children }) as ValidationError;

describe('aplanarErrores', () => {
  it('traduce los mensajes por defecto de class-validator', () => {
    expect(aplanarErrores([error('email', { isEmail: 'email must be an email' })])).toEqual({
      email: 'Correo no válido',
    });
    expect(aplanarErrores([error('cantidad', { isInt: 'cantidad must be an integer number' })])).toEqual({
      cantidad: 'Debe ser un número entero',
    });
  });

  it('respeta los mensajes en español definidos en el DTO', () => {
    expect(aplanarErrores([error('password', { minLength: 'Mínimo 8 caracteres' })])).toEqual({
      password: 'Mínimo 8 caracteres',
    });
  });

  it('aplana errores anidados con la ruta del campo', () => {
    const arbol = [
      error('items', undefined, [
        error('0', undefined, [error('cantidad', { min: 'cantidad must not be less than 1' })]),
      ]),
    ];
    expect(aplanarErrores(arbol)).toEqual({ 'items.0.cantidad': 'Valor demasiado bajo' });
  });

  it('con varias restricciones fallando muestra la más básica primero', () => {
    const error_ = error('password', {
      maxLength: 'password must be shorter than or equal to 128 characters',
      isNotEmpty: 'password should not be empty',
      isString: 'password must be a string',
    });
    expect(aplanarErrores([error_])).toEqual({ password: 'Obligatorio' });
  });

  it('usa un mensaje genérico para restricciones desconocidas', () => {
    expect(aplanarErrores([error('x', { raro: 'x is weird' })])).toEqual({ x: 'Valor no válido' });
  });
});
