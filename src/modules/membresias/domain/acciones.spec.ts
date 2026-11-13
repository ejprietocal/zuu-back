import { describe, expect, it } from 'vitest';
import {
  mensajeEstadoInvalido,
  normalizarMensaje,
  operacionPermitida,
  validarMensajeSolicitud,
  validarMotivo,
  validarNota,
  type Operacion,
} from './acciones.js';
import type { EstadoAlmacenado } from './vocabularios.js';

describe('solicitud del usuario', () => {
  it('el mensaje es opcional y tiene tope de 300 caracteres', () => {
    expect(validarMensajeSolicitud(normalizarMensaje(undefined))).toEqual({});
    expect(validarMensajeSolicitud(normalizarMensaje('  Quiero el nivel Premium  '))).toEqual({});
    expect(normalizarMensaje('  hola  ')).toBe('hola');
    expect(validarMensajeSolicitud('x'.repeat(301))['mensaje']).toBeDefined();
    expect(validarMensajeSolicitud('x'.repeat(300))).toEqual({});
  });
});

describe('motivo y nota', () => {
  it('el motivo es obligatorio, de 5 a 300 caracteres', () => {
    expect(validarMotivo('')['motivo']).toBeDefined();
    expect(validarMotivo('corto')).toEqual({});
    expect(validarMotivo('abcd')['motivo']).toBeDefined();
    expect(validarMotivo('x'.repeat(300))).toEqual({});
    expect(validarMotivo('x'.repeat(301))['motivo']).toBeDefined();
  });

  it('la nota interna tiene tope de 500', () => {
    expect(validarNota('')).toEqual({});
    expect(validarNota('x'.repeat(501))['nota']).toBeDefined();
  });
});

describe('qué se puede hacer según el estado almacenado', () => {
  const casos: [Operacion, EstadoAlmacenado[]][] = [
    ['aprobar', ['solicitada']],
    ['rechazar', ['solicitada']],
    ['cancelar', ['activa']],
    ['pago', ['activa']],
  ];
  const todos: EstadoAlmacenado[] = ['solicitada', 'activa', 'rechazada', 'cancelada'];

  it.each(casos)('«%s» solo aplica en %j', (operacion, permitidos) => {
    for (const estado of todos) expect(operacionPermitida(estado, operacion)).toBe(permitidos.includes(estado));
  });

  it('el mensaje de error explica qué se intentó y cómo está la membresía', () => {
    expect(mensajeEstadoInvalido('aprobar', 'activa')).toContain('aprobar una solicitud pendiente');
    expect(mensajeEstadoInvalido('aprobar', 'activa')).toContain('ya está activa');
    expect(mensajeEstadoInvalido('rechazar', 'cancelada')).toContain('fue cancelada');
    expect(mensajeEstadoInvalido('cancelar', 'solicitada')).toContain('«rechazar»');
    expect(mensajeEstadoInvalido('pago', 'rechazada')).toContain('membresía aprobada');
  });
});
