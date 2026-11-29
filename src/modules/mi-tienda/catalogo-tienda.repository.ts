import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { CategoriaImportable } from './domain/catalogo.js';
import type { FilaCatalogoExportadaDto, SeccionCatalogoDto } from './dto/catalogo.dto.js';

export interface SeccionBasica {
  id: string;
  nombre: string;
  orden: number;
}

/** Producto de la tienda con su unidad principal (para detectar repetidos al importar). */
export interface ProductoExistente {
  nombre: string;
  abreviatura: string;
}

/** Secciones del catálogo de UNA tienda. Todas las consultas filtran por `aliado_id`. */
@Injectable()
export class CatalogoTiendaRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── secciones ─────────────

  /** Secciones de la tienda en orden de vitrina, con cuántos productos tiene cada una. */
  secciones(aliadoId: string, ejecutor: Consulta = this.db): Promise<SeccionCatalogoDto[]> {
    return ejecutor.filas<SeccionCatalogoDto>(
      `SELECT s.id, s.nombre, s.orden, s.created_at AS creado_en, s.updated_at AS actualizado_en,
              count(p.id)::int AS productos, (count(p.id) FILTER (WHERE p.activo))::int AS activos
         FROM catalogo_secciones s
         LEFT JOIN productos p ON p.seccion_id = s.id
        WHERE s.aliado_id = $1::uuid
        GROUP BY s.id
        ORDER BY s.orden, lower(s.nombre), s.id`,
      [aliadoId],
    );
  }

  async seccion(aliadoId: string, id: string, ejecutor: Consulta = this.db): Promise<SeccionCatalogoDto | undefined> {
    return (await this.secciones(aliadoId, ejecutor)).find((s) => s.id === id);
  }

  /** Bloquea la fila de la tienda hasta el COMMIT: crear, ordenar o importar en paralelo no se salta el máximo ni el orden. */
  async bloquearTienda(tx: Consulta, aliadoId: string): Promise<void> {
    await tx.ejecutar('SELECT 1 FROM aliados WHERE id = $1::uuid FOR UPDATE', [aliadoId]);
  }

  seccionesBasicas(tx: Consulta, aliadoId: string): Promise<SeccionBasica[]> {
    return tx.filas<SeccionBasica>(
      'SELECT id, nombre, orden FROM catalogo_secciones WHERE aliado_id = $1::uuid ORDER BY orden, lower(nombre), id',
      [aliadoId],
    );
  }

  /** Crea la sección al final del orden y devuelve su id. */
  async insertarSeccion(tx: Consulta, aliadoId: string, nombre: string): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO catalogo_secciones (aliado_id, nombre, orden)
       SELECT $1::uuid, $2, COALESCE(max(orden), 0) + 1 FROM catalogo_secciones WHERE aliado_id = $1::uuid
       RETURNING id`,
      [aliadoId, nombre],
    );
    if (!fila) throw new Error('El INSERT de sección no devolvió id.');
    return fila.id;
  }

  async renombrarSeccion(tx: Consulta, aliadoId: string, id: string, nombre: string): Promise<void> {
    await tx.ejecutar('UPDATE catalogo_secciones SET nombre = $3 WHERE aliado_id = $1::uuid AND id = $2::uuid', [
      aliadoId,
      id,
      nombre,
    ]);
  }

  /** Borra la sección; sus productos quedan sin sección por la FK (`ON DELETE SET NULL`). */
  async eliminarSeccion(tx: Consulta, aliadoId: string, id: string): Promise<number> {
    return tx.ejecutar('DELETE FROM catalogo_secciones WHERE aliado_id = $1::uuid AND id = $2::uuid', [aliadoId, id]);
  }

  /** Fija `orden` = posición (desde 1) de cada id en la lista. */
  async ordenar(tx: Consulta, aliadoId: string, ids: readonly string[]): Promise<void> {
    await tx.ejecutar(
      `UPDATE catalogo_secciones s SET orden = o.posicion
         FROM unnest($2::uuid[]) WITH ORDINALITY AS o(id, posicion)
        WHERE s.aliado_id = $1::uuid AND s.id = o.id AND s.orden IS DISTINCT FROM o.posicion`,
      [aliadoId, ids],
    );
  }

  // ───────────── productos ─────────────

  /** Cuántos de esos productos son de la tienda (para exigir que todos lo sean). */
  async contarProductosDeTienda(tx: Consulta, aliadoId: string, ids: readonly string[]): Promise<number> {
    const fila = await tx.fila<{ n: number }>(
      'SELECT count(*)::int AS n FROM productos WHERE aliado_id = $1::uuid AND id = ANY($2::uuid[])',
      [aliadoId, ids],
    );
    return fila?.n ?? 0;
  }

  /** Mueve los productos a la sección (o los deja sin sección con `null`). */
  async asignar(tx: Consulta, aliadoId: string, seccionId: string | null, ids: readonly string[]): Promise<number> {
    return tx.ejecutar(
      `UPDATE productos SET seccion_id = $2::uuid, updated_at = now()
        WHERE aliado_id = $1::uuid AND id = ANY($3::uuid[]) AND seccion_id IS DISTINCT FROM $2::uuid`,
      [aliadoId, seccionId, ids],
    );
  }

  async categorias(ejecutor: Consulta = this.db): Promise<CategoriaImportable[]> {
    return ejecutor.filas<CategoriaImportable>('SELECT id, slug, nombre FROM categorias ORDER BY orden, nombre');
  }

  /** Nombre y abreviatura de la unidad principal de cada producto de la tienda. */
  existentes(tx: Consulta, aliadoId: string): Promise<ProductoExistente[]> {
    return tx.filas<ProductoExistente>(
      `SELECT p.nombre, COALESCE(u.abreviatura, '') AS abreviatura
         FROM productos p
         LEFT JOIN producto_unidades u ON u.producto_id = p.id AND u.es_principal
        WHERE p.aliado_id = $1::uuid`,
      [aliadoId],
    );
  }

  /** Todo el catálogo de la tienda para exportarlo: una fila por producto con su unidad principal. */
  exportar(aliadoId: string): Promise<FilaCatalogoExportadaDto[]> {
    return this.db.filas<FilaCatalogoExportadaDto>(
      `SELECT p.nombre, c.nombre AS categoria, COALESCE(s.nombre, '') AS seccion,
              COALESCE(u.nombre, '') AS unidad, COALESCE(u.abreviatura, '') AS abreviatura, COALESCE(u.precio, 0) AS precio,
              COALESCE(i.cantidad, 0) AS existencias, p.marca, p.descripcion, p.imagen, p.activo,
              (SELECT count(*)::int FROM producto_unidades x WHERE x.producto_id = p.id) AS unidades
         FROM productos p
         JOIN categorias c ON c.id = p.categoria_id
         LEFT JOIN catalogo_secciones s ON s.id = p.seccion_id
         LEFT JOIN producto_unidades u ON u.producto_id = p.id AND u.es_principal
         LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
        WHERE p.aliado_id = $1::uuid
        ORDER BY s.orden NULLS LAST, lower(s.nombre) NULLS LAST, unaccent(lower(p.nombre)), p.id`,
      [aliadoId],
    );
  }
}
