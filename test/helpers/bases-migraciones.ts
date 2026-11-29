import type { Pool } from 'pg';
import { cargarEntornoDeArchivo } from '../../src/config/entorno.js';
import { crearPool } from '../../src/database/pool.js';

export interface BaseMigraciones {
  nombre: string;
  pool: Pool;
  destruir(): Promise<void>;
}

/** Las migraciones que había cuando se desplegó la demostración en Easypanel (todas aplicadas allá). */
const VERSIONES_DESPLEGADAS: ReadonlySet<string> = new Set(
  ['0001', '0002', '0003', '0004', '0005', '0006'].concat(['0100', '0101', '0102', '0103', '0104', '0105', '0106']),
);

/**
 * `true` para toda migración posterior a ese despliegue (0007, 0009, 0107…). Las pruebas de las migraciones de entonces la
 * suman a su `excluir`: comparan listas exactas de versiones y no deben depender de lo que se agregue después (cada
 * migración nueva trae su propia prueba de escenarios).
 */
export const esMigracionPosteriorAlDespliegue = (archivo: string): boolean =>
  !VERSIONES_DESPLEGADAS.has(archivo.slice(0, 4));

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
