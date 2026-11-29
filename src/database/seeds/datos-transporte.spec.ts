import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esMigracionDeDatosDemo, leerMigraciones } from '../migrador.js';
import { slugificar } from '../../common/utils/texto.js';
import { ESTADOS_SOLICITUD_FLETE, TIPOS_CARGA, TIPOS_VEHICULO } from '../../modules/transporte/domain/vocabularios.js';
import { faltantesDePerfil, validarPerfil, normalizarPerfil } from '../../modules/transporte/domain/perfil.js';
import { normalizarSolicitudFlete, sumarDiasAFecha, validarSolicitudFlete } from '../../modules/transporte/domain/solicitud.js';
import { construirSqlTransporte, type DatosTransporte } from './transporte-sql.js';

const MIGRACIONES = join(import.meta.dirname, '..', 'migrations');
const leer = (archivo: string): string => readFileSync(join(MIGRACIONES, archivo), 'utf8');
const datos = JSON.parse(readFileSync(join(import.meta.dirname, 'data', 'transporte.json'), 'utf8')) as DatosTransporte;
const sql0100 = leer('0100_datos_demo.up.sql');

/** Filas de un `INSERT INTO public.<tabla> (...) VALUES ...;` de la 0100, partidas en sus valores entre comillas o sueltos. */
function filasDe0100(tabla: string): string[][] {
  const bloque = new RegExp(`INSERT INTO public\\.${tabla} \\([^)]*\\) VALUES\\n([\\s\\S]*?);\\n`).exec(sql0100)?.[1] ?? '';
  return bloque
    .split('\n')
    .filter((l) => l.trim().startsWith('('))
    .map((l) => [...l.matchAll(/'((?:[^']|'')*)'|(-?[\d.]+|true|false|NULL)/g)].map((m) => (m[1] ?? m[2]).replaceAll("''", "'")));
}

const transportadores0100 = new Map(filasDe0100('transportadores').map((f) => [f[0], f]));
const municipios0100 = new Map(filasDe0100('municipios').map((f) => [f[0], f]));
const departamentos0100 = new Map(filasDe0100('departamentos').map((f) => [f[0], f]));
const usuarios0100 = new Map(filasDe0100('usuarios').map((f) => [f[0], f]));

describe('dataset de Transporte (seeds/data/transporte.json) y migración 0109', () => {
  it('la 0109 está al día con el JSON (npm run db:sql-transporte)', () => {
    const { up, down } = construirSqlTransporte(datos);
    expect(leer('0109_transporte_datos_demo.up.sql')).toBe(up);
    expect(leer('0109_transporte_datos_demo.down.sql')).toBe(down);
  });

  it('la 0109 es de datos de demostración, corre después de la 0100 y su .down no trunca ni borra transportadores', async () => {
    expect(esMigracionDeDatosDemo('0109_transporte_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0008_transporte_publico.up.sql')).toBe(false);
    const v = (await leerMigraciones(MIGRACIONES, () => false)).map((m) => m.version);
    expect(v.indexOf('0008')).toBeLessThan(v.indexOf('0100'));
    expect(v.indexOf('0109')).toBeGreaterThan(v.indexOf('0100'));
    const down = leer('0109_transporte_datos_demo.down.sql');
    expect(down).not.toMatch(/TRUNCATE/i);
    expect(down).not.toMatch(/DELETE FROM transportadores\b/);
  });

  it('los 5 transportadores son los de la 0100: mismo id, dueño, nombre, vehículo, capacidad, placa y municipio base', () => {
    expect(datos.transportadores).toHaveLength(transportadores0100.size);
    for (const t of datos.transportadores) {
      const f = transportadores0100.get(t.id);
      expect(f, t.nombre).toBeDefined();
      const [, usuarioId, nombre, detalle, capacidad, placa, municipioBase] = f!;
      expect({ usuarioId, nombre, detalle, capacidad: Number(capacidad), placa, municipioBase }, t.nombre).toEqual({
        usuarioId: t.usuarioId,
        nombre: t.nombre,
        detalle: t.vehiculoDetalle,
        capacidad: t.capacidadKg,
        placa: t.placa,
        municipioBase: t.municipioBaseId,
      });
      expect(usuarios0100.get(t.usuarioId)?.[2], t.nombre).toBe(t.email);
      // El slug es el que pone el trigger de la 0008 (sin tildes ni símbolos).
      expect(t.slug).toBe(slugificar(t.nombre));
    }
  });

  it('cada perfil es válido y completo (sale en el directorio si su membresía lo expone)', () => {
    for (const t of datos.transportadores) {
      const p = normalizarPerfil({ ...t, zonas: t.zonas });
      expect(validarPerfil(p), t.nombre).toEqual({});
      expect(TIPOS_VEHICULO).toContain(t.vehiculo);
      expect(
        faltantesDePerfil({ ...p, numZonas: t.zonas.length }),
        t.nombre,
      ).toEqual([]);
      expect(p.whatsapp).toBe(t.whatsapp);
    }
  });

  it('las zonas y la geografía usan departamentos y municipios de la 0100 (y cada municipio es de su departamento)', () => {
    for (const d of datos.geografia.departamentos) expect(departamentos0100.get(d.id)?.[1], d.nombre).toBe(d.nombre);
    for (const m of datos.geografia.municipios) {
      const f = municipios0100.get(m.id);
      expect(f?.[1], m.nombre).toBe(m.departamentoId);
      expect(f?.[2], m.id).toBe(m.nombre);
    }
    const geo = new Map(datos.geografia.municipios.map((m) => [m.id, m]));
    const deps = new Set(datos.geografia.departamentos.map((d) => d.id));
    for (const t of datos.transportadores) {
      expect(geo.has(t.municipioBaseId), t.nombre).toBe(true);
      const claves = t.zonas.map((z) => `${z.departamentoId}|${z.municipioId}`);
      expect(new Set(claves).size, t.nombre).toBe(claves.length);
      for (const z of t.zonas) {
        expect(deps.has(z.departamentoId), t.nombre).toBe(true);
        if (z.municipioId) expect(geo.get(z.municipioId)?.departamentoId, t.nombre).toBe(z.departamentoId);
        // Un departamento completo no lleva además municipios sueltos de él.
        if (z.municipioId) expect(t.zonas.some((o) => o.departamentoId === z.departamentoId && o.municipioId === null)).toBe(false);
      }
    }
  });

  it('las solicitudes son coherentes: transportador conocido, municipios de la geografía, vocabularios y estado con su atención', () => {
    const ids = new Set(datos.transportadores.map((t) => t.id));
    const geo = new Set(datos.geografia.municipios.map((m) => m.id));
    expect(new Set(datos.solicitudes.map((s) => s.id)).size).toBe(datos.solicitudes.length);
    for (const s of datos.solicitudes) {
      expect(ids.has(s.transportadorId), s.id).toBe(true);
      expect(geo.has(s.origenMunicipioId) && geo.has(s.destinoMunicipioId), s.id).toBe(true);
      expect(TIPOS_CARGA).toContain(s.tipoCarga);
      expect(ESTADOS_SOLICITUD_FLETE).toContain(s.estado);
      expect(s.atendidaHorasDespues === null, s.id).toBe(s.estado === 'nueva');
      expect(s.haceHoras).toBeGreaterThan(0);
      // Las nuevas son de viajes futuros y pasan las reglas de una solicitud recién enviada.
      if (s.estado === 'nueva') {
        const hoy = '2026-11-29';
        const fecha = sumarDiasAFecha(hoy, s.fechaEnDias);
        expect(validarSolicitudFlete(normalizarSolicitudFlete({ ...s, fecha, aceptaDatos: true }), hoy), s.id).toEqual({});
      }
    }
    // Wilmer (el transportador del acceso de demostración) tiene solicitudes en los tres estados.
    const deAgudelo = datos.solicitudes.filter((s) => s.transportadorId === 'c7f40409-7ec7-5eb7-add0-f387346e3f44');
    expect(new Set(deAgudelo.map((s) => s.estado))).toEqual(new Set(['nueva', 'atendida', 'descartada']));
  });

  it('los usuarios que el mock no trae son exactamente los dueños de la 0100 que faltan, con su correo y municipio', () => {
    const duenos = new Set(datos.transportadores.map((t) => t.usuarioId));
    for (const u of datos.usuariosMock) {
      expect(duenos.has(u.id), u.email).toBe(true);
      const f = usuarios0100.get(u.id);
      expect(f?.[1], u.email).toBe(u.nombre);
      expect(f?.[2], u.email).toBe(u.email);
      expect(f?.[5], u.email).toBe(u.municipioId);
      expect(u.roles).toEqual(['transportador']);
    }
  });
});

describe('migración 0008 (esquema de transporte)', () => {
  const up = leer('0008_transporte_publico.up.sql');
  const down = leer('0008_transporte_publico.down.sql');

  it('toda columna nueva de transportadores es NULL o trae DEFAULT (la 0100 inserta después sin ellas)', () => {
    const bloque = /ALTER TABLE transportadores\n([\s\S]*?);/.exec(up)?.[1] ?? '';
    const columnas = [...bloque.matchAll(/ADD COLUMN (\w+)\s+([^,\n]*)/g)].map((m) => ({ nombre: m[1], definicion: m[2] }));
    expect(columnas.map((c) => c.nombre)).toEqual(['slug', 'vehiculo', 'descripcion', 'telefono', 'whatsapp', 'foto', 'verificado', 'verificado_en']);
    for (const c of columnas.filter((x) => /NOT NULL/.test(x.definicion))) expect(c.definicion, c.nombre).toMatch(/DEFAULT/);
    // El slug se vuelve NOT NULL solo después de rellenarlo, y un trigger lo pone en cada INSERT.
    expect(up).toMatch(/BEFORE INSERT ON transportadores/);
  });

  it('crea las dos tablas nuevas y el .down las quita junto con columnas, funciones y trigger', () => {
    const creadas = [...up.matchAll(/^CREATE TABLE (\w+) \(/gm)].map((m) => m[1]);
    expect(creadas).toEqual(['transportador_zonas', 'flete_solicitudes']);
    for (const t of creadas) expect(down).toMatch(new RegExp(`DROP TABLE IF EXISTS ${t};`));
    for (const c of ['slug', 'vehiculo', 'descripcion', 'telefono', 'whatsapp', 'foto', 'verificado', 'verificado_en'])
      expect(down).toMatch(new RegExp(`DROP COLUMN IF EXISTS ${c}\\b`));
    expect(down).toMatch(/DROP TRIGGER IF EXISTS transportadores_slug/);
    for (const f of ['transportadores_asignar_slug', 'transportador_slug_libre', 'transportador_slug_base'])
      expect(down).toMatch(new RegExp(`DROP FUNCTION IF EXISTS ${f}\\(`));
    // Sin BEGIN/COMMIT de transacción (los BEGIN de los cuerpos PL/pgSQL no llevan punto y coma).
    expect(up).not.toMatch(/^\s*(BEGIN|COMMIT)\s*;/im);
  });

  it('los vocabularios del CHECK coinciden con los del código', () => {
    for (const v of TIPOS_VEHICULO) expect(up).toContain(`'${v}'`);
    for (const c of TIPOS_CARGA) expect(up).toContain(`'${c}'`);
  });

  it('la 0100.down vacía también las dos tablas nuevas (si no, su TRUNCATE falla por las FK)', () => {
    const truncadas = [...leer('0100_datos_demo.down.sql').matchAll(/public\.(\w+)/g)].map((m) => m[1]);
    expect(truncadas).toEqual(expect.arrayContaining(['transportador_zonas', 'flete_solicitudes']));
  });
});
