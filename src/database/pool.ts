import pg from 'pg';
import type { Pool, PoolConfig } from 'pg';
import type { Entorno } from '../config/entorno.js';

const { Pool: PoolPg, types } = pg;

/** OID de tipos de PostgreSQL que necesitan un tratamiento especial al leerlos. */
const OID = { int8: 20, numeric: 1700, timestamptz: 1184 } as const;

/**
 * `timestamptz` llega como `2026-09-12 08:20:00-05`: se convierte a ISO 8601 con la zona de la sesión
 * (America/Bogotá, -05:00), el mismo formato de los modelos del front.
 */
const TIMESTAMPTZ = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(\.\d+)?([+-]\d{2})(?::?(\d{2}))?$/;

export function aIsoConZona(valor: string): string {
  const m = TIMESTAMPTZ.exec(valor);
  if (!m) return new Date(valor).toISOString();
  const [, fecha, hora, fraccion, hh, mm] = m;
  const ms = fraccion ? `.${fraccion.slice(1, 4).padEnd(3, '0')}` : '';
  return `${fecha}T${hora}${ms}${hh}:${mm ?? '00'}`;
}

let tiposConfigurados = false;

/** Dinero y porcentajes (numeric) y contadores (bigint) se leen como `number`: los montos en COP caben de sobra. */
export function configurarTiposPg(): void {
  if (tiposConfigurados) return;
  tiposConfigurados = true;
  types.setTypeParser(OID.numeric, (v) => Number.parseFloat(v));
  types.setTypeParser(OID.int8, (v) => Number.parseInt(v, 10));
  types.setTypeParser(OID.timestamptz, aIsoConZona);
}

export function opcionesDePool(
  entorno: Pick<Entorno, 'DB_HOST' | 'DB_PORT' | 'DB_USER' | 'DB_PASSWORD' | 'DB_NAME'>,
): PoolConfig {
  return {
    host: entorno.DB_HOST,
    port: entorno.DB_PORT,
    user: entorno.DB_USER,
    password: entorno.DB_PASSWORD,
    database: entorno.DB_NAME,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // Todas las sesiones hablan en hora de Colombia: fechas y periodos (YYYY-MM) coinciden con lo que ve el usuario.
    options: '-c timezone=America/Bogota',
  };
}

export function crearPool(entorno: Parameters<typeof opcionesDePool>[0]): Pool {
  configurarTiposPg();
  return new PoolPg(opcionesDePool(entorno));
}
