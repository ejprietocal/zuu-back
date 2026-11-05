/** Ejecución de `pg_dump` (local si existe y es ≥ 16; si no, dentro del contenedor de Docker) y de `psql`. */
import { spawn, spawnSync } from 'node:child_process';
import type { Entorno } from '../../config/entorno.js';
import { TABLAS_REFERENCIA } from './base-temporal.js';

export const CONTENEDOR_POSTGRES = process.env['POSTGRES_CONTAINER'] ?? 'zuagroo-postgres';

function ejecutar(
  comando: string,
  args: readonly string[],
  opciones: { entrada?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ salida: string; error: string }> {
  return new Promise((resolver, rechazar) => {
    const hijo = spawn(comando, [...args], {
      env: { ...process.env, ...opciones.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const salida: Buffer[] = [];
    const error: Buffer[] = [];
    hijo.stdout.on('data', (b: Buffer) => salida.push(b));
    hijo.stderr.on('data', (b: Buffer) => error.push(b));
    hijo.on('error', rechazar);
    hijo.on('close', (codigo) => {
      const texto = { salida: Buffer.concat(salida).toString('utf8'), error: Buffer.concat(error).toString('utf8') };
      if (codigo === 0) resolver(texto);
      else
        rechazar(
          new Error(
            `${comando} terminó con código ${codigo}: ${texto.error.trim() || texto.salida.trim().slice(0, 500)}`,
          ),
        );
    });
    hijo.stdin.on('error', () => undefined);
    hijo.stdin.end(opciones.entrada ?? '');
  });
}

/** ¿Hay un `pg_dump` local de versión 16 o superior? */
function pgDumpLocal(): boolean {
  const r = spawnSync('pg_dump', ['--version'], { encoding: 'utf8' });
  if (r.status !== 0) return false;
  const mayor = Number(/(\d+)(?:\.\d+)?/.exec(r.stdout)?.[1] ?? 0);
  return mayor >= 16;
}

const OPCIONES_DUMP = [
  '--data-only',
  '--column-inserts',
  '--rows-per-insert=200',
  '--on-conflict-do-nothing',
  '--no-owner',
  ...TABLAS_REFERENCIA.map((t) => `--exclude-table-data=${t}`),
];

/** Volcado de datos de `base` como INSERT multi-fila con `ON CONFLICT DO NOTHING`. */
export async function volcarDatos(entorno: Entorno, base: string): Promise<{ sql: string; origen: string }> {
  if (pgDumpLocal()) {
    const { salida } = await ejecutar(
      'pg_dump',
      ['-h', entorno.DB_HOST, '-p', String(entorno.DB_PORT), '-U', entorno.DB_USER, '-d', base, ...OPCIONES_DUMP],
      { env: { PGPASSWORD: entorno.DB_PASSWORD } },
    );
    return { sql: salida, origen: 'pg_dump local' };
  }
  try {
    const { salida } = await ejecutar('docker', [
      'exec',
      '-e',
      `PGPASSWORD=${entorno.DB_PASSWORD}`,
      CONTENEDOR_POSTGRES,
      'pg_dump',
      '-U',
      entorno.DB_USER,
      '-d',
      base,
      ...OPCIONES_DUMP,
    ]);
    return { sql: salida, origen: `docker exec ${CONTENEDOR_POSTGRES} pg_dump` };
  } catch (e) {
    if (e instanceof Error && 'code' in e && e.code === 'ENOENT') {
      throw new Error(
        `No encontré pg_dump (≥ 16) en el PATH ni el comando docker. Instala el cliente de PostgreSQL 16 o levanta el contenedor «${CONTENEDOR_POSTGRES}» con «docker compose up -d».`,
      );
    }
    throw e;
  }
}

/** Aplica un archivo SQL con `psql -v ON_ERROR_STOP=1 -1 -f -` (una sola transacción) dentro del contenedor. */
export async function aplicarConPsql(entorno: Entorno, base: string, sql: string): Promise<string> {
  const { salida, error } = await ejecutar(
    'docker',
    [
      'exec',
      '-i',
      '-e',
      `PGPASSWORD=${entorno.DB_PASSWORD}`,
      CONTENEDOR_POSTGRES,
      'psql',
      '-U',
      entorno.DB_USER,
      '-d',
      base,
      '-v',
      'ON_ERROR_STOP=1',
      '-1',
      '-q',
      '-f',
      '-',
    ],
    { entrada: sql },
  );
  return `${salida}${error}`.trim();
}
