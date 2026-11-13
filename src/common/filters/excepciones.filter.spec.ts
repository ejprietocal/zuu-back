import { BadRequestException, type ArgumentsHost, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Errores, PendienteEtapa1Exception } from '../exceptions/api-error.js';
import { FiltroExcepciones } from './excepciones.filter.js';

function ejecutar(excepcion: unknown) {
  const salida: { status?: number; cuerpo?: unknown } = {};
  const res = {
    status(codigo: number) {
      salida.status = codigo;
      return { json: (cuerpo: unknown) => (salida.cuerpo = cuerpo) };
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ method: 'GET', originalUrl: '/api/v1/x' }) }),
  } as unknown as ArgumentsHost;
  new FiltroExcepciones().catch(excepcion, host);
  return salida;
}

describe('FiltroExcepciones', () => {
  let errorDelLog: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorDelLog = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serializa los errores de negocio tal cual: { codigo, mensaje, detalles? }', () => {
    expect(ejecutar(Errores.transicionInvalida('Creado', 'Entregado'))).toEqual({
      status: 409,
      cuerpo: { codigo: 'TRANSICION_INVALIDA', mensaje: 'No puedes pasar este pedido de «Creado» a «Entregado».' },
    });
    expect(ejecutar(Errores.notaRequerida()).cuerpo).toMatchObject({
      codigo: 'NOTA_REQUERIDA',
      detalles: { nota: 'Obligatorio' },
    });
  });

  it('el esqueleto responde 501 NO_IMPLEMENTADO en español y no se registra como fallo', () => {
    expect(ejecutar(new PendienteEtapa1Exception())).toEqual({
      status: 501,
      cuerpo: { codigo: 'NO_IMPLEMENTADO', mensaje: 'Pendiente de implementar en la Etapa 1.' },
    });
    expect(errorDelLog).not.toHaveBeenCalled();
  });

  it('traduce las excepciones genéricas de Nest a códigos en español', () => {
    expect(ejecutar(new ForbiddenException()).cuerpo).toMatchObject({ codigo: 'SIN_PERMISO' });
    expect(ejecutar(new NotFoundException()).cuerpo).toMatchObject({ codigo: 'RECURSO_NO_ENCONTRADO' });
    expect(ejecutar(new BadRequestException('uuid is expected')).cuerpo).toMatchObject({
      codigo: 'SOLICITUD_INVALIDA',
      mensaje: 'La solicitud no es válida.',
    });
    expect(ejecutar(new ThrottlerException())).toMatchObject({
      status: 429,
      cuerpo: { codigo: 'DEMASIADAS_SOLICITUDES' },
    });
  });

  it('traduce errores de PostgreSQL sin filtrar detalles internos', () => {
    expect(
      ejecutar(Object.assign(new Error('duplicate key value violates unique constraint "x"'), { code: '23505' })),
    ).toMatchObject({
      status: 409,
      cuerpo: { codigo: 'REGISTRO_DUPLICADO' },
    });
    expect(ejecutar(Object.assign(new Error('invalid input syntax for type uuid'), { code: '22P02' }))).toMatchObject({
      status: 400,
    });
    // Un byte NUL en un texto es dato mal formado del cliente (400), no un fallo del servidor.
    expect(
      ejecutar(Object.assign(new Error('invalid byte sequence for encoding "UTF8": 0x00'), { code: '22021' })),
    ).toMatchObject({ status: 400, cuerpo: { codigo: 'PARAMETRO_INVALIDO' } });
    // El trigger de pedido_eventos usa integrity_constraint_violation (23000).
    expect(ejecutar(Object.assign(new Error('pedido_eventos es de solo inserción'), { code: '23000' }))).toMatchObject({
      status: 409,
      cuerpo: { codigo: 'RESTRICCION_VIOLADA' },
    });
  });

  it('un error inesperado es 500 con mensaje genérico (sin la traza)', () => {
    const { status, cuerpo } = ejecutar(new Error('secreto interno: password=abc'));
    expect(status).toBe(500);
    expect(cuerpo).toEqual({
      codigo: 'ERROR_INTERNO',
      mensaje: 'Ocurrió un problema en el servidor. Intenta de nuevo en un momento.',
    });
    expect(errorDelLog).toHaveBeenCalledOnce();
  });

  it('el SyntaxError de JSON que Nest convierte en BadRequestException también es JSON_INVALIDO', () => {
    expect(ejecutar(new BadRequestException('Unexpected end of JSON input'))).toMatchObject({
      status: 400,
      cuerpo: { codigo: 'JSON_INVALIDO' },
    });
  });

  it('errores del parser de JSON de Express devuelven 400', () => {
    expect(ejecutar(Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed' }))).toMatchObject(
      {
        status: 400,
        cuerpo: { codigo: 'JSON_INVALIDO' },
      },
    );
  });
});
