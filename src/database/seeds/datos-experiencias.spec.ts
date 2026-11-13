import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  faltantesDeEstablecimiento,
  normalizarEstablecimiento,
  validarEstablecimiento,
  type EstablecimientoEntrada,
} from '../../modules/experiencias/domain/establecimiento.js';
import {
  normalizarExperiencia,
  validarExperiencia,
  type ExperienciaEntrada,
} from '../../modules/experiencias/domain/experiencia.js';
import {
  CATEGORIAS_EXPERIENCIA,
  ESTADOS_ESTABLECIMIENTO,
  ESTADOS_SOLICITUD,
  TIPOS_ESTABLECIMIENTO,
} from '../../modules/experiencias/domain/vocabularios.js';
import { construirSqlExperiencias, hashDeLaDemo, type DatosExperiencias } from './experiencias-sql.js';

/**
 * El JSON de la demo conserva `plan` y `destacado` porque la migración 0102 (ya aplicada, congelada) todavía inserta esas
 * columnas; la 0105 las quita después. El plan de verdad ahora sale de la membresía del dueño (contrato de membresías).
 */
const PLANES_DE_LA_0102 = ['gratis', 'basico', 'premium'] as const;

const MIGRACIONES = join(import.meta.dirname, '..', 'migrations');
const datos = JSON.parse(
  readFileSync(join(import.meta.dirname, 'data', 'experiencias.json'), 'utf8'),
) as DatosExperiencias;
const sql = (archivo: string): string => readFileSync(join(MIGRACIONES, archivo), 'utf8');

describe('dataset de demostración de Experiencias (seeds/data/experiencias.json)', () => {
  it('tiene el volumen del contrato (§7): 14 establecimientos, ~40 experiencias, 5 anfitriones, ~28 solicitudes', () => {
    expect(datos.establecimientos).toHaveLength(14);
    expect(datos.usuarios).toHaveLength(5);
    expect(datos.experiencias.length).toBeGreaterThanOrEqual(35);
    expect(datos.solicitudes.length).toBeGreaterThanOrEqual(25);
    const por = (estado: string) => datos.establecimientos.filter((e) => e.estado === estado).length;
    expect([por('publicado'), por('pendiente'), por('suspendido')]).toEqual([10, 3, 1]);
    expect(datos.establecimientos.filter((e) => e.plan === 'gratis').length).toBe(7);
    expect(datos.establecimientos.filter((e) => e.plan === 'basico').length).toBe(5);
    expect(datos.establecimientos.filter((e) => e.plan === 'premium').length).toBe(2);
    expect(datos.establecimientos.filter((e) => e.destacado).length).toBe(2);
    expect(datos.establecimientos.filter((e) => e.verificado).length).toBe(9);
    expect(datos.establecimientos.filter((e) => e.aliadoId).length).toBeGreaterThanOrEqual(2);
  });

  it('cubre los cinco tipos de establecimiento y las diez categorías de experiencia', () => {
    expect(new Set(datos.establecimientos.map((e) => e.tipo))).toEqual(new Set(TIPOS_ESTABLECIMIENTO));
    expect(new Set(datos.experiencias.map((x) => x.categoria))).toEqual(new Set(CATEGORIAS_EXPERIENCIA));
  });

  it('el anfitrión demo fijo es Carolina, dueña de un establecimiento PUBLICADO con 4 experiencias y solicitudes', () => {
    const carolina = datos.usuarios.find((u) => u.email === 'carolina@experiencias.demo.zuagroo.test')!;
    expect(carolina.roles).toEqual(['anfitrion']);
    const suyo = datos.establecimientos.find((e) => e.usuarioId === carolina.id)!;
    expect(suyo.estado).toBe('publicado');
    expect(datos.experiencias.filter((x) => x.establecimientoId === suyo.id && x.activa)).toHaveLength(4);
    expect(datos.solicitudes.filter((s) => s.establecimientoId === suyo.id).length).toBeGreaterThan(0);
  });

  it('ids y slugs únicos, un solo establecimiento por dueño y referencias internas consistentes', () => {
    const todosIds = [...datos.usuarios, ...datos.establecimientos, ...datos.experiencias, ...datos.solicitudes].map(
      (x) => x.id,
    );
    expect(new Set(todosIds).size).toBe(todosIds.length);
    expect(new Set(datos.establecimientos.map((e) => e.slug)).size).toBe(datos.establecimientos.length);
    const duenos = datos.establecimientos.map((e) => e.usuarioId).filter((u): u is string => !!u);
    expect(new Set(duenos).size).toBe(duenos.length);
    expect(duenos).toHaveLength(5);
    const usuarios = new Set(datos.usuarios.map((u) => u.id));
    for (const d of duenos) expect(usuarios.has(d)).toBe(true);
    const est = new Set(datos.establecimientos.map((e) => e.id));
    const exps = new Map(datos.experiencias.map((x) => [x.id, x.establecimientoId]));
    for (const x of datos.experiencias) expect(est.has(x.establecimientoId)).toBe(true);
    for (const s of datos.solicitudes) {
      expect(est.has(s.establecimientoId)).toBe(true);
      if (s.experienciaId) expect(exps.get(s.experienciaId)).toBe(s.establecimientoId);
    }
    for (const e of datos.eventos) expect(est.has(e.establecimientoId)).toBe(true);
  });

  it('todos los valores están dentro de los vocabularios y de las reglas de negocio del back', () => {
    for (const e of datos.establecimientos) {
      expect(TIPOS_ESTABLECIMIENTO).toContain(e.tipo);
      expect(PLANES_DE_LA_0102).toContain(e.plan);
      expect(ESTADOS_ESTABLECIMIENTO).toContain(e.estado);
      const entrada = normalizarEstablecimiento(e as EstablecimientoEntrada);
      expect(validarEstablecimiento(entrada), e.slug).toEqual({});
      expect(entrada, `${e.slug} ya viene normalizado`).toMatchObject({
        whatsapp: e.whatsapp,
        instagram: e.instagram,
        nombre: e.nombre,
      });
      // coherencias de la base
      expect(e.verificado || e.verificadoEn === null, e.slug).toBe(true);
      expect(e.estado === 'suspendido' ? !!e.motivoSuspension : e.motivoSuspension === null, e.slug).toBe(true);
      if (e.whatsapp) expect(e.whatsapp).toMatch(/^573\d{9}$/);
    }
    for (const x of datos.experiencias) {
      expect(validarExperiencia(normalizarExperiencia(x as ExperienciaEntrada)), x.titulo).toEqual({});
    }
    for (const s of datos.solicitudes) {
      expect(ESTADOS_SOLICITUD).toContain(s.estado);
      expect(s.estado === 'nueva' ? s.atendidaHaceHoras === null : s.atendidaHaceHoras !== null, s.id).toBe(true);
      expect(s.atendidaHaceHoras === null || s.atendidaHaceHoras <= s.creadaHaceHoras, s.id).toBe(true);
    }
  });

  it('todo establecimiento PUBLICADO está completo (invariante I1) y los pendientes son 2 incompletos y 1 completo', () => {
    const faltantes = (id: string) => {
      const e = datos.establecimientos.find((x) => x.id === id)!;
      return faltantesDeEstablecimiento({
        ...e,
        experienciasActivas: datos.experiencias.filter((x) => x.establecimientoId === id && x.activa).length,
      });
    };
    for (const e of datos.establecimientos.filter((x) => x.estado === 'publicado'))
      expect(faltantes(e.id), e.slug).toEqual([]);
    const pendientes = datos.establecimientos.filter((x) => x.estado === 'pendiente');
    expect(pendientes.filter((e) => faltantes(e.id).length === 0)).toHaveLength(1);
    expect(pendientes.filter((e) => faltantes(e.id).length > 0)).toHaveLength(2);
  });

  it('las solicitudes y los eventos solo existen en establecimientos publicados', () => {
    const publicados = new Set(datos.establecimientos.filter((e) => e.estado === 'publicado').map((e) => e.id));
    for (const s of datos.solicitudes) expect(publicados.has(s.establecimientoId), s.id).toBe(true);
    for (const e of datos.eventos) expect(publicados.has(e.establecimientoId)).toBe(true);
    expect(datos.eventos).toHaveLength(10);
  });

  it('hay promociones vigentes y vencidas (las vencidas las oculta la API pública)', () => {
    const conPromo = datos.experiencias.filter((x) => x.promocion);
    expect(conPromo.length).toBeGreaterThanOrEqual(5);
    expect(conPromo.filter((x) => x.promocionHasta && x.promocionHasta < '2026-11-06').length).toBeGreaterThanOrEqual(
      2,
    );
    expect(conPromo.filter((x) => !x.promocionHasta || x.promocionHasta >= '2026-12-01').length).toBeGreaterThanOrEqual(
      3,
    );
  });
});

describe('migración 0102 (generada desde el dataset)', () => {
  const { up, down } = construirSqlExperiencias(datos, hashDeLaDemo(sql('0100_datos_demo.up.sql')));

  it('los archivos commiteados son EXACTAMENTE lo que genera `npm run db:sql-experiencias` (determinismo y sincronía)', () => {
    expect(sql('0102_experiencias_datos_demo.up.sql')).toBe(up);
    expect(sql('0102_experiencias_datos_demo.down.sql')).toBe(down);
  });

  it('generar dos veces da el mismo SQL', () => {
    expect(construirSqlExperiencias(datos, hashDeLaDemo(sql('0100_datos_demo.up.sql'))).up).toBe(up);
  });

  it('es idempotente por id, inserta con el hash bcrypt de la 0100 y no toca municipios ni departamentos', () => {
    expect(hashDeLaDemo(sql('0100_datos_demo.up.sql'))).toMatch(/^\$2b\$10\$/);
    expect(up).toContain(hashDeLaDemo(sql('0100_datos_demo.up.sql')));
    expect(up.match(/ON CONFLICT \(id\) DO NOTHING;/g)).toHaveLength(4); // usuarios, establecimientos, experiencias y solicitudes
    expect(up).not.toMatch(/INSERT INTO (departamentos|municipios)/);
    expect(up).toMatch(/INSERT INTO usuarios_roles[\s\S]*JOIN roles r ON r\.codigo = 'anfitrion'/);
  });

  it('la reversión borra solo por id lo que insertó (nada de TRUNCATE ni DELETE sin WHERE)', () => {
    expect(down).not.toMatch(/TRUNCATE/i);
    expect(down.match(/DELETE FROM/g)).toHaveLength(3);
    for (const e of datos.establecimientos) expect(down).toContain(e.id);
    for (const u of datos.usuarios) expect(down).toContain(u.id);
  });

  it('escapa las comillas simples de los textos', () => {
    const conComilla = construirSqlExperiencias(
      { ...datos, usuarios: [{ ...datos.usuarios[0], nombre: "Ana D'Arco" }, ...datos.usuarios.slice(1)] },
      '$2b$10$x',
    ).up;
    expect(conComilla).toContain("'Ana D''Arco'");
  });

  it('hashDeLaDemo falla con un mensaje claro si el SQL no trae ningún hash', () => {
    expect(() => hashDeLaDemo('SELECT 1;')).toThrowError(/hash bcrypt/);
  });
});
