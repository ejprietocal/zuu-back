import { imagenSlide, origenImagenSlide, rutaImagenSlide } from './imagen-slide.js';
import {
  aplicarCambios,
  errorDeOrden,
  esEnlaceBoton,
  hayCambios,
  MENSAJES_SLIDE,
  SLIDE_NUEVO,
  validarSlide,
  type ContenidoSlide,
} from './slide.js';

const ID = '749c664f-c88b-5de2-933c-218e844faebe';
const OTRO = '7d0bc654-ee55-5564-9dd7-864d0549a881';
const ENLACE = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Finca.jpg';

const guardada: ContenidoSlide = {
  titulo: 'Asistencia técnica',
  tituloDestacado: 'para tu finca',
  descripcion: 'Veterinarios y agrónomos de tu región.',
  textoBoton: 'Ver profesionales',
  enlaceBoton: '/profesionales',
  activo: true,
};

describe('enlace del botón', () => {
  it('acepta rutas internas del front y direcciones http/https', () => {
    for (const ok of [
      '/',
      '/buscar',
      '/buscar?q=huevo',
      '/profesionales',
      '/transporte#fletes',
      '/categorias/avicultura',
      'https://zuagro.co/blog',
      'http://localhost:4200/buscar',
      'https://wa.me/573001234567?text=Hola%20Zu%20Agro',
    ])
      expect(esEnlaceBoton(ok), ok).toBe(true);
  });

  it('rechaza lo que el navegador podría llevar a otro dominio o a un script, y rutas mal formadas', () => {
    for (const malo of [
      '',
      'buscar',
      '//evil.com',
      '/\\evil.com',
      '/buscar\\otra',
      '/buscar productos',
      ' /buscar',
      '/buscar\t',
      '/buscar\u0000',
      'javascript:alert(1)',
      'ftp://zuagro.co/archivo',
      'HTTPS://ZUAGRO.CO',
      'https://',
      'https://sin-punto',
      'mailto:hola@zuagro.co',
      `/${'a'.repeat(300)}`,
    ])
      expect(esEnlaceBoton(malo), JSON.stringify(malo)).toBe(false);
    expect(esEnlaceBoton(`/${'a'.repeat(299)}`)).toBe(true);
  });
});

describe('normalización y validación de una diapositiva', () => {
  it('POST: recorta, quita bytes NUL, vacío → sin valor; activa por defecto', () => {
    const s = aplicarCambios(SLIDE_NUEVO, {
      titulo: '  Todo para tu finca,\u0000 ',
      tituloDestacado: '   ',
      descripcion: null,
      textoBoton: '',
      enlaceBoton: null,
    });
    expect(s).toEqual({
      titulo: 'Todo para tu finca,',
      tituloDestacado: null,
      descripcion: '',
      textoBoton: null,
      enlaceBoton: null,
      activo: true,
    });
    expect(validarSlide(s)).toEqual({});
  });

  it('PATCH: solo cambia lo que viene; `null` o `""` vacían; `undefined` conserva', () => {
    expect(aplicarCambios(guardada, { activo: false })).toEqual({ ...guardada, activo: false });
    expect(aplicarCambios(guardada, { tituloDestacado: null, descripcion: '' })).toEqual({
      ...guardada,
      tituloDestacado: null,
      descripcion: '',
    });
    expect(aplicarCambios(guardada, { textoBoton: null, enlaceBoton: '' })).toMatchObject({
      textoBoton: null,
      enlaceBoton: null,
    });
  });

  it('título obligatorio (1 a 80) y topes de cada campo, con los mensajes del contrato', () => {
    expect(validarSlide({ ...guardada, titulo: '' })).toEqual({ titulo: 'Escribe el título' });
    expect(validarSlide(aplicarCambios(guardada, { titulo: '   ' }))).toEqual({ titulo: 'Escribe el título' });
    expect(validarSlide(aplicarCambios(SLIDE_NUEVO, {}))).toEqual({ titulo: 'Escribe el título' });
    expect(validarSlide({ ...guardada, titulo: 'a'.repeat(80) })).toEqual({});
    expect(
      validarSlide({
        ...guardada,
        titulo: 'a'.repeat(81),
        tituloDestacado: 'b'.repeat(61),
        descripcion: 'c'.repeat(241),
        textoBoton: 'd'.repeat(31),
        enlaceBoton: `/${'e'.repeat(300)}`,
      }),
    ).toEqual({
      titulo: 'Máximo 80 caracteres',
      tituloDestacado: 'Máximo 60 caracteres',
      descripcion: 'Máximo 240 caracteres',
      textoBoton: 'Máximo 30 caracteres',
      enlaceBoton: 'Máximo 300 caracteres',
    });
    expect(
      validarSlide({
        ...guardada,
        tituloDestacado: 'b'.repeat(60),
        descripcion: 'c'.repeat(240),
        textoBoton: 'd'.repeat(30),
        enlaceBoton: `/${'e'.repeat(299)}`,
      }),
    ).toEqual({});
  });

  it('enlace con formato inválido', () => {
    expect(validarSlide({ ...guardada, enlaceBoton: 'profesionales' })).toEqual({
      enlaceBoton: MENSAJES_SLIDE.enlaceFormato,
    });
    expect(validarSlide({ ...guardada, enlaceBoton: '//evil.com' })).toEqual({
      enlaceBoton: MENSAJES_SLIDE.enlaceFormato,
    });
  });

  it('el botón va completo o no va: «Escribe también el enlace/texto del botón»', () => {
    expect(validarSlide({ ...guardada, enlaceBoton: null })).toEqual({
      enlaceBoton: 'Escribe también el enlace del botón',
    });
    expect(validarSlide({ ...guardada, textoBoton: null })).toEqual({
      textoBoton: 'Escribe también el texto del botón',
    });
    expect(validarSlide({ ...guardada, textoBoton: null, enlaceBoton: null })).toEqual({});
    // En un PATCH se valida el resultado: quitar solo el texto deja un enlace suelto.
    expect(validarSlide(aplicarCambios(guardada, { textoBoton: '' }))).toEqual({
      textoBoton: 'Escribe también el texto del botón',
    });
  });

  it('`activo` debe ser booleano', () => {
    expect(validarSlide(aplicarCambios(guardada, { activo: null }))).toEqual({ activo: 'Debe ser verdadero o falso' });
  });

  it('hayCambios: al menos un campo (null cuenta; undefined no)', () => {
    expect(hayCambios({})).toBe(false);
    expect(hayCambios({ titulo: undefined })).toBe(false);
    expect(hayCambios({ descripcion: null })).toBe(true);
    expect(hayCambios({ activo: false })).toBe(true);
  });
});

describe('orden de la portada', () => {
  const existentes = [ID, OTRO];
  it('exactamente el conjunto de diapositivas existentes', () => {
    expect(errorDeOrden([OTRO, ID], existentes)).toBeNull();
    expect(errorDeOrden([OTRO.toUpperCase(), ID], existentes)).toBeNull();
    expect(errorDeOrden([], [])).toBeNull();
    expect(errorDeOrden([ID, ID], existentes)).toBe('Hay diapositivas repetidas en la lista');
    expect(errorDeOrden([ID, OTRO, '00000000-0000-4000-8000-000000000000'], existentes)).toBe(
      'La lista trae diapositivas que no existen',
    );
    expect(errorDeOrden([ID], existentes)).toBe('Faltan diapositivas: manda el orden de todas');
  });
});

describe('foto de fondo de una diapositiva', () => {
  it('la ruta de la foto subida va desde la raíz del dominio, con el prefijo y la versión reales de la API', () => {
    expect(rutaImagenSlide(ID, 7)).toBe(`/api/v1/portada/slides/${ID}/imagen?v=7`);
  });

  it('prioridad: foto subida > enlace guardado > null', () => {
    const subida = { id: ID, imagenEnlace: ENLACE, imagenVersion: 3 };
    expect(imagenSlide(subida)).toBe(`/api/v1/portada/slides/${ID}/imagen?v=3`);
    expect(origenImagenSlide(subida)).toBe('subida');
    const enlace = { id: ID, imagenEnlace: ENLACE, imagenVersion: null };
    expect(imagenSlide(enlace)).toBe(ENLACE);
    expect(origenImagenSlide(enlace)).toBe('enlace');
    const nada = { id: ID, imagenEnlace: null, imagenVersion: null };
    expect(imagenSlide(nada)).toBeNull();
    expect(origenImagenSlide(nada)).toBeNull();
  });
});
