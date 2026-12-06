import {
  applyDecorators,
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { catchError, type Observable, throwError } from 'rxjs';
import { ApiError, type CuerpoError } from '../exceptions/api-error.js';
import { MAX_BYTES_FOTO, MENSAJES_FOTO } from './foto.js';

/**
 * Archivo que entrega multer en memoria (`@UploadedFile()`). Tipo mínimo propio: el proyecto no instala `@types/multer`.
 * `originalname` y `mimetype` los manda el cliente: no son confiables (el tipo real sale de los bytes, ver `foto.ts`).
 */
export interface ArchivoSubido {
  fieldname: string;
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Error estándar de validación de una foto: `400 VALIDACION_FALLIDA` con el motivo en `detalles[campo]`. */
export const errorFoto = (mensaje: string, campo = 'archivo'): ApiError =>
  new ApiError(HttpStatus.BAD_REQUEST, 'VALIDACION_FALLIDA', 'Revisa la foto.', { [campo]: mensaje });

const esCuerpoError = (valor: unknown): valor is CuerpoError =>
  typeof valor === 'object' && valor !== null && typeof (valor as CuerpoError).codigo === 'string';

/**
 * Traduce los errores de multer/busboy (llegan como excepciones de Nest en inglés: «File too large», «Unexpected file
 * field»…) al error estándar en español. Los errores propios de la API (`ApiError`, con `codigo`) pasan intactos.
 */
export function traducirErrorDeSubida(error: unknown, campo = 'archivo'): unknown {
  if (!(error instanceof HttpException) || esCuerpoError(error.getResponse())) return error;
  switch (error.getStatus()) {
    case HttpStatus.PAYLOAD_TOO_LARGE:
      return errorFoto(MENSAJES_FOTO.peso, campo);
    case HttpStatus.BAD_REQUEST:
      // Un segundo archivo, o el archivo en otro campo del formulario. El resto (multipart mal formado) = no llegó la foto.
      return errorFoto(
        /unexpected (file )?field|too many (files|parts)/i.test(error.message)
          ? MENSAJES_FOTO.unaSola
          : MENSAJES_FOTO.falta,
        campo,
      );
    case HttpStatus.UNSUPPORTED_MEDIA_TYPE:
      return errorFoto(MENSAJES_FOTO.falta, campo);
    default:
      return error;
  }
}

/** Va POR FUERA del `FileInterceptor`: recibe sus errores y los traduce. */
@Injectable()
class ErroresDeSubidaInterceptor implements NestInterceptor {
  intercept(_contexto: ExecutionContext, siguiente: CallHandler): Observable<unknown> {
    return siguiente.handle().pipe(catchError((e: unknown) => throwError(() => traducirErrorDeSubida(e))));
  }
}

/**
 * Recibe UNA foto en `multipart/form-data`, campo `archivo`, en memoria (multer, sin tocar el disco) y con el límite de 2 MB
 * en el propio parser: un archivo más grande se corta mientras llega. Documenta el cuerpo en Swagger. El handler recibe el
 * archivo con `@UploadedFile()` (puede faltar) y lo valida con `validarFoto` (tipo por bytes).
 *
 * Las guardas (JWT y rol) corren ANTES que los interceptores: una petición sin permiso se rechaza sin leer el archivo.
 */
export function RecibirFoto(descripcion = 'Foto JPG, PNG o WebP de hasta 2 MB.'): MethodDecorator {
  return applyDecorators(
    UseInterceptors(
      ErroresDeSubidaInterceptor,
      FileInterceptor('archivo', {
        limits: { fileSize: MAX_BYTES_FOTO, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
      }),
    ),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      required: true,
      schema: {
        type: 'object',
        required: ['archivo'],
        properties: { archivo: { type: 'string', format: 'binary', description: descripcion } },
      },
    }),
  );
}
