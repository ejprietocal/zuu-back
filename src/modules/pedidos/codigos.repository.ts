import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { formatearCodigo } from './domain/nuevo-pedido.js';

/** Prefijo del código legible: `ZA-2026-0007` (pedido) o `CT-2026-0007` (cotización). */
export type PrefijoCodigo = 'ZA' | 'CT';

/**
 * Llaves del bloqueo consultivo que serializa la asignación de cada tipo de código: pedidos y cotizaciones no se
 * esperan entre sí. Números arbitrarios y estables (distintos de los del migrador).
 */
const LLAVE_BLOQUEO: Record<PrefijoCodigo, number> = { ZA: 7_340_101, CT: 7_340_102 };
const TABLA: Record<PrefijoCodigo, 'pedidos' | 'cotizaciones'> = { ZA: 'pedidos', CT: 'cotizaciones' };

/** Códigos consecutivos por año, sin sentencias duplicadas aunque lleguen muchas altas a la vez. */
@Injectable()
export class CodigosRepository {
  /**
   * Siguiente código del año en curso (hora de Colombia). Toma un bloqueo consultivo de transacción, que se libera
   * solo al COMMIT/ROLLBACK de quien llama, y lee el mayor consecutivo ya guardado: quien llegue después espera, y al
   * entrar ya ve confirmado al anterior. Hay que llamarlo lo más tarde posible dentro de la transacción y siempre
   * con su `tx` (el `UNIQUE (codigo)` de la tabla queda como red de seguridad).
   */
  async siguiente(tx: Consulta, prefijo: PrefijoCodigo): Promise<string> {
    await tx.ejecutar('SELECT pg_advisory_xact_lock($1::bigint)', [LLAVE_BLOQUEO[prefijo]]);
    const fila = await tx.fila<{ anio: string; maximo: number }>(
      `SELECT to_char(now(), 'YYYY') AS anio,
              COALESCE(max(substring(codigo FROM '[0-9]+$')::int), 0) AS maximo
         FROM ${TABLA[prefijo]} WHERE codigo LIKE $1 || '-' || to_char(now(), 'YYYY') || '-%'`,
      [prefijo],
    );
    if (!fila) throw new Error('No se pudo calcular el consecutivo del código.');
    return formatearCodigo(prefijo, fila.anio, fila.maximo + 1);
  }
}
