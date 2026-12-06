import {
  clienteTieneVersion,
  etagImagenCategoria,
  imagenCategoria,
  origenImagenCategoria,
  rutaImagenCategoria,
  versionesConocidas,
} from './imagen-categoria.js';

const ENLACE = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Gallinas.jpg';

describe('foto de portada de una categoría', () => {
  it('la ruta de la foto subida va desde la raíz del dominio, con el prefijo y la versión reales de la API', () => {
    expect(rutaImagenCategoria('avicultura', 7)).toBe('/api/v1/categorias/avicultura/imagen?v=7');
  });

  it('prioridad: foto subida > enlace guardado > null', () => {
    const subida = { slug: 'ganaderia', imagenEnlace: ENLACE, imagenVersion: 3 };
    expect(imagenCategoria(subida)).toBe('/api/v1/categorias/ganaderia/imagen?v=3');
    expect(origenImagenCategoria(subida)).toBe('subida');

    const enlace = { slug: 'ganaderia', imagenEnlace: ENLACE, imagenVersion: null };
    expect(imagenCategoria(enlace)).toBe(ENLACE);
    expect(origenImagenCategoria(enlace)).toBe('enlace');

    const nada = { slug: 'ganaderia', imagenEnlace: null, imagenVersion: null };
    expect(imagenCategoria(nada)).toBeNull();
    expect(origenImagenCategoria(nada)).toBeNull();
    expect(imagenCategoria({ ...nada, imagenEnlace: '' })).toBeNull();
  });

  it('ETag fuerte por versión', () => {
    expect(etagImagenCategoria(12)).toBe('"v12"');
  });

  it('If-None-Match: una o varias versiones, débiles o fuertes, y el comodín *', () => {
    expect(versionesConocidas(undefined)).toEqual({ todas: false, versiones: [] });
    expect(versionesConocidas('"v3"')).toEqual({ todas: false, versiones: [3] });
    expect(versionesConocidas('W/"v3", "v5" ,"otra"')).toEqual({ todas: false, versiones: [3, 5] });
    expect(versionesConocidas('*')).toEqual({ todas: true, versiones: [] });
    // Basura o números que no caben en un integer de la base se ignoran (no llegan al SQL).
    expect(versionesConocidas('"v-1", "v1.5", v3, "v12345678901"')).toEqual({ todas: false, versiones: [] });

    expect(clienteTieneVersion(versionesConocidas('"v3"'), 3)).toBe(true);
    expect(clienteTieneVersion(versionesConocidas('"v3"'), 4)).toBe(false);
    expect(clienteTieneVersion(versionesConocidas('*'), 4)).toBe(true);
    expect(clienteTieneVersion(versionesConocidas(undefined), 1)).toBe(false);
  });
});
