/**
 * Cómo se SIRVEN las fotos subidas a la API (foto de cada categoría, fondo de cada diapositiva de la portada…). La URL pública
 * lleva la versión de la foto (`?v={version}`, de una secuencia de la base que nunca se repite), así que la respuesta se
 * cachea un año sin revalidar; el ETag es esa misma versión y con `If-None-Match` se responde `304` sin leer los bytes.
 */
import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';

/**
 * Cabeceras de toda foto servida. `Cross-Origin-Resource-Policy: cross-origin` reemplaza el `same-origin` que pone helmet: el
 * front vive en otro subdominio y, sin esto, el navegador bloquea la imagen.
 */
export const CABECERAS_FOTO = {
  'Cache-Control': 'public, max-age=31536000, immutable',
  'Cross-Origin-Resource-Policy': 'cross-origin',
} as const;

/** ETag fuerte de una versión de la foto: `"v3"`. */
export const etagDeVersion = (version: number): string => `"v${version}"`;

/** Versiones que el cliente dice tener en `If-None-Match` (`"v3"`, `W/"v3"`, listas separadas por comas o `*`). */
export interface VersionesConocidas {
  /** `If-None-Match: *` (cualquier versión sirve). */
  todas: boolean;
  versiones: number[];
}

const ETAG_VERSION = /^(?:W\/)?"v(\d{1,9})"$/;

export function versionesConocidas(ifNoneMatch: string | undefined): VersionesConocidas {
  const partes = (ifNoneMatch ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const versiones = partes.flatMap((p) => {
    const m = ETAG_VERSION.exec(p);
    return m ? [Number(m[1])] : [];
  });
  return { todas: partes.includes('*'), versiones };
}

/** `true` si el cliente ya tiene esta versión en caché: se responde `304` sin enviar los bytes. */
export const clienteTieneVersion = (conocidas: VersionesConocidas, version: number): boolean =>
  conocidas.todas || conocidas.versiones.includes(version);

/** Foto subida leída de la base. `datos` es `null` cuando el cliente ya tiene esa versión (no se leyeron los bytes). */
export interface FotoGuardada {
  tipo: string;
  version: number;
  datos: Buffer | null;
}

/** Responde la foto: cabeceras de caché y ETag, y `304` sin cuerpo si el cliente ya tiene la versión; si no, los bytes. */
export function responderFoto(res: Response, foto: FotoGuardada, conocidas: VersionesConocidas): void {
  res.set({ ...CABECERAS_FOTO, ETag: etagDeVersion(foto.version) });
  if (clienteTieneVersion(conocidas, foto.version) || !foto.datos) {
    res.status(HttpStatus.NOT_MODIFIED).end();
    return;
  }
  res.status(HttpStatus.OK).type(foto.tipo).send(foto.datos);
}
