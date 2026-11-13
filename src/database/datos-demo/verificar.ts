/**
 * Verificación de la migración generada en una base NUEVA (`zuagroo_datos_check`):
 *   esquema → up con `psql -1` → conteos mínimos → up otra vez (idempotente) → integridad → down → up como lo hace el migrador.
 * Devuelve cuántas comprobaciones fallaron (0 = todo bien).
 */
import { readFileSync } from 'node:fs';
import type { Entorno } from '../../config/entorno.js';
import { ejecutarMigraciones } from '../migrador.js';
import {
  BASE_VERIFICACION,
  conexionA,
  contarTablas,
  eliminarBase,
  excluirDelEsquemaDeDemo,
  recrearBase,
  tablasDeNegocio,
} from './base-temporal.js';
import { aplicarConPsql } from './volcado.js';

export interface OpcionesVerificar {
  entorno: Entorno;
  archivoUp: string;
  archivoDown: string;
  log: (mensaje: string) => void;
}

interface Requisito {
  nombre: string;
  sql: string;
  minimo: number;
}

/** Mínimos del encargo, medidos sobre la base ya cargada. */
export const REQUISITOS: readonly Requisito[] = [
  { nombre: 'departamentos', sql: 'SELECT count(*) FROM departamentos', minimo: 8 },
  {
    nombre: 'municipios con código DANE',
    sql: `SELECT count(*) FROM municipios WHERE codigo_dane ~ '^[0-9]{5}$'`,
    minimo: 30,
  },
  { nombre: 'productos activos', sql: 'SELECT count(*) FROM productos WHERE activo', minimo: 1600 },
  { nombre: 'aliados aprobados', sql: `SELECT count(*) FROM aliados WHERE estado = 'aprobado'`, minimo: 30 },
  { nombre: 'aliados pendientes', sql: `SELECT count(*) FROM aliados WHERE estado = 'pendiente'`, minimo: 2 },
  { nombre: 'aliados suspendidos', sql: `SELECT count(*) FROM aliados WHERE estado = 'suspendido'`, minimo: 1 },
  {
    nombre: 'logos data URI ≤ 1 KB (nuevos)',
    sql: `SELECT count(*) FROM aliados WHERE logo LIKE 'data:image/svg+xml;utf8,%' AND length(logo) <= 1024`,
    minimo: 30,
  },
  { nombre: 'usuarios', sql: 'SELECT count(*) FROM usuarios', minimo: 120 },
  {
    nombre: 'compradores',
    sql: `SELECT count(*) FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE r.codigo = 'comprador'`,
    minimo: 60,
  },
  {
    nombre: 'transportadores (usuarios)',
    sql: `SELECT count(*) FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE r.codigo = 'transportador'`,
    minimo: 3,
  },
  {
    nombre: 'profesionales (usuarios)',
    sql: `SELECT count(*) FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE r.codigo = 'profesional'`,
    minimo: 6,
  },
  { nombre: 'pedidos', sql: 'SELECT count(*) FROM pedidos', minimo: 700 },
  { nombre: 'estados de pedido distintos', sql: 'SELECT count(DISTINCT estado) FROM pedidos', minimo: 8 },
  { nombre: 'estados de comisión distintos', sql: 'SELECT count(DISTINCT estado) FROM comisiones', minimo: 5 },
  {
    nombre: 'pedidos de origen cotización con su cotización',
    sql: `SELECT count(*) FROM pedidos p JOIN cotizaciones c ON c.pedido_id = p.id WHERE p.origen = 'cotizacion'`,
    minimo: 40,
  },
  { nombre: 'liquidaciones pagadas', sql: `SELECT count(*) FROM liquidaciones WHERE estado = 'pagada'`, minimo: 1 },
  { nombre: 'liquidaciones abiertas', sql: `SELECT count(*) FROM liquidaciones WHERE estado = 'abierta'`, minimo: 1 },
  { nombre: 'calificaciones', sql: 'SELECT count(*) FROM calificaciones', minimo: 900 },
  { nombre: 'favoritos', sql: 'SELECT count(*) FROM favoritos', minimo: 200 },
  { nombre: 'listas recurrentes', sql: 'SELECT count(*) FROM listas_recurrentes', minimo: 25 },
  { nombre: 'reglas de comisión', sql: 'SELECT count(*) FROM comision_config', minimo: 8 },
  { nombre: 'precios por volumen', sql: 'SELECT count(*) FROM producto_precios_volumen', minimo: 1000 },
];

interface Integridad {
  nombre: string;
  /** Cuenta las filas que VIOLAN la regla: debe dar 0. */
  sql: string;
}

const TRANSICIONES_VALIDAS = `(VALUES
  ('creado','aceptado','vendedor'),('creado','aceptado','admin'),('creado','rechazado','vendedor'),('creado','rechazado','admin'),
  ('creado','cancelado','comprador'),('aceptado','confirmado','vendedor'),('aceptado','confirmado','admin'),
  ('aceptado','cancelado','comprador'),('aceptado','cancelado','vendedor'),('aceptado','cancelado','admin'),
  ('confirmado','entregado','vendedor'),('confirmado','entregado','admin'),('confirmado','cancelado','vendedor'),('confirmado','cancelado','admin'),
  ('entregado','en_reclamacion','comprador'),('entregado','en_reclamacion','admin'),('entregado','devuelto','vendedor'),('entregado','devuelto','admin'),
  ('en_reclamacion','entregado','vendedor'),('en_reclamacion','entregado','admin'),('en_reclamacion','devuelto','vendedor'),('en_reclamacion','devuelto','admin'))`;

const PORCENTAJE_ESPERADO = `coalesce(
  (SELECT porcentaje FROM comision_config WHERE activo AND alcance = 'aliado' AND aliado_id = c.aliado_id),
  (SELECT porcentaje FROM comision_config WHERE activo AND alcance = 'categoria' AND categoria_id = c.categoria_id),
  (SELECT porcentaje FROM comision_config WHERE activo AND alcance = 'operacion' AND tipo_operacion = p.origen),
  (SELECT porcentaje FROM comision_config WHERE activo AND alcance = 'global'))`;

export const INTEGRIDAD: readonly Integridad[] = [
  {
    nombre: 'total del pedido = subtotal + transporte',
    sql: 'SELECT count(*) FROM pedidos WHERE total <> subtotal + costo_transporte',
  },
  {
    nombre: 'subtotal del pedido = suma de sus ítems',
    sql: `SELECT count(*) FROM pedidos p WHERE p.subtotal <> (SELECT coalesce(sum(i.subtotal), 0) FROM pedido_items i WHERE i.pedido_id = p.id)`,
  },
  {
    nombre: 'total del pedido = ítems + transporte',
    sql: `SELECT count(*) FROM pedidos p WHERE p.total <> (SELECT coalesce(sum(i.subtotal), 0) FROM pedido_items i WHERE i.pedido_id = p.id) + p.costo_transporte`,
  },
  {
    nombre: 'pedido sin ítems',
    sql: `SELECT count(*) FROM pedidos p WHERE NOT EXISTS (SELECT 1 FROM pedido_items i WHERE i.pedido_id = p.id)`,
  },
  {
    nombre: 'pedido con producto de OTRO aliado',
    sql: `SELECT count(*) FROM pedido_items i JOIN pedidos p ON p.id = i.pedido_id JOIN productos pr ON pr.id = i.producto_id WHERE pr.aliado_id <> p.aliado_id`,
  },
  {
    nombre: 'ítem con unidad que no es del producto',
    sql: `SELECT count(*) FROM pedido_items i JOIN producto_unidades u ON u.id = i.producto_unidad_id WHERE u.producto_id <> i.producto_id`,
  },
  {
    nombre: 'precio del ítem = precio por volumen aplicable',
    sql: `SELECT count(*) FROM pedido_items i JOIN producto_unidades u ON u.id = i.producto_unidad_id
           WHERE i.precio_unitario <> coalesce((SELECT v.precio FROM producto_precios_volumen v WHERE v.producto_unidad_id = u.id AND v.cantidad_minima <= i.cantidad
                                                ORDER BY v.cantidad_minima DESC LIMIT 1), u.precio)`,
  },
  {
    nombre: 'pedido a un municipio que el aliado no cubre',
    sql: `SELECT count(*) FROM pedidos p WHERE NOT EXISTS (SELECT 1 FROM aliado_cobertura c WHERE c.aliado_id = p.aliado_id AND c.municipio_id = p.municipio_entrega_id)`,
  },
  {
    nombre: 'transporte distinto del costo de la cobertura',
    sql: `SELECT count(*) FROM pedidos p JOIN aliado_cobertura c ON c.aliado_id = p.aliado_id AND c.municipio_id = p.municipio_entrega_id WHERE p.costo_transporte <> c.costo_envio`,
  },
  {
    nombre: 'aliado que no cubre su propio municipio',
    sql: `SELECT count(*) FROM aliados a WHERE NOT EXISTS (SELECT 1 FROM aliado_cobertura c WHERE c.aliado_id = a.id AND c.municipio_id = a.municipio_id)`,
  },
  {
    nombre: 'producto en una categoría que su aliado no vende',
    sql: `SELECT count(*) FROM productos p WHERE NOT EXISTS (SELECT 1 FROM aliado_categorias ac WHERE ac.aliado_id = p.aliado_id AND ac.categoria_id = p.categoria_id)`,
  },
  {
    nombre: 'producto sin unidad principal única',
    sql: `SELECT count(*) FROM productos p WHERE (SELECT count(*) FROM producto_unidades u WHERE u.producto_id = p.id AND u.es_principal) <> 1`,
  },
  {
    nombre: 'tramo por volumen no menor al precio de la unidad',
    sql: `SELECT count(*) FROM producto_precios_volumen v JOIN producto_unidades u ON u.id = v.producto_unidad_id WHERE v.precio >= u.precio`,
  },
  {
    nombre: 'grupo de comparación con menos de 2 o más de 6 proveedores aprobados',
    sql: `SELECT count(*) FROM (SELECT p.grupo_comparacion FROM productos p JOIN aliados a ON a.id = p.aliado_id
                                 WHERE p.activo AND a.estado = 'aprobado' GROUP BY 1 HAVING count(DISTINCT p.aliado_id) NOT BETWEEN 2 AND 6) x`,
  },
  {
    nombre: 'transición de estado inválida (o actor no permitido)',
    sql: `SELECT count(*) FROM pedido_eventos e WHERE e.estado_anterior IS NOT NULL AND (e.estado_anterior, e.estado, e.actor_rol) NOT IN (SELECT * FROM ${TRANSICIONES_VALIDAS} t)`,
  },
  {
    nombre: 'evento que no encadena con el anterior',
    sql: `SELECT count(*) FROM (SELECT estado_anterior, lag(estado) OVER (PARTITION BY pedido_id ORDER BY created_at, id) AS previo FROM pedido_eventos) x WHERE x.estado_anterior IS DISTINCT FROM x.previo`,
  },
  {
    nombre: 'estado del pedido distinto del último evento',
    sql: `SELECT count(*) FROM pedidos p WHERE p.estado <> (SELECT e.estado FROM pedido_eventos e WHERE e.pedido_id = p.id ORDER BY e.created_at DESC, e.id LIMIT 1)`,
  },
  {
    nombre: 'primer evento distinto de la creación del pedido',
    sql: `SELECT count(*) FROM pedidos p WHERE p.created_at <> (SELECT min(e.created_at) FROM pedido_eventos e WHERE e.pedido_id = p.id)`,
  },
  {
    nombre: 'eventos con fecha posterior a «hoy» (2026-11-04 08:00)',
    sql: `SELECT count(*) FROM pedido_eventos WHERE created_at > '2026-11-04 08:00:00-05'`,
  },
  {
    nombre: 'entrega anterior a la creación del pedido',
    sql: `SELECT count(*) FROM pedido_eventos e JOIN pedidos p ON p.id = e.pedido_id WHERE e.created_at < p.created_at`,
  },
  {
    nombre: 'pago con valor distinto del total del pedido',
    sql: `SELECT count(*) FROM pagos g JOIN pedidos p ON p.id = g.pedido_id WHERE g.valor <> p.total`,
  },
  {
    nombre: 'comisión: valor ≠ round(base × %) o neto ≠ base − valor',
    sql: `SELECT count(*) FROM comisiones WHERE (estado <> 'anulada' AND (valor <> round(base * porcentaje / 100) OR neto_aliado <> base - valor))
                                             OR (estado = 'anulada' AND (valor <> 0 OR neto_aliado <> 0))`,
  },
  {
    nombre: 'comisión: base distinta del subtotal (salvo ajustadas)',
    sql: `SELECT count(*) FROM comisiones c JOIN pedidos p ON p.id = c.pedido_id WHERE c.estado <> 'ajustada' AND c.base <> p.subtotal`,
  },
  {
    nombre: 'comisión: porcentaje distinto de la regla aliado → categoría → operación → global',
    sql: `SELECT count(*) FROM comisiones c JOIN pedidos p ON p.id = c.pedido_id WHERE c.porcentaje <> ${PORCENTAJE_ESPERADO}`,
  },
  {
    nombre: 'comisión: estado incompatible con el estado del pedido',
    sql: `SELECT count(*) FROM comisiones c JOIN pedidos p ON p.id = c.pedido_id
           WHERE NOT ((p.estado IN ('creado','aceptado','confirmado','en_reclamacion') AND c.estado = 'pendiente')
                   OR (p.estado IN ('cancelado','rechazado') AND c.estado = 'anulada')
                   OR (p.estado = 'entregado' AND c.estado IN ('confirmada','pagada'))
                   OR (p.estado = 'devuelto' AND c.estado IN ('anulada','ajustada')))`,
  },
  {
    nombre: 'comisión pendiente/anulada con liquidación',
    sql: `SELECT count(*) FROM comisiones WHERE liquidacion_id IS NOT NULL AND estado IN ('pendiente','anulada')`,
  },
  {
    nombre: 'comisión sin liquidación estando confirmada, ajustada o pagada',
    sql: `SELECT count(*) FROM comisiones WHERE liquidacion_id IS NULL AND estado IN ('confirmada','pagada','ajustada')`,
  },
  {
    nombre: 'liquidación: totales ≠ suma de sus comisiones',
    sql: `SELECT count(*) FROM liquidaciones l
             LEFT JOIN (SELECT liquidacion_id, count(*) AS n, sum(base) AS v, sum(valor) AS c, sum(neto_aliado) AS nt
                          FROM comisiones WHERE estado <> 'anulada' GROUP BY liquidacion_id) s ON s.liquidacion_id = l.id
            WHERE l.num_pedidos <> coalesce(s.n, 0) OR l.total_ventas <> coalesce(s.v, 0)
               OR l.total_comisiones <> coalesce(s.c, 0) OR l.neto_aliado <> coalesce(s.nt, 0)`,
  },
  {
    nombre: 'liquidación: ventas − comisiones ≠ neto',
    sql: `SELECT count(*) FROM liquidaciones WHERE total_ventas - total_comisiones <> neto_aliado`,
  },
  {
    nombre: 'liquidación pagada con comisiones confirmadas sin pagar',
    sql: `SELECT count(*) FROM comisiones c JOIN liquidaciones l ON l.id = c.liquidacion_id WHERE l.estado = 'pagada' AND c.estado = 'confirmada'`,
  },
  {
    nombre: 'comisión en una liquidación de otro aliado',
    sql: `SELECT count(*) FROM comisiones c JOIN liquidaciones l ON l.id = c.liquidacion_id WHERE l.aliado_id <> c.aliado_id`,
  },
  {
    nombre: 'promedio/conteo de calificaciones del aliado ≠ recalculado',
    sql: `SELECT count(*) FROM aliados a LEFT JOIN (SELECT aliado_id, round(avg(puntaje), 1) AS p, count(*) AS n FROM calificaciones GROUP BY aliado_id) c ON c.aliado_id = a.id
            WHERE a.num_calificaciones <> coalesce(c.n, 0) OR (c.n > 0 AND a.calificacion <> c.p)`,
  },
  {
    nombre: 'promedio/conteo de calificaciones del producto ≠ recalculado',
    sql: `SELECT count(*) FROM productos p LEFT JOIN (SELECT producto_id, round(avg(puntaje), 1) AS pr, count(*) AS n FROM calificaciones WHERE producto_id IS NOT NULL GROUP BY producto_id) c ON c.producto_id = p.id
            WHERE p.num_calificaciones <> coalesce(c.n, 0) OR (c.n > 0 AND p.calificacion <> c.pr)`,
  },
  {
    nombre: 'cotización: subtotal ≠ suma de sus ítems',
    sql: `SELECT count(*) FROM cotizaciones c WHERE c.subtotal <> (SELECT coalesce(sum(i.subtotal), 0) FROM cotizacion_items i WHERE i.cotizacion_id = c.id)`,
  },
  {
    nombre: 'cotización con pedido: totales distintos',
    sql: `SELECT count(*) FROM cotizaciones c JOIN pedidos p ON p.id = c.pedido_id WHERE c.subtotal <> p.subtotal OR c.transporte_estimado <> p.costo_transporte`,
  },
  {
    nombre: 'ítems de cotización con la misma posición repetida',
    sql: `SELECT count(*) FROM (SELECT cotizacion_id, posicion FROM cotizacion_items GROUP BY 1, 2 HAVING count(*) > 1) x`,
  },
  {
    nombre: 'ítems de lista recurrente con la misma posición repetida',
    sql: `SELECT count(*) FROM (SELECT lista_id, posicion FROM lista_recurrente_items GROUP BY 1, 2 HAVING count(*) > 1) x`,
  },
  {
    nombre: 'vendedor sin tienda',
    sql: `SELECT count(*) FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE r.codigo = 'vendedor' AND NOT EXISTS (SELECT 1 FROM aliados a WHERE a.usuario_id = ur.usuario_id)`,
  },
  {
    nombre: 'usuario sin rol',
    sql: `SELECT count(*) FROM usuarios u WHERE NOT EXISTS (SELECT 1 FROM usuarios_roles ur WHERE ur.usuario_id = u.id)`,
  },
  {
    nombre: 'pedidos de aliados pendientes',
    sql: `SELECT count(*) FROM pedidos p JOIN aliados a ON a.id = p.aliado_id WHERE a.estado = 'pendiente'`,
  },
  {
    nombre: 'inventario sin unidad',
    sql: `SELECT count(*) FROM producto_unidades u WHERE NOT EXISTS (SELECT 1 FROM inventarios i WHERE i.producto_unidad_id = u.id)`,
  },
];

async function contar(pool: ReturnType<typeof conexionA>, sql: string): Promise<number> {
  const { rows } = await pool.query<{ count: string }>(sql);
  return Number(rows[0]?.count ?? 0);
}

export async function verificarSqlDemo(op: OpcionesVerificar): Promise<number> {
  const { entorno, log } = op;
  let fallos = 0;
  const ok = (cond: boolean, texto: string): void => {
    log(`  ${cond ? 'OK   ' : 'FALLA'} ${texto}`);
    if (!cond) fallos++;
  };
  const up = readFileSync(op.archivoUp, 'utf8');
  const down = readFileSync(op.archivoDown, 'utf8');

  await recrearBase(entorno, BASE_VERIFICACION);
  const pool = conexionA(entorno, BASE_VERIFICACION);
  try {
    log(`Esquema en «${BASE_VERIFICACION}» (sin migraciones de datos)…`);
    await ejecutarMigraciones(pool, 'up', { excluir: excluirDelEsquemaDeDemo });
    const tablas = await tablasDeNegocio(pool);
    const suma = async (): Promise<number> => (await contarTablas(pool, tablas)).reduce((s, c) => s + c.filas, 0);

    log('Aplicando el up con «psql -v ON_ERROR_STOP=1 -1 -f»…');
    await aplicarConPsql(entorno, BASE_VERIFICACION, up);
    const filas1 = await suma();
    ok(filas1 > 0, `datos cargados (${filas1} filas en ${tablas.length} tablas)`);

    log('Conteos mínimos del encargo:');
    for (const r of REQUISITOS) {
      const n = await contar(pool, r.sql);
      ok(n >= r.minimo, `${r.nombre}: ${n} (mínimo ${r.minimo})`);
    }

    log('Segunda aplicación (idempotencia)…');
    await aplicarConPsql(entorno, BASE_VERIFICACION, up);
    const filas2 = await suma();
    ok(filas2 === filas1, `sin duplicar ni perder filas (${filas1} → ${filas2})`);

    log('Integridad:');
    for (const c of INTEGRIDAD) {
      const n = await contar(pool, c.sql);
      ok(n === 0, `${c.nombre}${n ? ` — ${n} fila(s)` : ''}`);
    }

    log('Reversión (down)…');
    await aplicarConPsql(entorno, BASE_VERIFICACION, down);
    const restantes = await suma();
    ok(restantes === 0, `el down vació las tablas de negocio (${restantes} filas restantes)`);
    const roles = await contar(pool, 'SELECT count(*) FROM roles');
    ok(roles === 5, `los roles de referencia siguen (${roles})`);
    const triggers = await contar(
      pool,
      `SELECT count(*) FROM pg_trigger WHERE tgrelid = 'pedido_eventos'::regclass AND NOT tgisinternal AND tgenabled = 'O'`,
    );
    ok(triggers === 2, `los triggers de pedido_eventos quedaron activos (${triggers}/2)`);

    log('Aplicando el up como lo hace el migrador (una transacción con el cliente pg)…');
    const cliente = await pool.connect();
    try {
      await cliente.query('BEGIN');
      await cliente.query(up);
      await cliente.query('COMMIT');
    } catch (e) {
      await cliente.query('ROLLBACK');
      throw e;
    } finally {
      cliente.release();
    }
    ok((await suma()) === filas1, 'el cliente pg carga lo mismo que psql');
    const { rows: busqueda } = await pool.query<{ ok: boolean }>(
      `SELECT current_setting('search_path') LIKE '%public%' AS ok`,
    );
    ok(busqueda[0]?.ok === true, 'el search_path de la sesión no quedó vacío');
  } finally {
    await pool.end();
    await eliminarBase(entorno, BASE_VERIFICACION);
  }
  return fallos;
}
