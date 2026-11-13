/**
 * Canalización que convierte el juego de datos generado en una migración SQL:
 *   generar JSON → base temporal → esquema (sin migraciones de datos) → seed-runner → pg_dump → post-proceso → archivos.
 * Todo es reproducible: con el mismo código y el mismo esquema produce el mismo archivo, byte a byte.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Entorno } from '../../config/entorno.js';
import { ejecutarMigraciones } from '../migrador.js';
import { sembrar } from '../seeds/seed-runner.js';
import {
  BASE_TEMPORAL,
  SQL_PREPARAR_TEMPORAL,
  SQL_PULIR_FECHAS,
  conexionA,
  contarTablas,
  eliminarBase,
  excluirDelEsquemaDeDemo,
  recrearBase,
  tablasDeNegocio,
  tiposDeColumnas,
} from './base-temporal.js';
import { HASH_CLAVE_DEMO } from './clave-demo.js';
import { completarAuditoriaAliados, sembrarEtapa2 } from './etapa2.js';
import { SEMILLA, escribirConjunto, generarConjunto } from './generador.js';
import {
  CIERRE_RECONCILIACION,
  CLAVES_NATURALES,
  construirCabecera,
  construirDown,
  idempotentePorClaveNatural,
  limpiarVolcado,
  resolverRolesPorCodigo,
  validarCuerpo,
  type Conteo,
} from './posprocesar.js';
import { volcarDatos } from './volcado.js';

export const NOMBRE_UP = '0100_datos_demo.up.sql';
export const NOMBRE_DOWN = '0100_datos_demo.down.sql';

export interface OpcionesGenerar {
  entorno: Entorno;
  /** Carpeta de salida (`datos-demo/`). */
  salida: string;
  /** Conserva (y reporta) la carpeta temporal con los JSON generados. */
  conservarJson?: boolean;
  log: (mensaje: string) => void;
}

export interface ResultadoGenerar {
  archivoUp: string;
  archivoDown: string;
  conteos: Conteo[];
  bytesUp: number;
  sha256Up: string;
  origenVolcado: string;
  carpetaJson: string | null;
}

export async function generarSqlDemo(op: OpcionesGenerar): Promise<ResultadoGenerar> {
  const { entorno, log } = op;
  const carpetaJson = mkdtempSync(join(tmpdir(), 'zuagroo-datos-demo-'));
  let baseCreada = false;
  try {
    log('1/6 Generando el juego de datos (determinístico)…');
    const datos = generarConjunto();
    escribirConjunto(datos, carpetaJson);

    log(`2/6 Creando la base temporal «${BASE_TEMPORAL}» y aplicando el esquema (sin migraciones de datos)…`);
    await recrearBase(entorno, BASE_TEMPORAL);
    baseCreada = true;
    const pool = conexionA(entorno, BASE_TEMPORAL);
    try {
      await ejecutarMigraciones(pool, 'up', { excluir: excluirDelEsquemaDeDemo });
      const { rows: ver } = await pool.query<{ migraciones: string }>(
        `SELECT string_agg(version, '+' ORDER BY version) AS migraciones FROM schema_migrations`,
      );
      const esquema = ver[0]?.migraciones ?? '';
      await pool.query(SQL_PREPARAR_TEMPORAL);

      log('3/6 Sembrando con el seed-runner…');
      await sembrar(pool, 4, { directorio: carpetaJson, hashFijo: HASH_CLAVE_DEMO });
      await sembrarEtapa2(pool, datos);
      await completarAuditoriaAliados(pool, datos.aliados);
      await pool.query(SQL_PULIR_FECHAS);

      const tablas = await tablasDeNegocio(pool);
      const conteos = await contarTablas(pool, tablas);
      const { rows: roles } = await pool.query<{ id: string; codigo: string }>('SELECT id, codigo FROM roles');
      const rolesPorId = new Map(roles.map((r) => [r.id, r.codigo]));

      log('4/6 Volcando los datos con pg_dump…');
      const volcado = await volcarDatos(entorno, BASE_TEMPORAL);

      log('5/6 Post-procesando el volcado…');
      const claves = await Promise.all(
        CLAVES_NATURALES.map(async (c) => ({ ...c, tipos: await tiposDeColumnas(pool, c.tabla) })),
      );
      const cuerpo = idempotentePorClaveNatural(
        resolverRolesPorCodigo(limpiarVolcado(volcado.sql), rolesPorId),
        claves,
      );
      validarCuerpo(cuerpo);
      const cabecera = construirCabecera({
        conteos,
        semilla: SEMILLA,
        aprobados: datos.aliados.filter((a) => a.estado === 'aprobado').length,
        pendientes: datos.aliados.filter((a) => a.estado === 'pendiente').length,
        suspendidos: datos.aliados.filter((a) => a.estado === 'suspendido').length,
        esquema,
      });
      const up = `${cabecera}\n${cuerpo}${CIERRE_RECONCILIACION}`;
      const down = construirDown(tablas);

      log('6/6 Escribiendo los archivos…');
      mkdirSync(op.salida, { recursive: true });
      const archivoUp = join(op.salida, NOMBRE_UP);
      const archivoDown = join(op.salida, NOMBRE_DOWN);
      writeFileSync(archivoUp, up);
      writeFileSync(archivoDown, down);
      return {
        archivoUp,
        archivoDown,
        conteos,
        bytesUp: Buffer.byteLength(up),
        sha256Up: createHash('sha256').update(up).digest('hex'),
        origenVolcado: volcado.origen,
        carpetaJson: op.conservarJson ? carpetaJson : null,
      };
    } finally {
      await pool.end();
    }
  } finally {
    if (baseCreada) await eliminarBase(entorno, BASE_TEMPORAL);
    if (!op.conservarJson) rmSync(carpetaJson, { recursive: true, force: true });
  }
}
