import { VersioningType, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { crearValidationPipe } from './common/pipes/validacion.pipe.js';
import type { Entorno } from './config/entorno.js';

export const PREFIJO_API = 'api';
/** Versión por defecto de las rutas (versionado por URI: `/api/v1/...`). */
export const VERSION_API = '1';
/** Raíz de las rutas de la API desde el origen del dominio (`/api/v1`), para armar enlaces que devuelve la propia API. */
export const RAIZ_API = `/${PREFIJO_API}/v${VERSION_API}`;
export const RUTA_DOCS = 'api/docs';

/**
 * Configuración HTTP compartida por `main.ts` y las pruebas e2e: prefijo `/api`, versión `/v1`, validación global,
 * cabeceras de seguridad y CORS. (Filtro de errores, interceptor y guardas se registran como providers en AppModule.)
 */
export function configurarApp(app: INestApplication): void {
  const config = app.get<ConfigService<Entorno, true>>(ConfigService);

  app.setGlobalPrefix(PREFIJO_API);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: VERSION_API });
  app.useGlobalPipes(crearValidationPipe());

  // Helmet con valores seguros por defecto; Swagger UI necesita scripts/estilos en línea, así que solo /api/docs los permite.
  const helmetApi = helmet();
  const helmetDocs = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: [`'self'`],
        styleSrc: [`'self'`, `'unsafe-inline'`],
        scriptSrc: [`'self'`, `'unsafe-inline'`],
        imgSrc: [`'self'`, 'data:'],
      },
    },
  });
  app.use((req: Request, res: Response, next: NextFunction) =>
    req.path.startsWith(`/${RUTA_DOCS}`) ? helmetDocs(req, res, next) : helmetApi(req, res, next),
  );

  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });
}

/** Swagger en `/api/docs` (JSON en `/api/docs-json`). */
export function configurarSwagger(app: INestApplication): void {
  const documento = new DocumentBuilder()
    .setTitle('Zu Agro API')
    .setDescription(
      [
        'API REST de **Zu Agro**, marketplace agropecuario colombiano (Etapa 1 · MVP).',
        '',
        '- Base: `/api/v1`. Respuestas paginadas: `{ data, meta: { page, perPage, total, totalPages } }`.',
        '- Errores: `{ codigo, mensaje, detalles? }` con mensaje en español y código estable.',
        '- Autenticación: `Authorization: Bearer <accessToken>` (obtenlo en `POST /auth/login` y pégalo en **Authorize**).',
        '- Los endpoints marcados **[pendiente]** ya tienen ruta, DTO y permisos, pero responden `501` hasta implementarse.',
        '',
        'Usuarios de prueba (contraseña `demo1234`): `admin@demo.zuagroo.test`, `ricardo@san-isidro.demo.zuagroo.test` (vendedor), `carlos@demo.zuagroo.test` (comprador).',
      ].join('\n'),
    )
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .addTag('Auth', 'Registro, inicio de sesión, renovación de sesión y perfil.')
    .addTag('Catálogo', 'Categorías (con su foto de portada), departamentos y municipios.')
    .addTag('Portada', 'Carrusel de la portada del marketplace: diapositivas activas y su foto de fondo.')
    .addTag('Productos', 'Búsqueda, detalle, comparador de proveedores y productos relacionados.')
    .addTag('Aliados (tiendas)', 'Tiendas de los vendedores.')
    .addTag('Pedidos', 'Pedidos, línea de tiempo y cambios de estado.')
    .addTag('Cotizaciones', 'Solicitud de cotizaciones (crea también el pedido) y consulta.')
    .addTag('Favoritos y listas', 'Productos favoritos y listas de compra recurrentes del comprador.')
    .addTag('Mi tienda (vendedor)', 'Panel del aliado: resumen, productos, inventario y perfil de su tienda.')
    .addTag(
      'Profesionales',
      'Directorio público de profesionales del agro, ficha propia del profesional y registro de contactos.',
    )
    .addTag('Admin', 'Panel general, usuarios, fichas de profesionales, tiendas, bitácora y reportes.')
    .addTag('Salud', 'Estado del servicio.')
    .build();

  SwaggerModule.setup(RUTA_DOCS, app, SwaggerModule.createDocument(app, documento), {
    jsonDocumentUrl: `${RUTA_DOCS}-json`,
    swaggerOptions: { persistAuthorization: true, docExpansion: 'none' },
  });
}
