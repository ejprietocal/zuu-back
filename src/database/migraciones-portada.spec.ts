/**
 * Pruebas sin base de datos de las migraciones del carrusel de la portada: 0011 (esquema + diapositiva inicial) y 0111
 * (demostración). Las e2e (`test/migraciones-portada.e2e-spec.ts`) las aplican de verdad.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validarSlide, type ContenidoSlide } from '../modules/portada/domain/slide.js';
import { uuid } from './datos-demo/ids.js';
import { esMigracionDeDatosDemo, leerMigraciones } from './migrador.js';
import type { DatosFotos } from './seeds/fotos-sql.js';

const DIRECTORIO = join(import.meta.dirname, 'migrations');
const leer = (archivo: string): string => readFileSync(join(DIRECTORIO, archivo), 'utf8');
const fotos = JSON.parse(
  readFileSync(join(import.meta.dirname, 'seeds', 'data', 'fotos-demo.json'), 'utf8'),
) as DatosFotos;
const creditos = readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'creditos-fotos.md'), 'utf8');
/** Sin comentarios: solo las sentencias. */
const sentencias = (sql: string): string => sql.replace(/^\s*--.*$/gm, '');
/** Un texto tal como va en un literal SQL. */
const literal = (texto: string): string => `'${texto.replaceAll("'", "''")}'`;

const INICIAL: ContenidoSlide & { id: string; foto: string } = {
  id: uuid('portada:slide:inicial'),
  titulo: 'Todo para tu finca,',
  tituloDestacado: 'en un solo lugar',
  descripcion:
    'Insumos, asistencia técnica, experiencias y transporte del campo colombiano. Compara por costo total: precio más envío hasta tu finca.',
  textoBoton: null,
  enlaceBoton: null,
  activo: true,
  foto: 'f62e301cfee',
};

/** Las tres diapositivas que agrega la 0111, en orden (2, 3 y 4). */
const DEMO: (ContenidoSlide & { id: string; foto: string })[] = [
  {
    id: uuid('portada:slide:produccion'),
    titulo: 'Impulsa tu producción',
    tituloDestacado: 'con lo mejor del campo',
    descripcion: 'Encuentra insumos, maquinaria y aliados para hacer crecer tu finca.',
    textoBoton: 'Explorar productos',
    enlaceBoton: '/buscar',
    activo: true,
    foto: 'f59d1261240',
  },
  {
    id: uuid('portada:slide:asistencia'),
    titulo: 'Asistencia técnica',
    tituloDestacado: 'para tu finca',
    descripcion: 'Veterinarios, agrónomos y zootecnistas de tu región, con su tarifa y su cobertura.',
    textoBoton: 'Ver profesionales',
    enlaceBoton: '/profesionales',
    activo: true,
    foto: 'fc1c04dd9a5',
  },
  {
    id: uuid('portada:slide:transporte'),
    titulo: 'Transporte para tu carga',
    tituloDestacado: 'del campo a tu destino',
    descripcion: 'Fletes de ganado, cosecha y maquinaria con transportadores que cubren tu municipio.',
    textoBoton: 'Pedir un flete',
    enlaceBoton: '/transporte',
    activo: true,
    foto: 'f1f622478ac',
  },
];

describe('migraciones del carrusel de la portada (0011 y 0111)', () => {
  const up11 = leer('0011_portada.up.sql');
  const down11 = leer('0011_portada.down.sql');
  const up111 = leer('0111_portada_datos_demo.up.sql');
  const down111 = leer('0111_portada_datos_demo.down.sql');

  it('la 0011 es de esquema (corre siempre) y antes que la 0100; la 0111 es de demostración y corre después de la 0110', async () => {
    expect(esMigracionDeDatosDemo('0011_portada.up.sql')).toBe(false);
    expect(esMigracionDeDatosDemo('0111_portada_datos_demo.up.sql')).toBe(true);
    const v = (await leerMigraciones(DIRECTORIO, () => false)).map((m) => m.version);
    expect(v.indexOf('0011')).toBeGreaterThan(v.indexOf('0010'));
    expect(v.indexOf('0011')).toBeLessThan(v.indexOf('0100'));
    expect(v.indexOf('0111')).toBeGreaterThan(v.indexOf('0110'));
  });

  it('la 0011 crea las tres tablas, el UNIQUE diferible de `orden`, la secuencia de versiones y la fila de configuración', () => {
    expect([...up11.matchAll(/^CREATE TABLE (\w+) \(/gm)].map((m) => m[1])).toEqual([
      'portada_config',
      'portada_slides',
      'portada_slide_imagenes',
    ]);
    expect(up11).toMatch(/CONSTRAINT portada_slides_orden_key UNIQUE \(orden\) DEFERRABLE INITIALLY IMMEDIATE/);
    expect(up11).toMatch(/CREATE SEQUENCE portada_slide_imagenes_version_seq/);
    expect(up11).toMatch(/INSERT INTO portada_config \(id\) VALUES \(1\);/);
    expect(up11).toMatch(/portada_slides_set_updated_at/);
    expect(sentencias(up11)).not.toMatch(/^\s*(BEGIN|COMMIT)\b/im);
    for (const objeto of [
      'portada_slide_imagenes',
      'portada_slide_imagenes_version_seq',
      'portada_slides',
      'portada_config',
    ])
      expect(down11).toMatch(new RegExp(`DROP (TABLE|SEQUENCE) IF EXISTS ${objeto};`));
  });

  it('la 0011 inserta la diapositiva inicial (id fijo, texto de la portada, sin botón ni foto)', () => {
    expect(INICIAL.id).toBe('749c664f-c88b-5de2-933c-218e844faebe');
    const insert =
      /INSERT INTO portada_slides \(id, orden, titulo, titulo_destacado, descripcion\)\nVALUES \(([\s\S]*?)\);/.exec(
        up11,
      );
    expect(insert).not.toBeNull();
    expect(insert![1].split(',\n').map((v) => v.trim())).toEqual([
      literal(INICIAL.id),
      '1',
      literal(INICIAL.titulo),
      literal(INICIAL.tituloDestacado!),
      literal(INICIAL.descripcion),
    ]);
    expect(validarSlide(INICIAL)).toEqual({});
  });

  it('la 0111 usa ids fijos (UUID v5 de «portada:slide:…») y fotos del dataset con créditos', () => {
    expect(DEMO.map((s) => s.id)).toEqual([
      '7d0bc654-ee55-5564-9dd7-864d0549a881',
      '408ce0b4-745b-5213-b7d5-48a2801a282c',
      '14e5a71b-67c6-5d82-b965-5111f9d5130a',
    ]);
    for (const s of [INICIAL, ...DEMO]) {
      const fuente = fotos.fuentes[s.foto];
      expect(fuente, s.foto).toBeDefined();
      expect(fuente.url).toMatch(/^https:\/\//);
      expect(fuente.url.length).toBeLessThanOrEqual(500);
      expect(creditos, s.foto).toContain(fuente.origen);
      expect(up111).toContain(literal(fuente.url));
      expect(down111).toContain(literal(fuente.url));
    }
  });

  it('la 0111 agrega las tres diapositivas en orden, con textos válidos para el servicio, y no pisa nada', () => {
    let desde = 0;
    for (const s of DEMO) {
      expect(validarSlide(s), s.titulo).toEqual({});
      const fila = [s.id, s.titulo, s.tituloDestacado!, s.descripcion, s.textoBoton!, s.enlaceBoton!].map(literal);
      // En el VALUES del up y en el del down, en este orden.
      for (const valor of fila) expect(up111.indexOf(valor, desde), valor).toBeGreaterThan(desde);
      desde = up111.indexOf(literal(s.id));
      for (const valor of fila) expect(down111).toContain(valor);
    }
    const up = sentencias(up111);
    expect(up).not.toMatch(/\b(DELETE|DROP|TRUNCATE|ALTER)\b/);
    expect(up).toMatch(/AND s\.imagen IS NULL\n {3}AND NOT EXISTS \(SELECT 1 FROM portada_slide_imagenes/);
    expect(up).toMatch(/WHERE NOT EXISTS \(SELECT 1 FROM portada_slides s WHERE s\.id = v\.id::uuid\)/);
    expect(up).toMatch(/LIMIT GREATEST\(0, 10 - \(SELECT count\(\*\) FROM portada_slides\)\);/);
    expect(up).not.toMatch(/portada_config/);
  });

  it('el down de la 0111 solo borra sus diapositivas sin cambios, quita su foto exacta y vuelve a numerar', () => {
    const down = sentencias(down111);
    expect(down).not.toMatch(/\b(INSERT|DROP|TRUNCATE|ALTER)\b/);
    expect(down.match(/^DELETE FROM (\w+)/gm)).toEqual(['DELETE FROM portada_slides']);
    expect(down).toMatch(/AND NOT EXISTS \(SELECT 1 FROM portada_slide_imagenes i WHERE i\.slide_id = s\.id\);/);
    expect(down).toContain(
      `WHERE id = ${literal(INICIAL.id)}\n   AND imagen = ${literal(fotos.fuentes[INICIAL.foto].url)};`,
    );
    expect(down).toMatch(/row_number\(\) OVER \(ORDER BY orden, id\)/);
  });
});
