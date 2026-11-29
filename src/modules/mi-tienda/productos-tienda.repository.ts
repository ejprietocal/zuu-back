import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import { escaparLike, esUuid } from '../../common/utils/texto.js';
import type { InventarioDto, PrecioVolumenDto, ProductoUnidadDto } from '../productos/dto/producto.dto.js';
import type { UnidadEntrada } from './domain/productos.js';
import type { FilaInventarioDto, ProductoTiendaDto } from './dto/mi-tienda-respuestas.dto.js';

export interface FiltroMisProductos {
  q?: string;
  /** UUID o slug de la categoría. */
  categoria?: string;
  activo?: boolean;
  disponibilidad?: 'disponible' | 'bajo' | 'agotado';
  /** UUID de una sección de la tienda u `otros` (sin sección). */
  seccion?: string;
}

export interface ProductoBloqueado {
  id: string;
  slug: string;
  nombre: string;
  /** Si hoy se muestra en el marketplace (para saber si activarlo es «reactivar» y cuenta contra el límite). */
  activo: boolean;
}

export interface UnidadActual {
  id: string;
  nombre: string;
  abreviatura: string;
}

export interface DatosProducto {
  categoriaId: string;
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  activo: boolean;
  /** Sección de la tienda (`null` = sin sección). `undefined` al actualizar = no cambia. */
  seccionId?: string | null;
  /** Enlace a la foto. Solo al crear (la importación por archivo); al actualizar no se toca. */
  imagen?: string | null;
}

/** Pedido (o cotización) que referencia un producto o una unidad. */
export interface Referencia {
  codigo: string;
  /** `true` si es un pedido en curso (creado, aceptado, confirmado o en reclamación). */
  enCurso: boolean;
}

type FilaProducto = Omit<ProductoTiendaDto, 'unidades'>;

interface FilaUnidad {
  id: string;
  productoId: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  cantidad: number;
  umbralBajo: number;
  inventarioActualizadoEn: string;
}

interface FilaPrecioVolumen extends PrecioVolumenDto {
  productoUnidadId: string;
}

const COLUMNAS = `
  p.id, p.slug, p.aliado_id, p.categoria_id, p.grupo_comparacion, p.nombre, p.marca, p.descripcion, p.imagen,
  p.activo, p.destacado, p.calificacion, p.num_calificaciones, p.created_at AS creado_en, p.updated_at AS actualizado_en,
  p.seccion_id`;

/** Estados en los que un pedido todavía puede afectar a un producto (impiden eliminarlo o quitar una de sus unidades). */
const ESTADOS_EN_CURSO = ['creado', 'aceptado', 'confirmado', 'en_reclamacion'];

/**
 * Disponibilidad de un producto según sus unidades (equivalente en SQL de `disponibilidadDe`): agotado si no queda
 * nada en ninguna; bajo si alguna unidad está agotada o en/bajo su umbral; disponible en los demás casos.
 */
const DISPONIBILIDAD_SQL = `
  CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM producto_unidades u LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
       WHERE u.producto_id = p.id AND COALESCE(i.cantidad, 0) > 0) THEN 'agotado'
    WHEN EXISTS (
      SELECT 1 FROM producto_unidades u LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
       WHERE u.producto_id = p.id AND COALESCE(i.cantidad, 0) <= COALESCE(i.umbral_bajo, 0)) THEN 'bajo'
    ELSE 'disponible'
  END`;

/** Acceso a datos de los productos e inventario de UNA tienda. Todas las consultas filtran por `aliado_id`. */
@Injectable()
export class ProductosTiendaRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── lectura ─────────────

  async listar(
    aliadoId: string,
    filtro: FiltroMisProductos,
    ventana: VentanaPagina,
  ): Promise<{ productos: ProductoTiendaDto[]; total: number }> {
    const parametros: unknown[] = [aliadoId];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = ['p.aliado_id = $1::uuid'];
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', p.nombre, p.marca, p.descripcion))) LIKE '%' || unaccent(lower(${p(escaparLike(filtro.q.trim()))})) || '%' ESCAPE '\\'`,
      );
    }
    if (filtro.categoria) {
      donde.push(
        esUuid(filtro.categoria) ? `p.categoria_id = ${p(filtro.categoria)}::uuid` : `c.slug = ${p(filtro.categoria)}`,
      );
    }
    if (filtro.activo !== undefined) donde.push(`p.activo = ${p(filtro.activo)}`);
    if (filtro.disponibilidad) donde.push(`(${DISPONIBILIDAD_SQL}) = ${p(filtro.disponibilidad)}`);
    if (filtro.seccion === 'otros') donde.push('p.seccion_id IS NULL');
    else if (filtro.seccion) donde.push(`p.seccion_id = ${p(filtro.seccion)}::uuid`);
    const condicion = donde.join(' AND ');
    const desde = 'FROM productos p JOIN categorias c ON c.id = p.categoria_id';

    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${desde} WHERE ${condicion}`,
      parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { productos: [], total };

    const filas = await this.db.filas<FilaProducto>(
      `SELECT ${COLUMNAS} ${desde} WHERE ${condicion}
        ORDER BY unaccent(lower(p.nombre)), p.id
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      parametros,
    );
    return { productos: await this.hidratar(this.db, filas), total };
  }

  /** Por UUID o slug, solo si es de la tienda. Incluye los inactivos. */
  async buscar(
    aliadoId: string,
    idOSlug: string,
    ejecutor: Consulta = this.db,
  ): Promise<ProductoTiendaDto | undefined> {
    const columna = esUuid(idOSlug) ? 'p.id' : 'p.slug';
    const filas = await ejecutor.filas<FilaProducto>(
      `SELECT ${COLUMNAS} FROM productos p WHERE p.aliado_id = $1::uuid AND ${columna} = $2`,
      [aliadoId, idOSlug],
    );
    return (await this.hidratar(ejecutor, filas))[0];
  }

  /** Una fila por unidad de comercialización de la tienda (o solo la unidad indicada). */
  filasInventario(aliadoId: string, unidadId?: string, ejecutor: Consulta = this.db): Promise<FilaInventarioDto[]> {
    return ejecutor
      .filas<Omit<FilaInventarioDto, 'inventario'> & { cantidad: number; umbralBajo: number; actualizadoEn: string }>(
        `SELECT p.id AS producto_id, p.nombre AS producto_nombre, p.activo AS producto_activo, p.categoria_id,
                c.slug AS categoria_slug, p.marca, u.id AS unidad_id, u.nombre AS unidad_nombre, u.abreviatura, u.es_principal,
                COALESCE(i.cantidad, 0) AS cantidad, COALESCE(i.umbral_bajo, 0) AS umbral_bajo,
                COALESCE(i.actualizado_en, u.updated_at) AS actualizado_en
           FROM productos p
           JOIN categorias c ON c.id = p.categoria_id
           JOIN producto_unidades u ON u.producto_id = p.id
           LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
          WHERE p.aliado_id = $1::uuid AND ($2::uuid IS NULL OR u.id = $2::uuid)
          ORDER BY unaccent(lower(p.nombre)), p.id, u.es_principal DESC, u.precio, u.nombre`,
        [aliadoId, unidadId ?? null],
      )
      .then((filas) =>
        filas.map(({ cantidad, umbralBajo, actualizadoEn, ...fila }) => ({
          ...fila,
          inventario: { cantidad, umbralBajo, actualizadoEn },
        })),
      );
  }

  async categoriaExiste(id: string, ejecutor: Consulta = this.db): Promise<boolean> {
    return !!(await ejecutor.fila('SELECT 1 FROM categorias WHERE id = $1::uuid', [id]));
  }

  async seccionEsDeTienda(ejecutor: Consulta, aliadoId: string, seccionId: string): Promise<boolean> {
    return !!(await ejecutor.fila('SELECT 1 FROM catalogo_secciones WHERE id = $1::uuid AND aliado_id = $2::uuid', [
      seccionId,
      aliadoId,
    ]));
  }

  // ───────────── escritura (siempre dentro de una transacción) ─────────────

  /** Lee el producto de la tienda bloqueando su fila hasta el final de la transacción. */
  bloquear(tx: Consulta, aliadoId: string, idOSlug: string): Promise<ProductoBloqueado | undefined> {
    const columna = esUuid(idOSlug) ? 'p.id' : 'p.slug';
    return tx.fila<ProductoBloqueado>(
      `SELECT p.id, p.slug, p.nombre, p.activo FROM productos p WHERE p.aliado_id = $1::uuid AND ${columna} = $2 FOR UPDATE`,
      [aliadoId, idOSlug],
    );
  }

  /**
   * Dueño (usuario) de la tienda. Bloquea la fila de la tienda hasta el COMMIT para que dos altas simultáneas no se
   * salten el límite de publicaciones de la membresía.
   */
  async usuarioDeTienda(tx: Consulta, aliadoId: string): Promise<string | undefined> {
    const fila = await tx.fila<{ usuarioId: string }>('SELECT usuario_id FROM aliados WHERE id = $1::uuid FOR UPDATE', [
      aliadoId,
    ]);
    return fila?.usuarioId;
  }

  async slugDeTienda(tx: Consulta, aliadoId: string): Promise<string> {
    const fila = await tx.fila<{ slug: string }>('SELECT slug FROM aliados WHERE id = $1::uuid', [aliadoId]);
    return fila?.slug ?? 'tienda';
  }

  /** Slugs de productos que podrían chocar con `base` (`base`, `base-2`, `base-3`…). */
  async slugsConPrefijo(tx: Consulta, base: string): Promise<Set<string>> {
    const filas = await tx.filas<{ slug: string }>(
      `SELECT slug FROM productos WHERE slug = $1 OR slug LIKE $2 ESCAPE '\\'`,
      [base, `${escaparLike(base)}-%`],
    );
    return new Set(filas.map((f) => f.slug));
  }

  async insertarProducto(tx: Consulta, aliadoId: string, slug: string, d: DatosProducto): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO productos (slug, aliado_id, categoria_id, grupo_comparacion, nombre, marca, descripcion, activo, seccion_id,
                             imagen)
       VALUES ($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9::uuid, $10) RETURNING id`,
      [
        slug,
        aliadoId,
        d.categoriaId,
        d.grupoComparacion,
        d.nombre,
        d.marca,
        d.descripcion,
        d.activo,
        d.seccionId ?? null,
        d.imagen ?? null,
      ],
    );
    if (!fila) throw new Error('El INSERT de producto no devolvió id.');
    return fila.id;
  }

  async actualizarProducto(tx: Consulta, productoId: string, d: DatosProducto): Promise<void> {
    await tx.ejecutar(
      `UPDATE productos
          SET categoria_id = $2::uuid, grupo_comparacion = $3, nombre = $4, marca = $5, descripcion = $6, activo = $7,
              seccion_id = CASE WHEN $8::boolean THEN $9::uuid ELSE seccion_id END,
              updated_at = now()
        WHERE id = $1::uuid`,
      [
        productoId,
        d.categoriaId,
        d.grupoComparacion,
        d.nombre,
        d.marca,
        d.descripcion,
        d.activo,
        d.seccionId !== undefined,
        d.seccionId ?? null,
      ],
    );
  }

  /** Marca el producto como modificado ahora (p. ej. al cambiar su inventario). */
  async tocarProducto(tx: Consulta, productoId: string): Promise<void> {
    await tx.ejecutar('UPDATE productos SET updated_at = now() WHERE id = $1::uuid', [productoId]);
  }

  async cambiarActivo(tx: Consulta, productoId: string, activo: boolean): Promise<void> {
    await tx.ejecutar('UPDATE productos SET activo = $2, updated_at = now() WHERE id = $1::uuid', [productoId, activo]);
  }

  async eliminarProducto(tx: Consulta, productoId: string): Promise<void> {
    // Unidades, precios por volumen, inventario, favoritos y listas se van en cascada; las calificaciones quedan sin producto.
    await tx.ejecutar('DELETE FROM productos WHERE id = $1::uuid', [productoId]);
  }

  unidadesActuales(tx: Consulta, productoId: string): Promise<UnidadActual[]> {
    return tx.filas<UnidadActual>(
      'SELECT id, nombre, abreviatura FROM producto_unidades WHERE producto_id = $1::uuid ORDER BY es_principal DESC, precio, nombre',
      [productoId],
    );
  }

  async insertarUnidad(tx: Consulta, productoId: string, u: UnidadEntrada): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO producto_unidades (producto_id, nombre, abreviatura, precio, es_principal)
       VALUES ($1::uuid, $2, $3, $4, $5) RETURNING id`,
      [productoId, u.nombre, u.abreviatura, u.precio, u.esPrincipal],
    );
    if (!fila) throw new Error('El INSERT de unidad no devolvió id.');
    return fila.id;
  }

  /**
   * Libera a las unidades que se conservan de su abreviatura y de la marca «principal» para poder reasignarlas sin
   * chocar con `UNIQUE (producto_id, abreviatura)` ni con el índice de una sola unidad principal (p. ej. al intercambiar
   * las abreviaturas de dos unidades o al cambiar cuál es la principal).
   */
  async aparcarUnidades(tx: Consulta, unidadIds: string[]): Promise<void> {
    if (!unidadIds.length) return;
    await tx.ejecutar(
      `UPDATE producto_unidades SET es_principal = false, abreviatura = 'pendiente-' || id::text WHERE id = ANY($1::uuid[])`,
      [unidadIds],
    );
  }

  async actualizarUnidad(tx: Consulta, unidadId: string, u: UnidadEntrada): Promise<void> {
    await tx.ejecutar(
      `UPDATE producto_unidades SET nombre = $2, abreviatura = $3, precio = $4, es_principal = $5 WHERE id = $1::uuid`,
      [unidadId, u.nombre, u.abreviatura, u.precio, u.esPrincipal],
    );
  }

  async eliminarUnidades(tx: Consulta, unidadIds: string[]): Promise<void> {
    if (!unidadIds.length) return;
    await tx.ejecutar('DELETE FROM producto_unidades WHERE id = ANY($1::uuid[])', [unidadIds]);
  }

  /** Reemplaza los precios por volumen de la unidad por los dados. */
  async reemplazarTramos(tx: Consulta, unidadId: string, tramos: UnidadEntrada['preciosVolumen']): Promise<void> {
    await tx.ejecutar('DELETE FROM producto_precios_volumen WHERE producto_unidad_id = $1::uuid', [unidadId]);
    if (!tramos.length) return;
    await tx.ejecutar(
      `INSERT INTO producto_precios_volumen (producto_unidad_id, cantidad_minima, precio)
       SELECT $1::uuid, t.cantidad_minima, t.precio FROM unnest($2::int[], $3::numeric[]) AS t(cantidad_minima, precio)`,
      [unidadId, tramos.map((t) => t.cantidadMinima), tramos.map((t) => t.precio)],
    );
  }

  /**
   * Fija la cantidad (y el umbral, si se indica) de la unidad. `actualizado_en` (la fecha que ve el comprador como señal
   * de confianza) solo se renueva cuando cambia la cantidad; una unidad sin inventario previo lo crea con la fecha de hoy.
   */
  async fijarInventario(tx: Consulta, unidadId: string, cantidad: number, umbralBajo: number | null): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO inventarios (producto_unidad_id, cantidad, umbral_bajo) VALUES ($1::uuid, $2::int, COALESCE($3::int, 0))
       ON CONFLICT (producto_unidad_id) DO UPDATE
         SET cantidad = EXCLUDED.cantidad,
             umbral_bajo = COALESCE($3::int, inventarios.umbral_bajo),
             actualizado_en = CASE WHEN inventarios.cantidad IS DISTINCT FROM EXCLUDED.cantidad
                                   THEN now() ELSE inventarios.actualizado_en END`,
      [unidadId, cantidad, umbralBajo],
    );
  }

  // ───────────── referencias (historial que impide borrar) ─────────────

  /** Un pedido que incluye el producto (o la unidad), prefiriendo los que siguen en curso. */
  async pedidoQueUsa(tx: Consulta, productoId: string, unidadId?: string): Promise<Referencia | undefined> {
    const fila = await tx.fila<{ codigo: string; estado: string }>(
      `SELECT pe.codigo, pe.estado
         FROM pedido_items it JOIN pedidos pe ON pe.id = it.pedido_id
        WHERE it.producto_id = $1::uuid AND ($2::uuid IS NULL OR it.producto_unidad_id = $2::uuid)
        ORDER BY (pe.estado = ANY($3::text[])) DESC, pe.created_at DESC
        LIMIT 1`,
      [productoId, unidadId ?? null, ESTADOS_EN_CURSO],
    );
    return fila && { codigo: fila.codigo, enCurso: ESTADOS_EN_CURSO.includes(fila.estado) };
  }

  /** Una cotización que incluye el producto (o la unidad). */
  async cotizacionQueUsa(tx: Consulta, productoId: string, unidadId?: string): Promise<Referencia | undefined> {
    const fila = await tx.fila<{ codigo: string }>(
      `SELECT c.codigo
         FROM cotizacion_items it JOIN cotizaciones c ON c.id = it.cotizacion_id
        WHERE it.producto_id = $1::uuid AND ($2::uuid IS NULL OR it.producto_unidad_id = $2::uuid)
        ORDER BY c.created_at DESC
        LIMIT 1`,
      [productoId, unidadId ?? null],
    );
    return fila && { codigo: fila.codigo, enCurso: false };
  }

  // ───────────── mapeo ─────────────

  /** Carga en dos consultas (no una por producto) las unidades, sus precios por volumen y su inventario. */
  private async hidratar(ejecutor: Consulta, filas: FilaProducto[]): Promise<ProductoTiendaDto[]> {
    if (!filas.length) return [];
    const ids = filas.map((f) => f.id);
    const [unidades, precios] = await Promise.all([
      ejecutor.filas<FilaUnidad>(
        `SELECT u.id, u.producto_id, u.nombre, u.abreviatura, u.precio, u.es_principal,
                COALESCE(i.cantidad, 0) AS cantidad, COALESCE(i.umbral_bajo, 0) AS umbral_bajo,
                COALESCE(i.actualizado_en, u.updated_at) AS inventario_actualizado_en
           FROM producto_unidades u
           LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
          WHERE u.producto_id = ANY($1::uuid[])
          ORDER BY u.es_principal DESC, u.precio, u.nombre`,
        [ids],
      ),
      ejecutor.filas<FilaPrecioVolumen>(
        `SELECT pv.id, pv.producto_unidad_id, pv.cantidad_minima, pv.precio
           FROM producto_precios_volumen pv
           JOIN producto_unidades u ON u.id = pv.producto_unidad_id
          WHERE u.producto_id = ANY($1::uuid[])
          ORDER BY pv.cantidad_minima`,
        [ids],
      ),
    ]);

    return filas.map((producto) => ({
      ...producto,
      unidades: unidades
        .filter((u) => u.productoId === producto.id)
        .map((u): ProductoUnidadDto => {
          const inventario: InventarioDto = {
            cantidad: u.cantidad,
            umbralBajo: u.umbralBajo,
            actualizadoEn: u.inventarioActualizadoEn,
          };
          return {
            id: u.id,
            nombre: u.nombre,
            abreviatura: u.abreviatura,
            precio: u.precio,
            esPrincipal: u.esPrincipal,
            preciosVolumen: precios
              .filter((v) => v.productoUnidadId === u.id)
              .map((v): PrecioVolumenDto => ({ id: v.id, cantidadMinima: v.cantidadMinima, precio: v.precio })),
            inventario,
          };
        }),
    }));
  }
}
