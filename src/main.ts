import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configurarApp, configurarSwagger, PREFIJO_API, RUTA_DOCS } from './app.setup.js';
import type { Entorno } from './config/entorno.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Entorno, true>>(ConfigService);

  const proxy = config.get('TRUST_PROXY', { infer: true });
  if (proxy > 0) app.set('trust proxy', proxy);

  configurarApp(app);
  configurarSwagger(app);
  app.enableShutdownHooks();

  const puerto = config.get('PORT', { infer: true });
  await app.listen(puerto);

  const logger = new Logger('Arranque');
  logger.log(`API lista en http://localhost:${puerto}/${PREFIJO_API}/v1`);
  logger.log(`Swagger en http://localhost:${puerto}/${RUTA_DOCS}`);
}

await bootstrap();
