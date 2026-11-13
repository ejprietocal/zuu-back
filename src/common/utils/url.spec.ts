import { esUrlWeb } from './url.js';

describe('esUrlWeb', () => {
  it('acepta http y https con host, y localhost', () => {
    expect(esUrlWeb('https://fotos.ejemplo.co/a.jpg')).toBe(true);
    expect(esUrlWeb('http://fotos.ejemplo.co/a.jpg?w=800')).toBe(true);
    expect(esUrlWeb('http://localhost:3000/a.png')).toBe(true);
  });

  it('rechaza otros protocolos, enlaces sin host, con espacios o texto suelto', () => {
    for (const valor of [
      'ftp://x.co/a',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'foto.jpg',
      '',
      'https://',
      'https://a b.co',
      'https://sinpunto',
    ]) {
      expect(esUrlWeb(valor)).toBe(false);
    }
  });

  it('respeta el tope de caracteres (500 por defecto) y la opción de solo https', () => {
    const prefijo = 'https://fotos.ejemplo.co/';
    expect(esUrlWeb(prefijo + 'a'.repeat(500 - prefijo.length))).toBe(true);
    expect(esUrlWeb(prefijo + 'a'.repeat(501 - prefijo.length))).toBe(false);
    expect(esUrlWeb(prefijo + 'a'.repeat(100), 50)).toBe(false);
    expect(esUrlWeb('http://fotos.ejemplo.co/a.jpg', 500, true)).toBe(false);
    expect(esUrlWeb('https://fotos.ejemplo.co/a.jpg', 500, true)).toBe(true);
  });
});
