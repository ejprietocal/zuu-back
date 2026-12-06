/**
 * Fotos que se SUBEN a la API (hoy, solo la foto de portada de cada categoría, que sube el administrador). Funciones puras.
 *
 * El tipo se decide por los BYTES del archivo (su firma o «números mágicos»), nunca por el `Content-Type`, el nombre ni la
 * extensión que manda el cliente: un `.txt` renombrado a `.jpg` se rechaza y una foto con un tipo mal declarado se acepta con
 * su tipo real. Ese tipo real es el que se guarda y con el que después se sirve la foto. No se aceptan SVG (pueden llevar
 * scripts) ni otros formatos.
 */

export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TipoFoto = (typeof TIPOS_FOTO)[number];

/** Peso máximo de una foto: 2 MB (2 * 1024 * 1024 bytes). La base impone el mismo límite con un CHECK. */
export const MAX_BYTES_FOTO = 2 * 1024 * 1024;

/** Textos de `detalles.archivo` (contrato con el front). */
export const MENSAJES_FOTO = {
  falta: 'Falta la foto',
  tipo: 'Sube una foto JPG, PNG o WebP',
  peso: 'La foto pesa más de 2 MB',
  /** Llegó más de un archivo (o en otro campo del formulario). */
  unaSola: 'Sube una sola foto, en el campo archivo',
} as const;

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** `RIFF` <tamaño de 4 bytes> `WEBP` y el primer fragmento: `VP8 ` (con pérdida), `VP8L` (sin pérdida) o `VP8X` (extendido). */
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
const VP8 = [0x56, 0x50, 0x38];
const VARIANTES_VP8 = [0x20, 0x4c, 0x58];

const tieneEn = (bytes: Uint8Array, firma: readonly number[], desde = 0): boolean =>
  bytes.length >= desde + firma.length && firma.every((b, i) => bytes[desde + i] === b);

/** Tipo de imagen según la firma de sus primeros bytes, o `undefined` si no es JPEG, PNG ni WebP. */
export function tipoDeFoto(bytes: Uint8Array): TipoFoto | undefined {
  if (tieneEn(bytes, JPEG)) return 'image/jpeg';
  if (tieneEn(bytes, PNG)) return 'image/png';
  if (tieneEn(bytes, RIFF) && tieneEn(bytes, WEBP, 8) && tieneEn(bytes, VP8, 12) && VARIANTES_VP8.includes(bytes[15]))
    return 'image/webp';
  return undefined;
}

export type ResultadoFoto = { ok: true; tipo: TipoFoto; datos: Buffer } | { ok: false; mensaje: string };

/** Valida el archivo recibido: que exista, que no pase de 2 MB y que sea de verdad JPEG, PNG o WebP. */
export function validarFoto(archivo: { buffer?: Buffer } | undefined): ResultadoFoto {
  const datos = archivo?.buffer;
  if (!datos?.length) return { ok: false, mensaje: MENSAJES_FOTO.falta };
  if (datos.length > MAX_BYTES_FOTO) return { ok: false, mensaje: MENSAJES_FOTO.peso };
  const tipo = tipoDeFoto(datos);
  if (!tipo) return { ok: false, mensaje: MENSAJES_FOTO.tipo };
  return { ok: true, tipo, datos };
}
