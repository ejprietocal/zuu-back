import { HttpException, HttpStatus, NotImplementedException } from '@nestjs/common';

/** Cuerpo estándar de error de la API (mismo contrato `ErrorApi` del front): código estable + mensaje en español. */
export interface CuerpoError {
  codigo: string;
  mensaje: string;
  detalles?: Record<string, string>;
}

/** Excepción de negocio con código estable. El filtro global la serializa tal cual. */
export class ApiError extends HttpException {
  constructor(status: HttpStatus, codigo: string, mensaje: string, detalles?: Record<string, string>) {
    const cuerpo: CuerpoError = { codigo, mensaje, ...(detalles ? { detalles } : {}) };
    super(cuerpo, status);
  }
}

/** Endpoint del contrato REST que existe como esqueleto (controlador + DTO + Swagger) pero aún sin lógica. */
export class PendienteEtapa1Exception extends NotImplementedException {
  constructor() {
    const cuerpo: CuerpoError = { codigo: 'NO_IMPLEMENTADO', mensaje: 'Pendiente de implementar en la Etapa 1.' };
    super(cuerpo);
  }
}

/**
 * Catálogo de errores del dominio. Los códigos son los mismos que usa el mock del front (`zuu-front/src/app/mocks`),
 * así las pantallas no cambian al conectar la API real.
 */
export const Errores = {
  noAutenticado: () => new ApiError(HttpStatus.UNAUTHORIZED, 'NO_AUTENTICADO', 'Debes iniciar sesión.'),
  sesionExpirada: () => new ApiError(HttpStatus.UNAUTHORIZED, 'SESION_EXPIRADA', 'Tu sesión expiró. Ingresa de nuevo.'),
  sinPermiso: () => new ApiError(HttpStatus.FORBIDDEN, 'SIN_PERMISO', 'No tienes permiso para realizar esta acción.'),
  credencialesInvalidas: () =>
    new ApiError(HttpStatus.UNAUTHORIZED, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos.'),
  usuarioInactivo: () =>
    new ApiError(
      HttpStatus.FORBIDDEN,
      'USUARIO_INACTIVO',
      'Tu usuario está desactivado. Escribe a soporte de Zu-Agroo.',
    ),
  emailEnUso: () =>
    new ApiError(HttpStatus.CONFLICT, 'EMAIL_EN_USO', 'Ya existe una cuenta con ese correo.', {
      email: 'Ya está registrado',
    }),
  claveDebil: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'CLAVE_DEBIL', 'La contraseña debe tener al menos 8 caracteres.', {
      password: 'Mínimo 8 caracteres',
    }),
  municipioNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'MUNICIPIO_NO_ENCONTRADO', 'No encontramos ese municipio.'),
  productoNoEncontrado: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'PRODUCTO_NO_ENCONTRADO', 'Este producto ya no está disponible.'),
  aliadoNoEncontrado: () => new ApiError(HttpStatus.NOT_FOUND, 'ALIADO_NO_ENCONTRADO', 'No encontramos esa tienda.'),
  pedidoNoEncontrado: () => new ApiError(HttpStatus.NOT_FOUND, 'PEDIDO_NO_ENCONTRADO', 'No encontramos ese pedido.'),
  transicionInvalida: (de: string, a: string) =>
    new ApiError(HttpStatus.CONFLICT, 'TRANSICION_INVALIDA', `No puedes pasar este pedido de «${de}» a «${a}».`),
  notaRequerida: () =>
    new ApiError(HttpStatus.BAD_REQUEST, 'NOTA_REQUERIDA', 'Escribe el motivo para continuar.', {
      nota: 'Obligatorio',
    }),
  // Reservados para POST /pedidos y /cotizaciones (Etapa 1, pendiente):
  sinStock: (detalle: string) => new ApiError(HttpStatus.CONFLICT, 'SIN_STOCK', detalle),
  sinCobertura: (aliado: string) =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'SIN_COBERTURA', `${aliado} no entrega en ese municipio.`),
} as const;
