import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { imagenCategoria, type FuenteImagenCategoria, type VersionesConocidas } from './domain/imagen-categoria.js';
import type { CategoriaDto, DepartamentoDto, MunicipioDetalleDto } from './dto/catalogo.dto.js';

type FilaCategoria = Omit<CategoriaDto, 'imagen'> & Omit<FuenteImagenCategoria, 'slug'>;

/** Foto subida de una categoría. `datos` es `null` cuando el cliente ya tiene esa versión (no se leen los bytes). */
export interface ImagenSubida {
  tipo: string;
  version: number;
  datos: Buffer | null;
}

@Injectable()
export class CatalogoRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Las categorías con su foto. Solo se lee la VERSIÓN de la foto subida, nunca sus bytes (`datos`): el listado es liviano. */
  async categorias(): Promise<CategoriaDto[]> {
    const filas = await this.db.filas<FilaCategoria>(
      `SELECT c.id, c.slug, c.nombre, c.descripcion, c.icono, c.imagen AS imagen_enlace, ci.version AS imagen_version
         FROM categorias c
         LEFT JOIN categoria_imagenes ci ON ci.categoria_id = c.id
        ORDER BY c.orden, c.nombre`,
    );
    return filas.map(({ imagenEnlace, imagenVersion, ...c }) => ({
      ...c,
      imagen: imagenCategoria({ slug: c.slug, imagenEnlace, imagenVersion }),
    }));
  }

  /**
   * Foto subida de la categoría `slug`: `undefined` si la categoría no existe, `null` si no tiene foto subida. Los bytes solo se
   * leen si el cliente no tiene ya esa versión (`If-None-Match`), en la misma consulta (sin carrera entre versión y bytes).
   */
  async imagenSubida(slug: string, conocidas: VersionesConocidas): Promise<ImagenSubida | null | undefined> {
    const fila = await this.db.fila<{ tipo: string | null; version: number | null; datos: Buffer | null }>(
      `SELECT ci.tipo, ci.version,
              CASE WHEN $2::boolean OR ci.version = ANY ($3::int[]) THEN NULL ELSE ci.datos END AS datos
         FROM categorias c
         LEFT JOIN categoria_imagenes ci ON ci.categoria_id = c.id
        WHERE c.slug = $1`,
      [slug, conocidas.todas, conocidas.versiones],
    );
    if (!fila) return undefined;
    if (fila.version === null || fila.tipo === null) return null;
    return { tipo: fila.tipo, version: fila.version, datos: fila.datos };
  }

  departamentos(): Promise<DepartamentoDto[]> {
    return this.db.filas<DepartamentoDto>('SELECT id, nombre, codigo_dane FROM departamentos ORDER BY nombre');
  }

  async existeMunicipio(id: string): Promise<boolean> {
    const fila = await this.db.fila('SELECT 1 FROM municipios WHERE id = $1::uuid', [id]);
    return !!fila;
  }

  municipios(departamentoId?: string): Promise<MunicipioDetalleDto[]> {
    return this.db.filas<MunicipioDetalleDto>(
      `SELECT m.id, m.departamento_id, m.nombre, m.codigo_dane, m.lat, m.lng, d.nombre AS departamento_nombre
         FROM municipios m
         JOIN departamentos d ON d.id = m.departamento_id
        WHERE ($1::uuid IS NULL OR m.departamento_id = $1::uuid)
        ORDER BY d.nombre, m.nombre`,
      [departamentoId ?? null],
    );
  }
}
