import { parsearDatabaseUrl, validarEntorno } from './entorno.js';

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

  describe('DATABASE_URL (Easypanel)', () => {
    const sinBd = { JWT_ACCESS_SECRET: base.JWT_ACCESS_SECRET, JWT_REFRESH_SECRET: base.JWT_REFRESH_SECRET };

    it('aporta host, puerto, usuario, clave y base cuando faltan las variables DB_*', () => {
      const e = validarEntorno({ ...sinBd, DATABASE_URL: 'postgres://zuu:p%40ss@proyecto_db:5432/zuagroo' });
      expect(e).toMatchObject({
        DB_HOST: 'proyecto_db',
        DB_PORT: 5432,
        DB_USER: 'zuu',
        DB_PASSWORD: 'p@ss',
        DB_NAME: 'zuagroo',
      });
    });

    it('las variables DB_* tienen prioridad sobre la URL', () => {
      const e = validarEntorno({
        ...sinBd,
        DATABASE_URL: 'postgres://a:b@h1:5432/d1',
        DB_HOST: 'otro',
        DB_NAME: 'otra',
      });
      expect(e).toMatchObject({ DB_HOST: 'otro', DB_NAME: 'otra', DB_USER: 'a', DB_PASSWORD: 'b' });
    });

    it('usa el puerto 5432 si la URL no lo indica y rechaza URLs mal formadas', () => {
      expect(parsearDatabaseUrl('postgresql://u:p@host/base')?.port).toBe(5432);
      expect(parsearDatabaseUrl('mysql://u:p@host/base')).toBeUndefined();
      expect(parsearDatabaseUrl('no es una url')).toBeUndefined();
      expect(() => validarEntorno({ ...sinBd, DATABASE_URL: 'mysql://u:p@host/base' })).toThrowError(
        /DATABASE_URL no es válida/,
      );
    });
  });

  it('THROTTLE_CONTACTOS_LIMIT vale 30 por defecto y acepta un entero ≥ 1', () => {
    expect(validarEntorno(base).THROTTLE_CONTACTOS_LIMIT).toBe(30);
    expect(validarEntorno({ ...base, THROTTLE_CONTACTOS_LIMIT: '' }).THROTTLE_CONTACTOS_LIMIT).toBe(30);
    expect(validarEntorno({ ...base, THROTTLE_CONTACTOS_LIMIT: '10000' }).THROTTLE_CONTACTOS_LIMIT).toBe(10000);
    expect(validarEntorno({ ...base, THROTTLE_CONTACTOS_LIMIT: '1' }).THROTTLE_CONTACTOS_LIMIT).toBe(1);
  });

  it('THROTTLE_SOLICITUDES_LIMIT vale 5 y THROTTLE_EVENTOS_LIMIT vale 60 por defecto, y aceptan un entero ≥ 1', () => {
    expect(validarEntorno(base).THROTTLE_SOLICITUDES_LIMIT).toBe(5);
    expect(validarEntorno(base).THROTTLE_EVENTOS_LIMIT).toBe(60);
    expect(validarEntorno({ ...base, THROTTLE_SOLICITUDES_LIMIT: '', THROTTLE_EVENTOS_LIMIT: '' }).THROTTLE_SOLICITUDES_LIMIT).toBe(5);
    expect(validarEntorno({ ...base, THROTTLE_SOLICITUDES_LIMIT: '10000' }).THROTTLE_SOLICITUDES_LIMIT).toBe(10000);
    expect(validarEntorno({ ...base, THROTTLE_EVENTOS_LIMIT: '1' }).THROTTLE_EVENTOS_LIMIT).toBe(1);
  });

  it('rechaza THROTTLE_SOLICITUDES_LIMIT y THROTTLE_EVENTOS_LIMIT inválidos y lo dice en español', () => {
    expect(() => validarEntorno({ ...base, THROTTLE_SOLICITUDES_LIMIT: '0' })).toThrowError(
      /THROTTLE_SOLICITUDES_LIMIT debe ser un entero mayor o igual a 1/,
    );
    expect(() => validarEntorno({ ...base, THROTTLE_EVENTOS_LIMIT: 'abc' })).toThrowError(
      /THROTTLE_EVENTOS_LIMIT debe ser un entero mayor o igual a 1/,
    );
  });

  it('rechaza THROTTLE_CONTACTOS_LIMIT=0 o no numérica y lo dice en español', () => {
    expect(() => validarEntorno({ ...base, THROTTLE_CONTACTOS_LIMIT: '0' })).toThrowError(
      /THROTTLE_CONTACTOS_LIMIT debe ser un entero mayor o igual a 1/,
    );
    expect(() => validarEntorno({ ...base, THROTTLE_CONTACTOS_LIMIT: 'abc' })).toThrowError(
      /THROTTLE_CONTACTOS_LIMIT debe ser un entero mayor o igual a 1/,
    );
  });

  it('confía en un salto de proxy por defecto solo en producción', () => {
    expect(validarEntorno(base).TRUST_PROXY).toBe(0);
    expect(validarEntorno({ ...base, NODE_ENV: 'production' }).TRUST_PROXY).toBe(1);
    expect(validarEntorno({ ...base, TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
  });
});
