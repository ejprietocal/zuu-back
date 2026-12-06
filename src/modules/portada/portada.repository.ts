import { Injectable } from '@nestjs/common';
import type { TipoFoto } from '../../common/archivos/foto.js';
import type { FotoGuardada, VersionesConocidas } from '../../common/archivos/servir-foto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { imagenSlide, origenImagenSlide, type FuenteImagenSlide } from './domain/imagen-slide.js';
import type { ContenidoSlide } from './domain/slide.js';
import type { SlideAdminDto, SlidePublicoDto } from './dto/portada-respuestas.dto.js';

/** Configuración del carrusel (la fila única de `portada_config`). */
export interface ConfigPortada {
  intervaloSegundos: number;
  autoplay: boolean;
}

/** Valores por defecto de la 0011 (por si la fila de configuración no existiera). */
const CONFIG_POR_DEFECTO: ConfigPortada = { intervaloSegundos: 6, autoplay: true };

type FilaSlidePublico = Omit<SlidePublicoDto, 'imagen'> & Omit<FuenteImagenSlide, 'id'>;
type FilaSlideAdmin = Omit<SlideAdminDto, 'imagen' | 'origenImagen'> & Omit<FuenteImagenSlide, 'id'>;

/**
 * Sin leer los bytes de la foto: `octet_length` de un `bytea` guardado fuera de línea se responde con el encabezado del valor
 * (no lo trae). La portada pública ni siquiera lo pide.
 */
const CONSULTA_ADMIN = `
  SELECT s.id, s.titulo, s.titulo_destacado, s.descripcion, s.texto_boton, s.enlace_boton, s.imagen AS imagen_enlace,
         s.orden, s.activo, s.created_at AS creado_en, s.updated_at AS actualizado_en,
         i.version AS imagen_version, i.tipo AS imagen_tipo, octet_length(i.datos) AS imagen_bytes,
         i.actualizado_en AS imagen_actualizada_en
    FROM portada_slides s
    LEFT JOIN portada_slide_imagenes i ON i.slide_id = s.id`;

const aPublico = ({ imagenEnlace, imagenVersion, ...s }: FilaSlidePublico): SlidePublicoDto => ({
  id: s.id,
  titulo: s.titulo,
  tituloDestacado: s.tituloDestacado,
  descripcion: s.descripcion,
  textoBoton: s.textoBoton,
  enlaceBoton: s.enlaceBoton,
  imagen: imagenSlide({ id: s.id, imagenEnlace, imagenVersion }),
});

const aAdmin = ({ imagenEnlace, imagenVersion, ...s }: FilaSlideAdmin): SlideAdminDto => {
  const fuente = { id: s.id, imagenEnlace, imagenVersion };
  const subida = imagenVersion !== null;
  return {
    id: s.id,
    titulo: s.titulo,
    tituloDestacado: s.tituloDestacado,
    descripcion: s.descripcion,
    textoBoton: s.textoBoton,
    enlaceBoton: s.enlaceBoton,
    imagen: imagenSlide(fuente),
    orden: s.orden,
    activo: s.activo,
    origenImagen: origenImagenSlide(fuente),
    imagenTipo: subida ? s.imagenTipo : null,
    imagenBytes: subida ? s.imagenBytes : null,
    imagenActualizadaEn: subida ? s.imagenActualizadaEn : null,
    creadoEn: s.creadoEn,
    actualizadoEn: s.actualizadoEn,
  };
};

/** Carrusel de la portada (migración 0011): configuración, diapositivas y fotos subidas. */
@Injectable()
export class PortadaRepository {
  constructor(private readonly db: DatabaseService) {}

  async config(ejecutor: Consulta = this.db): Promise<ConfigPortada> {
    const fila = await ejecutor.fila<ConfigPortada>(
      'SELECT intervalo_segundos, autoplay FROM portada_config WHERE id = 1',
    );
    return fila ?? { ...CONFIG_POR_DEFECTO };
  }

  /** Las diapositivas ACTIVAS en orden, para el público. Solo se lee la VERSIÓN de la foto subida, nunca sus bytes. */
  async slidesPublicos(): Promise<SlidePublicoDto[]> {
    const filas = await this.db.filas<FilaSlidePublico>(
      `SELECT s.id, s.titulo, s.titulo_destacado, s.descripcion, s.texto_boton, s.enlace_boton,
              s.imagen AS imagen_enlace, i.version AS imagen_version
         FROM portada_slides s
         LEFT JOIN portada_slide_imagenes i ON i.slide_id = s.id
        WHERE s.activo
        ORDER BY s.orden`,
    );
    return filas.map(aPublico);
  }

  /** TODAS las diapositivas (activas e inactivas) en orden, para el administrador. */
  async slidesAdmin(ejecutor: Consulta = this.db): Promise<SlideAdminDto[]> {
    const filas = await ejecutor.filas<FilaSlideAdmin>(`${CONSULTA_ADMIN} ORDER BY s.orden`);
    return filas.map(aAdmin);
  }

  async slideAdmin(id: string, ejecutor: Consulta = this.db): Promise<SlideAdminDto | undefined> {
    const fila = await ejecutor.fila<FilaSlideAdmin>(`${CONSULTA_ADMIN} WHERE s.id = $1::uuid`, [id]);
    return fila && aAdmin(fila);
  }

  /**
   * Bloquea la fila de configuración hasta el final de la transacción: crear, borrar y reordenar diapositivas quedan en fila
   * (el máximo de 10 y el orden 1..n no se rompen con peticiones simultáneas). Si la fila no existiera, la recrea.
   */
  async bloquearPortada(tx: Consulta): Promise<void> {
    await tx.ejecutar('INSERT INTO portada_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING');
    await tx.ejecutar('SELECT 1 FROM portada_config WHERE id = 1 FOR UPDATE');
  }

  /** Bloquea la diapositiva hasta el final de la transacción y devuelve su contenido (o `undefined` si no existe). */
  bloquearSlide(tx: Consulta, id: string): Promise<ContenidoSlide | undefined> {
    return tx.fila<ContenidoSlide>(
      `SELECT titulo, titulo_destacado, descripcion, texto_boton, enlace_boton, activo
         FROM portada_slides WHERE id = $1::uuid FOR UPDATE`,
      [id],
    );
  }

  async guardarConfig(tx: Consulta, cambios: Partial<ConfigPortada>): Promise<void> {
    await tx.ejecutar(
      `UPDATE portada_config
          SET intervalo_segundos = COALESCE($1::smallint, intervalo_segundos),
              autoplay = COALESCE($2::boolean, autoplay),
              actualizado_en = now()
        WHERE id = 1`,
      [cambios.intervaloSegundos ?? null, cambios.autoplay ?? null],
    );
  }

  async contar(tx: Consulta): Promise<number> {
    const fila = await tx.fila<{ n: number }>('SELECT count(*)::int AS n FROM portada_slides');
    return fila?.n ?? 0;
  }

  async ids(tx: Consulta): Promise<string[]> {
    return (await tx.filas<{ id: string }>('SELECT id FROM portada_slides ORDER BY orden')).map((f) => f.id);
  }

  /** Crea la diapositiva AL FINAL (`orden` = último + 1). Devuelve su id. */
  async crear(tx: Consulta, s: ContenidoSlide): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO portada_slides (orden, titulo, titulo_destacado, descripcion, texto_boton, enlace_boton, activo)
       SELECT COALESCE(max(orden), 0) + 1, $1, $2, $3, $4, $5, $6 FROM portada_slides
       RETURNING id`,
      [s.titulo, s.tituloDestacado, s.descripcion, s.textoBoton, s.enlaceBoton, s.activo],
    );
    return fila!.id;
  }

  async actualizar(tx: Consulta, id: string, s: ContenidoSlide): Promise<void> {
    await tx.ejecutar(
      `UPDATE portada_slides
          SET titulo = $2, titulo_destacado = $3, descripcion = $4, texto_boton = $5, enlace_boton = $6, activo = $7
        WHERE id = $1::uuid`,
      [id, s.titulo, s.tituloDestacado, s.descripcion, s.textoBoton, s.enlaceBoton, s.activo],
    );
  }

  /** Borra la diapositiva (y su foto subida, por CASCADE). `false` si no existía. */
  async eliminar(tx: Consulta, id: string): Promise<boolean> {
    return (await tx.ejecutar('DELETE FROM portada_slides WHERE id = $1::uuid', [id])) > 0;
  }

  /**
   * Vuelve a numerar `orden` 1..n sin huecos, conservando el orden relativo. Una sola sentencia: el UNIQUE de `orden` es
   * DEFERRABLE y se comprueba al final de la sentencia, no fila por fila.
   */
  async compactar(tx: Consulta): Promise<void> {
    await tx.ejecutar(
      `UPDATE portada_slides s
          SET orden = n.nuevo
         FROM (SELECT id, row_number() OVER (ORDER BY orden, id) AS nuevo FROM portada_slides) AS n
        WHERE s.id = n.id
          AND s.orden <> n.nuevo`,
    );
  }

  /** Pone `orden` = posición en `ids` (1..n). Una sola sentencia (ver `compactar`). `ids` ya validada contra las existentes. */
  async reordenar(tx: Consulta, ids: readonly string[]): Promise<void> {
    await tx.ejecutar(
      `UPDATE portada_slides s
          SET orden = v.posicion
         FROM unnest($1::uuid[]) WITH ORDINALITY AS v(id, posicion)
        WHERE s.id = v.id
          AND s.orden <> v.posicion`,
      [ids],
    );
  }

  /**
   * Guarda o reemplaza la foto subida. La versión sale SIEMPRE de la secuencia (también al reemplazar), así que crece y nunca
   * se repite: la URL pública cambia y la caché del navegador no muestra la foto vieja.
   */
  async guardarImagen(tx: Consulta, id: string, tipo: TipoFoto, datos: Buffer, adminId: string): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO portada_slide_imagenes (slide_id, tipo, datos, actualizado_por)
       VALUES ($1::uuid, $2, $3, $4::uuid)
       ON CONFLICT (slide_id) DO UPDATE
          SET tipo = EXCLUDED.tipo,
              datos = EXCLUDED.datos,
              version = EXCLUDED.version,
              actualizado_por = EXCLUDED.actualizado_por,
              actualizado_en = now()`,
      [id, tipo, datos, adminId],
    );
  }

  /** Quita la foto subida y también el enlace: la diapositiva queda sin foto. Idempotente. */
  async quitarImagen(tx: Consulta, id: string): Promise<void> {
    await tx.ejecutar('DELETE FROM portada_slide_imagenes WHERE slide_id = $1::uuid', [id]);
    await tx.ejecutar('UPDATE portada_slides SET imagen = NULL WHERE id = $1::uuid AND imagen IS NOT NULL', [id]);
  }

  /**
   * Foto subida de la diapositiva `id` (activa o no): `undefined` si la diapositiva no existe, `null` si no tiene foto subida.
   * Los bytes solo se leen si el cliente no tiene ya esa versión (`If-None-Match`), en la misma consulta.
   */
  async imagenSubida(id: string, conocidas: VersionesConocidas): Promise<FotoGuardada | null | undefined> {
    const fila = await this.db.fila<{ tipo: string | null; version: number | null; datos: Buffer | null }>(
      `SELECT i.tipo, i.version,
              CASE WHEN $2::boolean OR i.version = ANY ($3::int[]) THEN NULL ELSE i.datos END AS datos
         FROM portada_slides s
         LEFT JOIN portada_slide_imagenes i ON i.slide_id = s.id
        WHERE s.id = $1::uuid`,
      [id, conocidas.todas, conocidas.versiones],
    );
    if (!fila) return undefined;
    if (fila.version === null || fila.tipo === null) return null;
    return { tipo: fila.tipo, version: fila.version, datos: fila.datos };
  }
}
