import type { Pool } from 'pg';
import { Consulta } from '../consulta.js';

const TABLAS_CLAVE = [
  'departamentos',
  'municipios',
  'categorias',
  'usuarios',
  'aliados',
  'productos',
  'producto_unidades',
  'pedidos',
  'pedido_eventos',
  'pagos',
  'comisiones',
  'liquidaciones',
  'calificaciones',
  'cotizaciones',
];

export async function contarFilas(pool: Pool): Promise<Record<string, number>> {
  const db = new Consulta(pool);
  const salida: Record<string, number> = {};
  for (const tabla of TABLAS_CLAVE) {
    // Las tablas de comisiones las borra la migración 0103: si no existen, no se cuentan.
    const existe = await db.fila<{ existe: boolean }>('SELECT to_regclass($1) IS NOT NULL AS existe', [
      `public.${tabla}`,
    ]);
    if (!existe?.existe) continue;
    const fila = await db.fila<{ n: number }>(`SELECT count(*) AS n FROM ${tabla}`);
    salida[tabla] = fila?.n ?? 0;
  }
  return salida;
}
