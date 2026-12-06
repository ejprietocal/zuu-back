import { Injectable } from '@nestjs/common';
import type { TipoFoto } from '../../common/archivos/foto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import {
  imagenCategoria,
  origenImagenCategoria,
  type FuenteImagenCategoria,
} from '../catalogo/domain/imagen-categoria.js';
import type { CategoriaAdminDto } from './dto/admin-respuestas.dto.js';

type FilaCategoriaAdmin = Pick<CategoriaAdminDto, 'id' | 'slug' | 'nombre' | 'icono' | 'orden'> &
  Omit<FuenteImagenCategoria, 'slug'> & {
    imagenTipo: string | null;
    imagenBytes: number | null;
    imagenActualizadaEn: string | null;
  };

/**
 * Sin leer los bytes de la foto: `octet_length` de un `bytea` guardado fuera de línea se responde con el encabezado del valor
 * (no lo descomprime ni lo trae).
 */
const CONSULTA = `
  SELECT c.id, c.slug, c.nombre, c.icono, c.orden, c.imagen AS imagen_enlace,
         ci.version AS imagen_version, ci.tipo AS imagen_tipo, octet_length(ci.datos) AS imagen_bytes,
         ci.actualizado_en AS imagen_actualizada_en
    FROM categorias c
    LEFT JOIN categoria_imagenes ci ON ci.categoria_id = c.id`;

const aDto = ({ imagenEnlace, imagenVersion, ...f }: FilaCategoriaAdmin): CategoriaAdminDto => {
  const fuente = { slug: f.slug, imagenEnlace, imagenVersion };
  const subida = imagenVersion !== null;
  return {
    id: f.id,
    slug: f.slug,
    nombre: f.nombre,
    icono: f.icono,
    orden: f.orden,
    imagen: imagenCategoria(fuente),
    origenImagen: origenImagenCategoria(fuente),
    imagenTipo: subida ? f.imagenTipo : null,
    imagenBytes: subida ? f.imagenBytes : null,
    imagenActualizadaEn: subida ? f.imagenActualizadaEn : null,
  };
};

/** Fotos de portada de las categorías (migración 0010): lectura para el panel y escritura de la foto subida. */
@Injectable()
export class CategoriasAdminRepository {
  constructor(private readonly db: DatabaseService) {}

  async listar(): Promise<CategoriaAdminDto[]> {
    const filas = await this.db.filas<FilaCategoriaAdmin>(`${CONSULTA} ORDER BY c.orden, c.nombre`);
    return filas.map(aDto);
  }

  async buscar(id: string, ejecutor: Consulta = this.db): Promise<CategoriaAdminDto | undefined> {
    const fila = await ejecutor.fila<FilaCategoriaAdmin>(`${CONSULTA} WHERE c.id = $1::uuid`, [id]);
    return fila && aDto(fila);
  }

  /** Bloquea la fila de la categoría hasta el final de la transacción (dos subidas simultáneas quedan en fila). */
  bloquear(tx: Consulta, id: string): Promise<{ id: string; nombre: string } | undefined> {
    return tx.fila<{ id: string; nombre: string }>('SELECT id, nombre FROM categorias WHERE id = $1::uuid FOR UPDATE', [
      id,
    ]);
  }

  /**
   * Guarda o reemplaza la foto subida. La versión sale SIEMPRE de la secuencia (también al reemplazar), así que crece y nunca
   * se repite para la categoría, aunque antes se haya quitado la foto: la URL pública cambia y la caché del navegador no
   * muestra la foto vieja.
   */
  async guardarImagen(tx: Consulta, id: string, tipo: TipoFoto, datos: Buffer, adminId: string): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO categoria_imagenes (categoria_id, tipo, datos, actualizado_por)
       VALUES ($1::uuid, $2, $3, $4::uuid)
       ON CONFLICT (categoria_id) DO UPDATE
          SET tipo = EXCLUDED.tipo,
              datos = EXCLUDED.datos,
              version = EXCLUDED.version,
              actualizado_por = EXCLUDED.actualizado_por,
              actualizado_en = now()`,
      [id, tipo, datos, adminId],
    );
  }

  /** Quita la foto subida y también el enlace: la categoría queda sin foto. Idempotente. */
  async quitarImagen(tx: Consulta, id: string): Promise<void> {
    await tx.ejecutar('DELETE FROM categoria_imagenes WHERE categoria_id = $1::uuid', [id]);
    await tx.ejecutar('UPDATE categorias SET imagen = NULL WHERE id = $1::uuid AND imagen IS NOT NULL', [id]);
  }
}
