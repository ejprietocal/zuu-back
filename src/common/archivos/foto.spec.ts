import { MAX_BYTES_FOTO, MENSAJES_FOTO, tipoDeFoto, validarFoto } from './foto.js';

/** Cabeceras reales mínimas de cada formato, seguidas de relleno. */
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const webp = (variante: string): Buffer =>
  Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from(`WEBPVP8${variante}`),
    Buffer.alloc(8),
  ]);
const relleno = (cabecera: Buffer, total: number): Buffer =>
  Buffer.concat([cabecera, Buffer.alloc(total - cabecera.length)]);

describe('tipoDeFoto (por los bytes mágicos)', () => {
  it('reconoce JPEG, PNG y WebP (con pérdida, sin pérdida y extendido)', () => {
    expect(tipoDeFoto(JPEG)).toBe('image/jpeg');
    expect(tipoDeFoto(PNG)).toBe('image/png');
    expect(tipoDeFoto(webp(' '))).toBe('image/webp');
    expect(tipoDeFoto(webp('L'))).toBe('image/webp');
    expect(tipoDeFoto(webp('X'))).toBe('image/webp');
  });

  it('rechaza texto, SVG, GIF, PDF y otros RIFF (WAV, AVI) aunque digan ser fotos', () => {
    expect(tipoDeFoto(Buffer.from('hola, esto es un .txt renombrado a .jpg'))).toBeUndefined();
    expect(
      tipoDeFoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')),
    ).toBeUndefined();
    expect(tipoDeFoto(Buffer.from('GIF89a\x01\x00\x01\x00'))).toBeUndefined();
    expect(tipoDeFoto(Buffer.from('%PDF-1.7\n'))).toBeUndefined();
    expect(tipoDeFoto(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')]))).toBeUndefined();
    expect(tipoDeFoto(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPABCD')]))).toBeUndefined();
  });

  it('no se deja engañar por cabeceras incompletas', () => {
    expect(tipoDeFoto(Buffer.alloc(0))).toBeUndefined();
    expect(tipoDeFoto(Buffer.from([0xff, 0xd8]))).toBeUndefined();
    expect(tipoDeFoto(PNG.subarray(0, 7))).toBeUndefined();
    expect(tipoDeFoto(webp(' ').subarray(0, 15))).toBeUndefined();
    // La firma tiene que estar AL PRINCIPIO.
    expect(tipoDeFoto(Buffer.concat([Buffer.from([0x00]), JPEG]))).toBeUndefined();
  });
});

describe('validarFoto', () => {
  it('acepta las tres y devuelve el tipo REAL (no el que declara el cliente)', () => {
    expect(validarFoto({ buffer: JPEG })).toEqual({ ok: true, tipo: 'image/jpeg', datos: JPEG });
    expect(validarFoto({ buffer: PNG })).toMatchObject({ ok: true, tipo: 'image/png' });
    expect(validarFoto({ buffer: webp('L') })).toMatchObject({ ok: true, tipo: 'image/webp' });
  });

  it('sin archivo o vacío: «Falta la foto»', () => {
    expect(validarFoto(undefined)).toEqual({ ok: false, mensaje: MENSAJES_FOTO.falta });
    expect(validarFoto({})).toEqual({ ok: false, mensaje: MENSAJES_FOTO.falta });
    expect(validarFoto({ buffer: Buffer.alloc(0) })).toEqual({ ok: false, mensaje: MENSAJES_FOTO.falta });
  });

  it('no es JPEG, PNG ni WebP: «Sube una foto JPG, PNG o WebP»', () => {
    expect(validarFoto({ buffer: Buffer.from('texto plano') })).toEqual({ ok: false, mensaje: MENSAJES_FOTO.tipo });
  });

  it('hasta 2 MB exactos se acepta; un byte más: «La foto pesa más de 2 MB» (aunque sea una foto válida)', () => {
    expect(MAX_BYTES_FOTO).toBe(2_097_152);
    expect(validarFoto({ buffer: relleno(PNG, MAX_BYTES_FOTO) })).toMatchObject({ ok: true, tipo: 'image/png' });
    expect(validarFoto({ buffer: relleno(PNG, MAX_BYTES_FOTO + 1) })).toEqual({
      ok: false,
      mensaje: MENSAJES_FOTO.peso,
    });
  });

  it('los mensajes son los del contrato con el front', () => {
    expect(MENSAJES_FOTO).toMatchObject({
      falta: 'Falta la foto',
      tipo: 'Sube una foto JPG, PNG o WebP',
      peso: 'La foto pesa más de 2 MB',
    });
  });
});
