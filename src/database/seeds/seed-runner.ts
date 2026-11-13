/**
 * Siembra los datos de demostración de Zu-Agroo desde `seeds/data/*.json` (generados por `zuu-front/tools/generar-mocks.mjs`,
 * con la misma forma que los modelos del front). Se aplanan unidades, precios por volumen, inventario, cobertura,
 * ítems y roles en sus tablas.
 *
 * Idempotente: todo se inserta con `ON CONFLICT … DO UPDATE`, así que correrlo dos veces deja el mismo estado y
 * restaura los datos de demostración. Excepción: `pedido_eventos` es solo-inserción (DO NOTHING). Para partir de
 * cero (por ejemplo tras probar cambios de estado) usa `npm run db:reset`.
 */
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { Consulta } from '../consulta.js';

const DIRECTORIO_DATOS = join(import.meta.dirname, 'data');

// ───────── formas de los JSON (subconjunto de los modelos del front) ─────────
interface Departamento {
  id: string;
  nombre: string;
  codigoDane: string;
}
interface Municipio {
  id: string;
  departamentoId: string;
  nombre: string;
  codigoDane: string;
  lat: number;
  lng: number;
}
interface Categoria {
  id: string;
  slug: string;
  nombre: string;
  descripcion: string;
  icono: string;
}
interface Usuario {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  roles: string[];
  municipioId: string;
  finca?: string;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso?: string;
  password: string;
}
interface Aliado {
  id: string;
  usuarioId: string;
  slug: string;
  nombre: string;
  logo: string;
  verificado: boolean;
  municipioId: string;
  descripcion: string;
  direccion: string;
  telefono: string;
  email: string;
  horario: string;
  metodosPago: string[];
  cobertura: { municipioId: string; costoEnvio: number; diasEntrega: number }[];
  categoriaIds: string[];
  estado: string;
  visitas: number;
  lat: number;
  lng: number;
  calificacion: number;
  numCalificaciones: number;
  creadoEn: string;
}
interface Producto {
  id: string;
  slug: string;
  aliadoId: string;
  categoriaId: string;
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  imagen: string | null;
  activo: boolean;
  destacado: boolean;
  calificacion: number;
  numCalificaciones: number;
  creadoEn: string;
  actualizadoEn: string;
  unidades: {
    id: string;
    nombre: string;
    abreviatura: string;
    precio: number;
    esPrincipal: boolean;
    preciosVolumen: { id: string; cantidadMinima: number; precio: number }[];
    inventario: { cantidad: number; umbralBajo: number; actualizadoEn: string };
  }[];
}
interface ComisionConfig {
  id: string;
  alcance: string;
  aliadoId?: string;
  categoriaId?: string;
  tipoOperacion?: string;
  porcentaje: number;
  activo: boolean;
  actualizadoEn: string;
}
interface Pedido {
  id: string;
  codigo: string;
  origen: string;
  compradorId: string;
  aliadoId: string;
  estado: string;
  subtotal: number;
  costoTransporte: number;
  total: number;
  metodoPago: string;
  municipioEntregaId: string;
  direccionEntrega: string;
  notas?: string;
  creadoEn: string;
  actualizadoEn: string;
  items: {
    id: string;
    productoId: string;
    unidadId: string;
    nombreProducto: string;
    nombreUnidad: string;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
  }[];
}
interface PedidoEvento {
  id: string;
  pedidoId: string;
  estadoAnterior: string | null;
  estado: string;
  actorId: string | null;
  actorNombre: string;
  actorRol: string;
  nota?: string;
  creadoEn: string;
}
interface Pago {
  id: string;
  pedidoId: string;
  metodo: string;
  valor: number;
  estado: string;
  referencia?: string;
  fecha: string;
}
interface Liquidacion {
  id: string;
  aliadoId: string;
  periodo: string;
  numPedidos: number;
  totalVentas: number;
  totalComisiones: number;
  netoAliado: number;
  estado: string;
  pagadaEn?: string;
  creadoEn: string;
}
interface Comision {
  id: string;
  pedidoId: string;
  aliadoId: string;
  categoriaId: string;
  base: number;
  porcentaje: number;
  valor: number;
  netoAliado: number;
  estado: string;
  liquidacionId?: string;
  creadoEn: string;
  actualizadoEn: string;
}
interface Calificacion {
  id: string;
  aliadoId: string;
  productoId?: string;
  compradorId: string;
  puntaje: number;
  comentario: string;
  creadoEn: string;
}
interface Cotizacion {
  id: string;
  codigo: string;
  compradorId: string;
  aliadoId: string;
  municipioEntregaId: string;
  subtotal: number;
  transporteEstimado: number;
  totalEstimado: number;
  estado: string;
  pedidoId?: string;
  notas?: string;
  creadoEn: string;
  vigenteHasta: string;
  items: {
    productoId: string;
    unidadId: string;
    nombreProducto: string;
    nombreUnidad: string;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
  }[];
}
interface Favorito {
  usuarioId: string;
  productoId: string;
}
interface Lista {
  id: string;
  usuarioId: string;
  nombre: string;
  items: { productoId: string; unidadId: string; cantidad: number }[];
}

async function leer<T>(nombre: string, directorio: string): Promise<T[]> {
  return JSON.parse(await readFile(join(directorio, `${nombre}.json`), 'utf8')) as T[];
}

// ───────── upsert multi-fila ─────────
/** Postgres admite 65 535 parámetros por sentencia; se parte en lotes para no acercarse. */
const MAX_PARAMETROS = 30_000;

async function upsert(
  tx: Consulta,
  tabla: string,
  columnas: string[],
  filas: unknown[][],
  conflicto: string[],
  actualizar: 'todo' | 'nada' = 'todo',
): Promise<number> {
  if (!filas.length) return 0;
  const porLote = Math.max(1, Math.floor(MAX_PARAMETROS / columnas.length));
  const mutables = columnas.filter((c) => !conflicto.includes(c));
  // Solo se actualiza lo que realmente cambió: así volver a sembrar no toca updated_at ni reescribe filas iguales.
  const accion =
    actualizar === 'nada' || !mutables.length
      ? 'DO NOTHING'
      : `DO UPDATE SET ${mutables.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}
         WHERE (${mutables.map((c) => `${tabla}.${c}`).join(', ')}) IS DISTINCT FROM (${mutables.map((c) => `EXCLUDED.${c}`).join(', ')})`;
  for (let i = 0; i < filas.length; i += porLote) {
    const lote = filas.slice(i, i + porLote);
    const marcadores = lote
      .map((_, f) => `(${columnas.map((_c, c) => `$${f * columnas.length + c + 1}`).join(', ')})`)
      .join(', ');
    await tx.ejecutar(
      `INSERT INTO ${tabla} (${columnas.join(', ')}) VALUES ${marcadores} ON CONFLICT (${conflicto.join(', ')}) ${accion}`,
      lote.flat(),
    );
  }
  return filas.length;
}

/** `false` si la tabla no existe en el esquema actual. */
async function existeTabla(tx: Consulta, tabla: string): Promise<boolean> {
  const fila = await tx.fila<{ existe: boolean }>('SELECT to_regclass($1) IS NOT NULL AS existe', [`public.${tabla}`]);
  return fila?.existe ?? false;
}

async function hashDe(
  tx: Consulta,
  usuarios: Usuario[],
  rondas: number,
  hashFijo?: string,
): Promise<Map<string, string>> {
  // Con un hash fijo (generador del SQL de demostración) todos comparten el mismo: el resultado es reproducible.
  if (hashFijo) return new Map(usuarios.map((u) => [u.id, hashFijo]));
  const existentes = await tx.filas<{ id: string; passwordHash: string }>(
    'SELECT id, password_hash FROM usuarios WHERE id = ANY($1::uuid[])',
    [usuarios.map((u) => u.id)],
  );
  const previos = new Map(existentes.map((e) => [e.id, e.passwordHash]));
  const hashes = new Map<string, string>();
  for (const u of usuarios) {
    const previo = previos.get(u.id);
    // Si el hash que ya existe corresponde a la misma contraseña, se conserva (no se reescribe en cada siembra).
    hashes.set(
      u.id,
      previo && (await bcrypt.compare(u.password, previo)) ? previo : await bcrypt.hash(u.password, rondas),
    );
  }
  return hashes;
}

export interface ResumenSiembra {
  [tabla: string]: number;
}

/** Opciones para sembrar otro conjunto de JSON (p. ej. el juego de datos de demostración grande). */
export interface OpcionesSiembra {
  /** Carpeta con los `*.json`; por omisión, `seeds/data`. */
  directorio?: string;
  /** Hash bcrypt que se usa para TODOS los usuarios (evita recalcularlo y hace el resultado reproducible). */
  hashFijo?: string;
}

export async function sembrar(pool: Pool, rondasBcrypt = 10, opciones: OpcionesSiembra = {}): Promise<ResumenSiembra> {
  const directorio = opciones.directorio ?? DIRECTORIO_DATOS;
  const [
    departamentos,
    municipios,
    categorias,
    usuarios,
    aliados,
    productos,
    comisionConfig,
    pedidos,
    eventos,
    pagos,
    liquidaciones,
    comisiones,
    calificaciones,
    cotizaciones,
    favoritos,
    listas,
  ] = await Promise.all([
    leer<Departamento>('departamentos', directorio),
    leer<Municipio>('municipios', directorio),
    leer<Categoria>('categorias', directorio),
    leer<Usuario>('usuarios', directorio),
    leer<Aliado>('aliados', directorio),
    leer<Producto>('productos', directorio),
    leer<ComisionConfig>('comision-config', directorio),
    leer<Pedido>('pedidos', directorio),
    leer<PedidoEvento>('pedido-eventos', directorio),
    leer<Pago>('pagos', directorio),
    leer<Liquidacion>('liquidaciones', directorio),
    leer<Comision>('comisiones', directorio),
    leer<Calificacion>('calificaciones', directorio),
    leer<Cotizacion>('cotizaciones', directorio),
    leer<Favorito>('favoritos', directorio),
    leer<Lista>('listas-recurrentes', directorio),
  ]);

  const cliente = await pool.connect();
  const resumen: ResumenSiembra = {};
  try {
    await cliente.query('BEGIN');
    const tx = new Consulta(cliente);
    const hecho = (tabla: string, n: number) => (resumen[tabla] = (resumen[tabla] ?? 0) + n);
    // La migración 0103 borra las tablas de comisiones: en una base ya migrada no se siembran (el generador histórico del
    // SQL de demostración sí las tiene, porque prepara su esquema sin la 0103).
    const hayComisiones = await existeTabla(tx, 'comisiones');

    hecho(
      'departamentos',
      await upsert(
        tx,
        'departamentos',
        ['id', 'nombre', 'codigo_dane'],
        departamentos.map((d) => [d.id, d.nombre, d.codigoDane]),
        ['id'],
      ),
    );
    hecho(
      'municipios',
      await upsert(
        tx,
        'municipios',
        ['id', 'departamento_id', 'nombre', 'codigo_dane', 'lat', 'lng'],
        municipios.map((m) => [m.id, m.departamentoId, m.nombre, m.codigoDane, m.lat, m.lng]),
        ['id'],
      ),
    );
    hecho(
      'categorias',
      await upsert(
        tx,
        'categorias',
        ['id', 'slug', 'nombre', 'descripcion', 'icono', 'orden'],
        categorias.map((c, i) => [c.id, c.slug, c.nombre, c.descripcion, c.icono, i + 1]),
        ['id'],
      ),
    );

    // Usuarios y roles (los roles los crea la migración).
    const hashes = await hashDe(tx, usuarios, rondasBcrypt, opciones.hashFijo);
    hecho(
      'usuarios',
      await upsert(
        tx,
        'usuarios',
        [
          'id',
          'nombre',
          'email',
          'telefono',
          'password_hash',
          'municipio_id',
          'finca',
          'activo',
          'ultimo_acceso',
          'created_at',
          'updated_at',
        ],
        usuarios.map((u) => [
          u.id,
          u.nombre,
          u.email,
          u.telefono,
          hashes.get(u.id),
          u.municipioId,
          u.finca ?? null,
          u.activo,
          u.ultimoAcceso ?? null,
          u.creadoEn,
          u.creadoEn,
        ]),
        ['id'],
      ),
    );
    const roles = new Map(
      (await tx.filas<{ id: string; codigo: string }>('SELECT id, codigo FROM roles')).map((r) => [r.codigo, r.id]),
    );
    hecho(
      'usuarios_roles',
      await upsert(
        tx,
        'usuarios_roles',
        ['usuario_id', 'rol_id'],
        usuarios.flatMap((u) =>
          u.roles.map((r) => {
            const rolId = roles.get(r);
            if (!rolId) throw new Error(`El rol «${r}» del usuario ${u.email} no existe en la tabla roles.`);
            return [u.id, rolId];
          }),
        ),
        ['usuario_id', 'rol_id'],
        'nada',
      ),
    );

    // Aliados (tiendas), categorías y cobertura.
    hecho(
      'aliados',
      await upsert(
        tx,
        'aliados',
        [
          'id',
          'usuario_id',
          'slug',
          'nombre',
          'logo',
          'verificado',
          'municipio_id',
          'descripcion',
          'direccion',
          'telefono',
          'email',
          'horario',
          'metodos_pago',
          'estado',
          'visitas',
          'lat',
          'lng',
          'calificacion',
          'num_calificaciones',
          'created_at',
          'updated_at',
        ],
        aliados.map((a) => [
          a.id,
          a.usuarioId,
          a.slug,
          a.nombre,
          a.logo,
          a.verificado,
          a.municipioId,
          a.descripcion,
          a.direccion,
          a.telefono,
          a.email,
          a.horario,
          a.metodosPago,
          a.estado,
          a.visitas,
          a.lat,
          a.lng,
          a.calificacion,
          a.numCalificaciones,
          a.creadoEn,
          a.creadoEn,
        ]),
        ['id'],
      ),
    );
    hecho(
      'aliado_categorias',
      await upsert(
        tx,
        'aliado_categorias',
        ['aliado_id', 'categoria_id'],
        aliados.flatMap((a) => a.categoriaIds.map((c) => [a.id, c])),
        ['aliado_id', 'categoria_id'],
        'nada',
      ),
    );
    hecho(
      'aliado_cobertura',
      await upsert(
        tx,
        'aliado_cobertura',
        ['aliado_id', 'municipio_id', 'costo_envio', 'dias_entrega'],
        aliados.flatMap((a) => a.cobertura.map((c) => [a.id, c.municipioId, c.costoEnvio, c.diasEntrega])),
        ['aliado_id', 'municipio_id'],
      ),
    );

    // Productos aplanados: unidades, precios por volumen e inventario.
    hecho(
      'productos',
      await upsert(
        tx,
        'productos',
        [
          'id',
          'slug',
          'aliado_id',
          'categoria_id',
          'grupo_comparacion',
          'nombre',
          'marca',
          'descripcion',
          'imagen',
          'activo',
          'destacado',
          'calificacion',
          'num_calificaciones',
          'created_at',
          'updated_at',
        ],
        productos.map((p) => [
          p.id,
          p.slug,
          p.aliadoId,
          p.categoriaId,
          p.grupoComparacion,
          p.nombre,
          p.marca,
          p.descripcion,
          p.imagen,
          p.activo,
          p.destacado,
          p.calificacion,
          p.numCalificaciones,
          p.creadoEn,
          p.actualizadoEn,
        ]),
        ['id'],
      ),
    );
    hecho(
      'producto_unidades',
      await upsert(
        tx,
        'producto_unidades',
        ['id', 'producto_id', 'nombre', 'abreviatura', 'precio', 'es_principal', 'created_at', 'updated_at'],
        productos.flatMap((p) =>
          p.unidades.map((u) => [
            u.id,
            p.id,
            u.nombre,
            u.abreviatura,
            u.precio,
            u.esPrincipal,
            p.creadoEn,
            p.actualizadoEn,
          ]),
        ),
        ['id'],
      ),
    );
    hecho(
      'producto_precios_volumen',
      await upsert(
        tx,
        'producto_precios_volumen',
        ['id', 'producto_unidad_id', 'cantidad_minima', 'precio', 'created_at', 'updated_at'],
        productos.flatMap((p) =>
          p.unidades.flatMap((u) =>
            u.preciosVolumen.map((v) => [v.id, u.id, v.cantidadMinima, v.precio, p.creadoEn, p.actualizadoEn]),
          ),
        ),
        ['id'],
      ),
    );
    hecho(
      'inventarios',
      await upsert(
        tx,
        'inventarios',
        ['producto_unidad_id', 'cantidad', 'umbral_bajo', 'actualizado_en', 'created_at', 'updated_at'],
        productos.flatMap((p) =>
          p.unidades.map((u) => [
            u.id,
            u.inventario.cantidad,
            u.inventario.umbralBajo,
            u.inventario.actualizadoEn,
            p.creadoEn,
            u.inventario.actualizadoEn,
          ]),
        ),
        ['producto_unidad_id'],
      ),
    );

    if (hayComisiones) {
      // Comisiones configurables.
      hecho(
        'comision_config',
        await upsert(
          tx,
          'comision_config',
          [
            'id',
            'alcance',
            'aliado_id',
            'categoria_id',
            'tipo_operacion',
            'porcentaje',
            'activo',
            'created_at',
            'updated_at',
          ],
          comisionConfig.map((c) => [
            c.id,
            c.alcance,
            c.aliadoId ?? null,
            c.categoriaId ?? null,
            c.tipoOperacion ?? null,
            c.porcentaje,
            c.activo,
            c.actualizadoEn,
            c.actualizadoEn,
          ]),
          ['id'],
        ),
      );
    }

    // Pedidos, ítems, eventos (inmutables) y pagos.
    hecho(
      'pedidos',
      await upsert(
        tx,
        'pedidos',
        [
          'id',
          'codigo',
          'origen',
          'comprador_id',
          'aliado_id',
          'estado',
          'subtotal',
          'costo_transporte',
          'total',
          'metodo_pago',
          'municipio_entrega_id',
          'direccion_entrega',
          'notas',
          'created_at',
          'updated_at',
        ],
        pedidos.map((p) => [
          p.id,
          p.codigo,
          p.origen,
          p.compradorId,
          p.aliadoId,
          p.estado,
          p.subtotal,
          p.costoTransporte,
          p.total,
          p.metodoPago,
          p.municipioEntregaId,
          p.direccionEntrega,
          p.notas ?? null,
          p.creadoEn,
          p.actualizadoEn,
        ]),
        ['id'],
      ),
    );
    hecho(
      'pedido_items',
      await upsert(
        tx,
        'pedido_items',
        [
          'id',
          'pedido_id',
          'posicion',
          'producto_id',
          'producto_unidad_id',
          'nombre_producto',
          'nombre_unidad',
          'cantidad',
          'precio_unitario',
          'subtotal',
          'created_at',
          'updated_at',
        ],
        pedidos.flatMap((p) =>
          p.items.map((it, i) => [
            it.id,
            p.id,
            i + 1,
            it.productoId,
            it.unidadId,
            it.nombreProducto,
            it.nombreUnidad,
            it.cantidad,
            it.precioUnitario,
            it.subtotal,
            p.creadoEn,
            p.creadoEn,
          ]),
        ),
        ['id'],
      ),
    );
    hecho(
      'pedido_eventos',
      await upsert(
        tx,
        'pedido_eventos',
        ['id', 'pedido_id', 'estado_anterior', 'estado', 'actor_id', 'actor_nombre', 'actor_rol', 'nota', 'created_at'],
        eventos.map((e) => [
          e.id,
          e.pedidoId,
          e.estadoAnterior,
          e.estado,
          e.actorId,
          e.actorNombre,
          e.actorRol,
          e.nota ?? null,
          e.creadoEn,
        ]),
        ['id'],
        'nada',
      ),
    );
    hecho(
      'pagos',
      await upsert(
        tx,
        'pagos',
        ['id', 'pedido_id', 'metodo', 'valor', 'estado', 'referencia', 'fecha', 'created_at', 'updated_at'],
        pagos.map((p) => [
          p.id,
          p.pedidoId,
          p.metodo,
          p.valor,
          p.estado,
          p.referencia ?? null,
          p.fecha,
          p.fecha,
          p.fecha,
        ]),
        ['id'],
      ),
    );

    if (hayComisiones) {
      // Liquidaciones antes que comisiones (la comisión apunta a su liquidación).
      hecho(
        'liquidaciones',
        await upsert(
          tx,
          'liquidaciones',
          [
            'id',
            'aliado_id',
            'periodo',
            'num_pedidos',
            'total_ventas',
            'total_comisiones',
            'neto_aliado',
            'estado',
            'pagada_en',
            'created_at',
            'updated_at',
          ],
          liquidaciones.map((l) => [
            l.id,
            l.aliadoId,
            l.periodo,
            l.numPedidos,
            l.totalVentas,
            l.totalComisiones,
            l.netoAliado,
            l.estado,
            l.pagadaEn ?? null,
            l.creadoEn,
            l.pagadaEn ?? l.creadoEn,
          ]),
          ['id'],
        ),
      );
      hecho(
        'comisiones',
        await upsert(
          tx,
          'comisiones',
          [
            'id',
            'pedido_id',
            'aliado_id',
            'categoria_id',
            'base',
            'porcentaje',
            'valor',
            'neto_aliado',
            'estado',
            'liquidacion_id',
            'created_at',
            'updated_at',
          ],
          comisiones.map((c) => [
            c.id,
            c.pedidoId,
            c.aliadoId,
            c.categoriaId,
            c.base,
            c.porcentaje,
            c.valor,
            c.netoAliado,
            c.estado,
            c.liquidacionId ?? null,
            c.creadoEn,
            c.actualizadoEn,
          ]),
          ['id'],
        ),
      );
    }

    hecho(
      'calificaciones',
      await upsert(
        tx,
        'calificaciones',
        ['id', 'aliado_id', 'producto_id', 'comprador_id', 'puntaje', 'comentario', 'created_at', 'updated_at'],
        calificaciones.map((c) => [
          c.id,
          c.aliadoId,
          c.productoId ?? null,
          c.compradorId,
          c.puntaje,
          c.comentario,
          c.creadoEn,
          c.creadoEn,
        ]),
        ['id'],
      ),
    );

    // Cotizaciones y sus ítems (los ítems no traen id: se reemplazan completos).
    hecho(
      'cotizaciones',
      await upsert(
        tx,
        'cotizaciones',
        [
          'id',
          'codigo',
          'comprador_id',
          'aliado_id',
          'municipio_entrega_id',
          'subtotal',
          'transporte_estimado',
          'total_estimado',
          'estado',
          'pedido_id',
          'notas',
          'vigente_hasta',
          'created_at',
          'updated_at',
        ],
        cotizaciones.map((c) => [
          c.id,
          c.codigo,
          c.compradorId,
          c.aliadoId,
          c.municipioEntregaId,
          c.subtotal,
          c.transporteEstimado,
          c.totalEstimado,
          c.estado,
          c.pedidoId ?? null,
          c.notas ?? null,
          c.vigenteHasta,
          c.creadoEn,
          c.creadoEn,
        ]),
        ['id'],
      ),
    );
    await tx.ejecutar('DELETE FROM cotizacion_items WHERE cotizacion_id = ANY($1::uuid[])', [
      cotizaciones.map((c) => c.id),
    ]);
    hecho(
      'cotizacion_items',
      await upsert(
        tx,
        'cotizacion_items',
        [
          'cotizacion_id',
          'posicion',
          'producto_id',
          'producto_unidad_id',
          'nombre_producto',
          'nombre_unidad',
          'cantidad',
          'precio_unitario',
          'subtotal',
          'created_at',
          'updated_at',
        ],
        cotizaciones.flatMap((c) =>
          c.items.map((it, i) => [
            c.id,
            i + 1,
            it.productoId,
            it.unidadId,
            it.nombreProducto,
            it.nombreUnidad,
            it.cantidad,
            it.precioUnitario,
            it.subtotal,
            c.creadoEn,
            c.creadoEn,
          ]),
        ),
        ['id'],
        'nada',
      ),
    );

    hecho(
      'favoritos',
      await upsert(
        tx,
        'favoritos',
        ['usuario_id', 'producto_id'],
        favoritos.map((f) => [f.usuarioId, f.productoId]),
        ['usuario_id', 'producto_id'],
        'nada',
      ),
    );
    hecho(
      'listas_recurrentes',
      await upsert(
        tx,
        'listas_recurrentes',
        ['id', 'usuario_id', 'nombre'],
        listas.map((l) => [l.id, l.usuarioId, l.nombre]),
        ['id'],
      ),
    );
    await tx.ejecutar('DELETE FROM lista_recurrente_items WHERE lista_id = ANY($1::uuid[])', [listas.map((l) => l.id)]);
    hecho(
      'lista_recurrente_items',
      await upsert(
        tx,
        'lista_recurrente_items',
        ['lista_id', 'posicion', 'producto_id', 'producto_unidad_id', 'cantidad'],
        listas.flatMap((l) => l.items.map((it, i) => [l.id, i + 1, it.productoId, it.unidadId, it.cantidad])),
        ['id'],
        'nada',
      ),
    );

    await cliente.query('COMMIT');
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  } finally {
    cliente.release();
  }
  return resumen;
}
