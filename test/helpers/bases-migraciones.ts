import type { Pool } from 'pg';
import { cargarEntornoDeArchivo } from '../../src/config/entorno.js';
import { crearPool } from '../../src/database/pool.js';

export interface BaseMigraciones {
  nombre: string;
  pool: Pool;
  destruir(): Promise<void>;
}

/**
 * Base VACÍA (sin migrar ni sembrar) con nombre propio `<DB_NAME>_mig_<etiqueta>_<pid>`, para probar migraciones.
 * A diferencia de `crearBaseDesechable`, no migra y no cambia `process.env.DB_NAME`. Devuelve `undefined` si no se puede
 * crear (PostgreSQL apagado o usuario sin permiso CREATEDB): la prueba se omite.
 */
export async function crearBaseVacia(etiqueta: string): Promise<BaseMigraciones | undefined> {
  const entorno = cargarEntornoDeArchivo();
  const nombre = `${entorno.DB_NAME}_mig_${etiqueta}_${process.pid}`.slice(0, 60);
  const servidor = crearPool({ ...entorno, DB_NAME: 'postgres' });
  servidor.on('error', () => undefined);
  try {
    await servidor.query(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`);
    await servidor.query(`CREATE DATABASE "${nombre}"`);
  } catch {
    await servidor.end().catch(() => undefined);
    return undefined;
  }
  const pool = crearPool({ ...entorno, DB_NAME: nombre });
  pool.on('error', () => undefined);
  return {
    nombre,
    pool,
    async destruir() {
      await pool.end().catch(() => undefined);
      await servidor.query(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`).catch(() => undefined);
      await servidor.end().catch(() => undefined);
    },
  };
}
