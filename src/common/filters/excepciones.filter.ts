import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { CuerpoError } from '../exceptions/api-error.js';

interface Traduccion {
  status: number;
  cuerpo: CuerpoError;
}

const MENSAJE_JSON: CuerpoError = {
  codigo: 'JSON_INVALIDO',
  mensaje: 'El cuerpo de la solicitud no es un JSON válido.',
};
const MENSAJE_INTERNO = 'Ocurrió un problema en el servidor. Intenta de nuevo en un momento.';

/** Códigos y mensajes para las excepciones de Nest que no traen cuerpo propio, según el estado HTTP. */
const POR_ESTADO: Record<number, CuerpoError> = {
  [HttpStatus.BAD_REQUEST]: { codigo: 'SOLICITUD_INVALIDA', mensaje: 'La solicitud no es válida.' },
  [HttpStatus.UNAUTHORIZED]: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
  [HttpStatus.FORBIDDEN]: { codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' },
  [HttpStatus.NOT_FOUND]: { codigo: 'RECURSO_NO_ENCONTRADO', mensaje: 'No encontramos lo que buscas.' },
  [HttpStatus.METHOD_NOT_ALLOWED]: {
    codigo: 'METODO_NO_PERMITIDO',
    mensaje: 'Este método no está permitido en esta ruta.',
  },
  [HttpStatus.CONFLICT]: { codigo: 'CONFLICTO', mensaje: 'La operación entra en conflicto con el estado actual.' },
  [HttpStatus.PAYLOAD_TOO_LARGE]: { codigo: 'CUERPO_DEMASIADO_GRANDE', mensaje: 'La solicitud es demasiado grande.' },
  [HttpStatus.TOO_MANY_REQUESTS]: {
    codigo: 'DEMASIADAS_SOLICITUDES',
    mensaje: 'Demasiados intentos. Espera un momento e intenta de nuevo.',
  },
  [HttpStatus.NOT_IMPLEMENTED]: { codigo: 'NO_IMPLEMENTADO', mensaje: 'Pendiente de implementar en la Etapa 1.' },
  [HttpStatus.SERVICE_UNAVAILABLE]: {
    codigo: 'SERVICIO_NO_DISPONIBLE',
    mensaje: 'El servicio no está disponible por ahora.',
  },
};

/** Errores de PostgreSQL (SQLSTATE) que pueden llegar al usuario por una petición mal formada o un choque de datos. */
const POR_SQLSTATE: Record<string, Traduccion> = {
  '22P02': {
    status: 400,
    cuerpo: { codigo: 'PARAMETRO_INVALIDO', mensaje: 'Uno de los parámetros tiene un formato no válido.' },
  },
  // Un byte NUL (U+0000) en un texto: PostgreSQL no lo admite. Es dato del cliente mal formado, no un fallo del servidor.
  '22021': {
    status: 400,
    cuerpo: { codigo: 'PARAMETRO_INVALIDO', mensaje: 'Uno de los textos contiene caracteres no permitidos.' },
  },
  '23505': { status: 409, cuerpo: { codigo: 'REGISTRO_DUPLICADO', mensaje: 'Ya existe un registro con esos datos.' } },
  '23503': {
    status: 409,
    cuerpo: {
      codigo: 'REFERENCIA_INVALIDA',
      mensaje: 'La operación hace referencia a un registro que no existe o está en uso.',
    },
  },
  '23514': {
    status: 400,
    cuerpo: { codigo: 'DATOS_INVALIDOS', mensaje: 'Los datos no cumplen las reglas del sistema.' },
  },
  '23000': {
    status: 409,
    cuerpo: { codigo: 'RESTRICCION_VIOLADA', mensaje: 'La operación no está permitida por las reglas del sistema.' },
  },
};

const esCuerpoError = (valor: unknown): valor is CuerpoError =>
  typeof valor === 'object' &&
  valor !== null &&
  typeof (valor as CuerpoError).codigo === 'string' &&
  typeof (valor as CuerpoError).mensaje === 'string';

/**
 * Filtro global: TODA respuesta de error sale como `{ codigo, mensaje, detalles? }` en español.
 * Los errores no previstos (500) se registran con su traza pero al cliente solo le llega un mensaje genérico.
 */
@Catch()
export class FiltroExcepciones implements ExceptionFilter {
  private readonly logger = new Logger('Excepciones');

  catch(excepcion: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    const { status, cuerpo } = this.traducir(excepcion);

    // 501 es esperado (endpoints del esqueleto): no es un fallo y no merece traza en el log.
    if (status >= 500 && status !== HttpStatus.NOT_IMPLEMENTED) {
      const traza = excepcion instanceof Error ? excepcion.stack : String(excepcion);
      this.logger.error(`${req.method} ${req.originalUrl} → ${status}`, traza);
    }
    res.status(status).json(cuerpo);
  }

  private traducir(excepcion: unknown): Traduccion {
    if (excepcion instanceof HttpException) {
      const status = excepcion.getStatus();
      const respuesta = excepcion.getResponse();
      if (esCuerpoError(respuesta)) return { status, cuerpo: respuesta };
      // Nest convierte el SyntaxError del parser de JSON en un BadRequestException con el texto del error.
      if (status === HttpStatus.BAD_REQUEST && /json/i.test(excepcion.message)) return { status, cuerpo: MENSAJE_JSON };
      const base = POR_ESTADO[status] ?? { codigo: `HTTP_${status}`, mensaje: 'No se pudo completar la solicitud.' };
      return { status, cuerpo: base };
    }

    const error = excepcion as { code?: unknown; status?: unknown; type?: unknown } | null;

    // Errores de PostgreSQL (el driver `pg` los lanza con `code` = SQLSTATE).
    if (typeof error?.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)) {
      const conocido = POR_SQLSTATE[error.code] ?? (error.code.startsWith('23') ? POR_SQLSTATE['23000'] : undefined);
      if (conocido) return conocido;
    }

    // Errores del parser de cuerpo de Express (JSON mal formado, cuerpo muy grande).
    if (error?.type === 'entity.parse.failed') {
      return {
        status: 400,
        cuerpo: { codigo: 'JSON_INVALIDO', mensaje: 'El cuerpo de la solicitud no es un JSON válido.' },
      };
    }
    if (error?.type === 'entity.too.large') return { status: 413, cuerpo: POR_ESTADO[413] };

    return { status: 500, cuerpo: { codigo: 'ERROR_INTERNO', mensaje: MENSAJE_INTERNO } };
  }
}
