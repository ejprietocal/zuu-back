import { validarEntorno } from './entorno.js';

const base = {
  DB_USER: 'zuagroo',
  DB_PASSWORD: 'x',
  DB_NAME: 'zuagroo',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
};

describe('validarEntorno', () => {
  it('aplica valores por defecto razonables', () => {
    expect(validarEntorno(base)).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      DB_HOST: 'localhost',
      DB_PORT: 5433,
      JWT_ACCESS_TTL: 900,
      JWT_REFRESH_TTL: 604800,
      CORS_ORIGINS: ['http://localhost:4200'],
    });
  });

  it('convierte números y separa los orígenes de CORS', () => {
    const e = validarEntorno({ ...base, PORT: '4000', CORS_ORIGINS: 'http://a.test, http://b.test' });
    expect(e.PORT).toBe(4000);
    expect(e.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
  });

  it('lista TODOS los problemas de una vez, en español', () => {
    expect(() => validarEntorno({ NODE_ENV: 'raro', PORT: 'abc' })).toThrowError(
      /NODE_ENV[\s\S]*PORT[\s\S]*DB_USER[\s\S]*JWT_ACCESS_SECRET/,
    );
  });

  it('exige secretos de al menos 32 caracteres y distintos entre sí', () => {
    expect(() => validarEntorno({ ...base, JWT_ACCESS_SECRET: 'corto' })).toThrowError(/al menos 32 caracteres/);
    expect(() => validarEntorno({ ...base, JWT_REFRESH_SECRET: base.JWT_ACCESS_SECRET })).toThrowError(
      /deben ser distintos/,
    );
  });

  it('en producción rechaza los secretos de ejemplo', () => {
    const ejemplo = 'cambia-este-secreto-de-acceso-en-cualquier-entorno-real';
    expect(() => validarEntorno({ ...base, NODE_ENV: 'production', JWT_ACCESS_SECRET: ejemplo })).toThrowError(
      /valor de ejemplo/,
    );
    expect(() => validarEntorno({ ...base, NODE_ENV: 'production' })).not.toThrow();
  });
});
