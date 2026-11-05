import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configurarApp, configurarSwagger } from '../../src/app.setup.js';
import { DatabaseService } from '../../src/database/database.service.js';

export const API = '/api/v1';
export const CLAVE_DEMO = 'demo1234';

/**
 * Levanta la app completa (guardas, pipes, filtro de errores, Swagger) conectada a la base desechable `baseEsperada`.
 *
 * `AppModule` se importa AQUÍ, de forma dinámica, y no arriba del archivo: `ConfigModule.forRoot` lee el entorno en el
 * momento de importar el módulo, y los imports estáticos se ejecutan antes de que `crearBaseDesechable` apunte
 * `DB_NAME` a la base nueva. Además, antes de devolver la app se comprueba a qué base está conectada; si no es la
 * desechable se aborta, para que una prueba que MUTA datos nunca pueda tocar la base de desarrollo.
 */
export async function levantarApp(baseEsperada: string): Promise<INestApplication> {
  const { AppModule } = await import('../../src/app.module.js');
  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = modulo.createNestApplication();
  configurarApp(app);
  configurarSwagger(app);
  await app.init();
  // Escuchando desde el principio: varias peticiones simultáneas de supertest comparten el mismo servidor.
  await app.listen(0);

  const conectadaA = await app.get(DatabaseService).fila<{ nombre: string }>('SELECT current_database() AS nombre');
  if (conectadaA?.nombre !== baseEsperada) {
    await app.close();
    throw new Error(
      `La app de la prueba está conectada a «${conectadaA?.nombre}» y no a la base desechable «${baseEsperada}». Se aborta para no modificar datos de desarrollo.`,
    );
  }
  return app;
}

/** Inicia sesión con un usuario de demostración y devuelve su token de acceso. */
export async function iniciarSesion(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post(`${API}/auth/login`)
    .send({ email, password: CLAVE_DEMO })
    .expect(200);
  return res.body.accessToken as string;
}
