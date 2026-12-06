import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ApiError } from '../exceptions/api-error.js';
import { MENSAJES_FOTO } from './foto.js';
import { errorFoto, traducirErrorDeSubida } from './subida-foto.js';

const cuerpo = (e: unknown) => ({ status: (e as ApiError).getStatus(), cuerpo: (e as ApiError).getResponse() });
const validacion = (mensaje: string) => ({
  status: 400,
  cuerpo: { codigo: 'VALIDACION_FALLIDA', mensaje: 'Revisa la foto.', detalles: { archivo: mensaje } },
});

describe('errores de la subida de fotos (multer → error estándar en español)', () => {
  it('errorFoto arma VALIDACION_FALLIDA con detalles.archivo', () => {
    expect(cuerpo(errorFoto(MENSAJES_FOTO.tipo))).toEqual(validacion('Sube una foto JPG, PNG o WebP'));
  });

  it('archivo más grande que el límite de multer (413 «File too large») → «La foto pesa más de 2 MB» (400)', () => {
    expect(cuerpo(traducirErrorDeSubida(new PayloadTooLargeException('File too large')))).toEqual(
      validacion('La foto pesa más de 2 MB'),
    );
  });

  it('otro campo o más de un archivo → «Sube una sola foto…»; multipart mal formado o de otro tipo → «Falta la foto»', () => {
    for (const m of ['Unexpected file field - foto', 'Unexpected field', 'Too many files', 'Too many parts'])
      expect(cuerpo(traducirErrorDeSubida(new BadRequestException(m))), m).toEqual(validacion(MENSAJES_FOTO.unaSola));
    expect(cuerpo(traducirErrorDeSubida(new BadRequestException('Multipart: Unexpected end of form')))).toEqual(
      validacion('Falta la foto'),
    );
    expect(cuerpo(traducirErrorDeSubida(new UnsupportedMediaTypeException('Unsupported content type')))).toEqual(
      validacion('Falta la foto'),
    );
  });

  it('los errores propios de la API y los que no son de la subida pasan intactos', () => {
    const propio = new ApiError(HttpStatus.NOT_FOUND, 'CATEGORIA_NO_ENCONTRADA', 'La categoría no existe.');
    expect(traducirErrorDeSubida(propio)).toBe(propio);
    const conflicto = new ConflictException();
    expect(traducirErrorDeSubida(conflicto)).toBe(conflicto);
    const cualquiera = new Error('ECONNRESET');
    expect(traducirErrorDeSubida(cualquiera)).toBe(cualquiera);
  });
});
