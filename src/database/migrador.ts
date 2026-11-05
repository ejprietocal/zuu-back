/**
 * Runner de migraciones SQL.
 *
 * Cada migración son dos archivos en `src/database/migrations`: `NNNN_nombre.up.sql` y `NNNN_nombre.down.sql`.
 * Cada una corre en su propia transacción y queda registrada en `schema_migrations` con su huella (checksum):
 * si alguien edita una migración ya aplicada, el runner lo avisa en lugar de ignorarlo en silencio.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool, PoolClient } from 'pg';

const DIRECTORIO = join(import.meta.dirname, 'migrations');
/** Número arbitrario y estable: evita que dos procesos migren a la vez. */
const CLAVE_BLOQUEO = 7_340_001;

interface Migracion {
  version: string;
  nombre: string;
  up: string;
  down: string;
  huella: string;
}

const huellaDe = (sql: string): string => createHash('sha256').update(sql).digest('hex').slice(0, 16);

export async function leerMigraciones(directorio = DIRECTORIO): Promise<Migracion[]> {
  const archivos = (await readdir(directorio)).filter((f) => f.endsWith('.up.sql')).sort();
  const migraciones: Migracion[] = [];
  for (const archivo of archivos) {
    const base = archivo.replace('.up.sql', '');
    const [version, ...resto] = base.split('_');
    const up = await readFile(join(directorio, archivo), 'utf8');
    const down = await readFile(join(directorio, `${base}.down.sql`), 'utf8').catch(() => {
      throw new Error(`Falta el archivo de reversión ${base}.down.sql`);
    });
    migraciones.push({ version, nombre: resto.join('_'), up, down, huella: huellaDe(up) });
  }
  return migraciones;
}

async function asegurarTabla(cliente: PoolClient): Promise<void> {
  await cliente.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version     text PRIMARY KEY,
      nombre      text NOT NULL,
      huella      text NOT NULL,
      aplicada_en timestamptz NOT NULL DEFAULT now()
    )`);
}

async function aplicadas(cliente: PoolClient): Promise<Map<string, { huella: string; aplicadaEn: Date }>> {
  const { rows } = await cliente.query<{ version: string; huella: string; aplicada_en: string }>(
    'SELECT version, huella, aplicada_en FROM schema_migrations ORDER BY version',
  );
  return new Map(rows.map((r) => [r.version, { huella: r.huella, aplicadaEn: new Date(r.aplicada_en) }]));
}

async function enTransaccion(cliente: PoolClient, fn: () => Promise<void>): Promise<void> {
  await cliente.query('BEGIN');
  try {
    await fn();
    await cliente.query('COMMIT');
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  }
}

export type OrdenMigracion = 'up' | 'down' | 'status';

export async function ejecutarMigraciones(pool: Pool, orden: OrdenMigracion): Promise<void> {
  const cliente = await pool.connect();
  try {
    await cliente.query('SELECT pg_advisory_lock($1)', [CLAVE_BLOQUEO]);
    await asegurarTabla(cliente);
    const migraciones = await leerMigraciones();
    const hechas = await aplicadas(cliente);

    for (const [version, datos] of hechas) {
      const m = migraciones.find((x) => x.version === version);
      if (m && m.huella !== datos.huella) {
        console.warn(
          `Aviso: la migración ${version} cambió después de aplicarse (huella distinta). No se vuelve a ejecutar.`,
        );
      }
    }

    if (orden === 'status') {
      for (const m of migraciones) {
        const h = hechas.get(m.version);
        console.log(
          `${h ? 'aplicada ' : 'pendiente'}  ${m.version}_${m.nombre}${h ? `  (${h.aplicadaEn.toISOString()})` : ''}`,
        );
      }
      return;
    }

    if (orden === 'up') {
      const pendientes = migraciones.filter((m) => !hechas.has(m.version));
      if (!pendientes.length) console.log('No hay migraciones pendientes.');
      for (const m of pendientes) {
        await enTransaccion(cliente, async () => {
          await cliente.query(m.up);
          await cliente.query('INSERT INTO schema_migrations (version, nombre, huella) VALUES ($1, $2, $3)', [
            m.version,
            m.nombre,
            m.huella,
          ]);
        });
        console.log(`Migración aplicada: ${m.version}_${m.nombre}`);
      }
      return;
    }

    // down: revierte solo la última aplicada.
    const ultima = [...hechas.keys()].sort().at(-1);
    if (!ultima) {
      console.log('No hay migraciones aplicadas que revertir.');
      return;
    }
    const m = migraciones.find((x) => x.version === ultima);
    if (!m) throw new Error(`La migración ${ultima} está registrada pero no existe en el disco.`);
    await enTransaccion(cliente, async () => {
      await cliente.query(m.down);
      await cliente.query('DELETE FROM schema_migrations WHERE version = $1', [m.version]);
    });
    console.log(`Migración revertida: ${m.version}_${m.nombre}`);
  } finally {
    await cliente.query('SELECT pg_advisory_unlock($1)', [CLAVE_BLOQUEO]).catch(() => undefined);
    cliente.release();
  }
}
