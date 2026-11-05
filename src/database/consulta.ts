import type { Pool, PoolClient, QueryResultRow } from 'pg';

const aCamel = (clave: string): string => clave.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

const cacheClaves = new Map<string, string>();
const camel = (clave: string): string => {
  let valor = cacheClaves.get(clave);
  if (valor === undefined) {
    valor = aCamel(clave);
    cacheClaves.set(clave, valor);
  }
  return valor;
};

/** `aliado_id` → `aliadoId` en las claves de primer nivel de cada fila. */
export function camelizar<T>(fila: QueryResultRow): T {
  const salida: Record<string, unknown> = {};
  for (const clave of Object.keys(fila)) salida[camel(clave)] = fila[clave];
  return salida as T;
}

type Origen = Pick<Pool | PoolClient, 'query'>;

/**
 * Ejecutor de SQL parametrizado (siempre `$1, $2…`, nunca concatenar valores). Envuelve un `Pool` o, dentro de una
 * transacción, un `PoolClient`; los repositorios reciben uno u otro sin saber cuál.
 */
export class Consulta {
  constructor(protected readonly origen: Origen) {}

  /** Todas las filas, con las columnas en camelCase. */
  async filas<T = Record<string, unknown>>(texto: string, parametros: readonly unknown[] = []): Promise<T[]> {
    const resultado = await this.origen.query(texto, parametros as unknown[]);
    return resultado.rows.map((fila) => camelizar<T>(fila));
  }

  /** La primera fila o `undefined`. */
  async fila<T = Record<string, unknown>>(texto: string, parametros: readonly unknown[] = []): Promise<T | undefined> {
    const filas = await this.filas<T>(texto, parametros);
    return filas[0];
  }

  /** Para INSERT/UPDATE/DELETE: devuelve cuántas filas afectó. */
  async ejecutar(texto: string, parametros: readonly unknown[] = []): Promise<number> {
    const resultado = await this.origen.query(texto, parametros as unknown[]);
    return resultado.rowCount ?? 0;
  }
}
