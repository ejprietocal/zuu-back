import { escaparLike, esUuid, sinNulos, slugificar } from './texto.js';

describe('utilidades de texto', () => {
  it('reconoce UUID', () => {
    expect(esUuid('081109b1-5368-51ed-b33a-c6b1d8ebad4a')).toBe(true);
    expect(esUuid('san-isidro')).toBe(false);
    expect(esUuid('ZA-2026-0002')).toBe(false);
  });

  it('escapa los comodines de LIKE', () => {
    expect(escaparLike('100%_seguro\\')).toBe('100\\%\\_seguro\\\\');
  });

  it('crea slugs sin tildes', () => {
    expect(slugificar('Avícola San Isidro')).toBe('avicola-san-isidro');
    expect(slugificar('  Tienda de Ñandú & Co. ')).toBe('tienda-de-nandu-co');
  });

  it('quita null y undefined pero conserva false y 0', () => {
    expect(sinNulos({ a: null, b: undefined, c: 0, d: false, e: '' })).toEqual({ c: 0, d: false, e: '' });
  });
});
