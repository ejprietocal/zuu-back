import { vi } from 'vitest';
import type { Pool } from 'pg';
import { cargarEntornoDeArchivo } from '../../src/config/entorno.js';
import {
  ejecutarMigraciones,
  esMigracionDeDatosDemo,
  esMigracionDeDatosDeReferencia,
} from '../../src/database/migrador.js';
import { crearPool } from '../../src/database/pool.js';
import { sembrar } from '../../src/database/seeds/seed-runner.js';

/**
 * Base de datos desechable para pruebas e2e que MODIFICAN datos (crear productos, aprobar tiendas, pagar liquidaciones…).
 *
 * Crea `<DB_NAME>_e2e_<etiqueta>_<pid>` en el mismo servidor PostgreSQL, le aplica las migraciones y los datos de
 * demostración, y apunta `process.env.DB_NAME` a ella: la app que se levante después (`AppModule`) habla con esa base y
 * no con la de desarrollo. Cada archivo de prueba corre en su propio proceso, así que ni se pisan entre sí ni ensucian
 * los datos sembrados que usan las demás pruebas e2e (que solo leen). `destruir()` la elimina.
 *
 * Si no se puede crear (PostgreSQL apagado o usuario sin permiso `CREATEDB`) devuelve `undefined` y la prueba se omite.
 */
export interface BaseDesechable {
  nombre: string;
  /** Conexión directa a la base desechable (para preparar o comprobar datos fuera de la API). */
  pool: Pool;
  destruir(): Promise<void>;
}

export async function crearBaseDesechable(etiqueta: string): Promise<BaseDesechable | undefined> {
  const entorno = cargarEntornoDeArchivo();
  const nombre = `${entorno.DB_NAME}_e2e_${etiqueta}_${process.pid}`.slice(0, 60);
  const servidor = crearPool({ ...entorno, DB_NAME: 'postgres' });
  // Al borrar la base con FORCE el servidor corta las conexiones que queden: no debe ser un error no capturado.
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
  try {
    // El runner de migraciones escribe en consola; en las pruebas no aporta.
    const silencio = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      // Las pruebas cuentan con el juego de datos pequeño (seeds/data), no con la migración de datos de demostración ni con
      // la geografía completa de la 0009_datos_referencia (cuentan 3 departamentos y 8 municipios).
      await ejecutarMigraciones(pool, 'up', {
        excluir: (a) => esMigracionDeDatosDemo(a) || esMigracionDeDatosDeReferencia(a),
      });
    } finally {
      silencio.mockRestore();
    }
    await sembrar(pool, 4);
    // La migración 0005 deja `exigir_membresia = true`: sin membresías sembradas, ninguna tienda, ficha ni establecimiento con dueño
    // saldría al público y las pruebas de siempre no tendrían qué leer. Las pruebas de membresías (`membresias-efectos`)
    // lo encienden en su propio escenario.
    await pool.query('UPDATE membresia_config SET exigir_membresia = false WHERE id = 1');
  } catch (e) {
    await pool.end().catch(() => undefined);
    await servidor.query(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`).catch(() => undefined);
    await servidor.end().catch(() => undefined);
    throw e;
  }

  process.env.DB_NAME = nombre;
  return {
    nombre,
    pool,
    async destruir() {
      await pool.end().catch(() => undefined);
      // `pool.end()` de la app y de aquí resuelven antes de que el servidor termine de cerrar los sockets: se espera a que
      // las conexiones se vayan solas (y solo si quedan colgadas, FORCE las corta) para no provocar errores en el log.
      for (let intento = 0; intento < 40; intento++) {
        const { rows } = await servidor
          .query<{ n: number }>('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1', [nombre])
          .catch(() => ({ rows: [{ n: 0 }] }));
        if (rows[0].n === 0) break;
        await new Promise((resolver) => setTimeout(resolver, 50));
      }
      await servidor.query(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`).catch(() => undefined);
      await servidor.end().catch(() => undefined);
    },
  };
}
