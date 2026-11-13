import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { METODOS_PAGO, ROLES_CON_MEMBRESIA } from '../../modules/membresias/domain/vocabularios.js';
import { esMigracionDeDatosDemo } from '../migrador.js';
import { construirSqlMembresias, type DatosMembresias } from './membresias-sql.js';

const MIGRACIONES = join(import.meta.dirname, '..', 'migrations');
const datos = JSON.parse(readFileSync(join(import.meta.dirname, 'data', 'membresias.json'), 'utf8')) as DatosMembresias;
const sql = (archivo: string): string => readFileSync(join(MIGRACIONES, archivo), 'utf8');

const planPorCodigo = new Map(datos.planes.map((p) => [p.codigo, p]));
const activas = datos.membresias.filter((m) => m.estado === 'activa');

describe('dataset de demostración de Membresías (seeds/data/membresias.json)', () => {
  it('tiene el volumen del contrato (§6): 3 planes públicos y 1 inactivo, ~50 membresías y pagos de los últimos meses', () => {
    expect(datos.planes).toHaveLength(4);
    expect(datos.planes.filter((p) => p.activo)).toHaveLength(3);
    expect(datos.planes.find((p) => !p.activo)?.codigo).toBe('fundador-2026');
    expect(datos.membresias).toHaveLength(53);
    const por = (estado: string) => datos.membresias.filter((m) => m.estado === estado).length;
    expect([por('activa'), por('solicitada'), por('rechazada'), por('cancelada')]).toEqual([48, 3, 1, 1]);
    expect(activas.filter((m) => (m.venceEnDias ?? 0) < 0)).toHaveLength(4);
    expect(datos.membresias.reduce((s, m) => s + m.pagos.length, 0)).toBe(165);
  });

  it('los planes cumplen el rango de precios y las reglas del contrato (R1)', () => {
    expect(datos.config).toEqual({ precioMinimo: 19_900, precioMaximo: 39_900, exigirMembresia: true });
    expect(datos.planes.map((p) => p.precioMensual).sort((a, b) => a - b)).toEqual([19_900, 19_900, 29_900, 39_900]);
    for (const p of datos.planes) {
      expect(p.precioMensual).toBeGreaterThanOrEqual(datos.config.precioMinimo);
      expect(p.precioMensual).toBeLessThanOrEqual(datos.config.precioMaximo);
      expect(p.roles.length).toBeGreaterThan(0);
      expect(p.roles.every((r) => (ROLES_CON_MEMBRESIA as readonly string[]).includes(r))).toBe(true);
      expect(p.prioridad).toBeGreaterThanOrEqual(0);
      expect(p.prioridad).toBeLessThanOrEqual(100);
    }
    // Solo el Premium es «destacado» y no tiene límite de publicaciones.
    expect(datos.planes.filter((p) => p.destacado).map((p) => p.codigo)).toEqual(['premium']);
    expect(planPorCodigo.get('premium')?.limitePublicaciones).toBeNull();
  });

  it('ids únicos y referencias consistentes: cada membresía apunta a un plan que incluye el rol de su dueño', () => {
    const ids = [...datos.planes.map((p) => p.id), ...datos.membresias.map((m) => m.id), ...datos.membresias.flatMap((m) => m.pagos.map((p) => p.id))];
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of datos.membresias) {
      const plan = planPorCodigo.get(m.plan);
      expect(plan, `${m.clave}: plan ${m.plan}`).toBeDefined();
      expect(plan?.roles, m.clave).toContain(m.rol);
    }
  });

  it('respeta los índices únicos de la base: una sola activa y una sola solicitada por usuario', () => {
    for (const estado of ['activa', 'solicitada']) {
      const dueños = datos.membresias.filter((m) => m.estado === estado).map((m) => m.usuarioId);
      expect(new Set(dueños).size, estado).toBe(dueños.length);
    }
  });

  it('una activa trae precio, vigencia y pagos coherentes; una solicitud no trae nada de eso', () => {
    for (const m of activas) {
      expect(m.precioMensual, m.clave).toBe(planPorCodigo.get(m.plan)?.precioMensual);
      expect(m.inicioHaceDias, m.clave).not.toBeNull();
      expect(m.venceEnDias, m.clave).not.toBeNull();
      expect(m.pagos.length, m.clave).toBeGreaterThan(0);
      // El último periodo pagado termina el último día vigente.
      const ultimo = [...m.pagos].sort((a, b) => b.periodoHastaEnDias - a.periodoHastaEnDias)[0];
      expect(ultimo.periodoHastaEnDias, m.clave).toBe(m.venceEnDias);
    }
    for (const m of datos.membresias.filter((x) => x.estado === 'solicitada')) {
      expect(m.precioMensual).toBeNull();
      expect(m.venceEnDias).toBeNull();
      expect(m.pagos).toEqual([]);
    }
    for (const m of datos.membresias.filter((x) => x.estado === 'rechazada' || x.estado === 'cancelada'))
      expect(m.motivo, m.clave).toBeTruthy();
  });

  it('cada pago cumple las reglas del contrato (R3/R4): método, meses, monto y periodo', () => {
    for (const m of datos.membresias)
      for (const p of m.pagos) {
        expect(METODOS_PAGO as readonly string[], p.id).toContain(p.metodo);
        expect(p.meses).toBeGreaterThanOrEqual(1);
        expect(p.meses).toBeLessThanOrEqual(24);
        expect(p.monto).toBeGreaterThanOrEqual(0);
        if (p.metodo === 'cortesia') expect(p.monto, p.id).toBe(0);
        expect(p.periodoHastaEnDias, p.id).toBeGreaterThanOrEqual(p.periodoDesdeEnDias);
        expect(p.pagadoHaceDias, p.id).toBeGreaterThanOrEqual(0);
      }
    expect(new Set(datos.membresias.flatMap((m) => m.pagos.map((p) => p.metodo)))).toEqual(
      new Set(['transferencia', 'nequi', 'daviplata', 'efectivo', 'cortesia', 'otro']),
    );
  });

  it('cubre los 4 roles con oferta y deja sin membresía a lo pendiente o suspendido', () => {
    expect(new Set(datos.membresias.map((m) => m.rol))).toEqual(new Set(ROLES_CON_MEMBRESIA));
    expect(datos.membresias.some((m) => m.email === 'carolina@experiencias.demo.zuagroo.test' && m.estado === 'activa')).toBe(true);
  });
});

describe('migración 0104_membresias_datos_demo (generada)', () => {
  it('la generación es determinística: el mismo dataset da el mismo SQL, byte a byte', () => {
    const a = construirSqlMembresias(datos);
    const b = construirSqlMembresias(structuredClone(datos));
    expect(b.up).toBe(a.up);
    expect(b.down).toBe(a.down);
  });

  it('los archivos de la migración están al día con el dataset (si falla: npm run db:sql-membresias)', () => {
    const { up, down } = construirSqlMembresias(datos);
    expect(sql('0104_membresias_datos_demo.up.sql')).toBe(up);
    expect(sql('0104_membresias_datos_demo.down.sql')).toBe(down);
  });

  it('es una migración de datos de demostración: el migrador la omite con INCLUIR_DATOS_DEMO=false', () => {
    expect(esMigracionDeDatosDemo('0104_membresias_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0005_membresias.up.sql')).toBe(false);
  });

  it('es robusta: busca el plan por código, omite usuarios que no existan, ignora conflictos y no usa fechas fijas', () => {
    const up = sql('0104_membresias_datos_demo.up.sql');
    expect(up).toContain('JOIN usuarios u ON u.id = v.usuario_id');
    expect(up).toContain('JOIN membresia_planes p ON p.codigo = v.plan');
    expect(up.match(/ON CONFLICT DO NOTHING;/g)).toHaveLength(3);
    expect(up).toContain(`(now() AT TIME ZONE 'America/Bogota')::date`);
    // No toca la configuración ni deja fechas absolutas de 2026.
    expect(up).not.toMatch(/UPDATE membresia_config/i);
    expect(up).not.toMatch(/'20\d\d-\d\d-\d\d/);
  });

  it('la reversión borra por id y no vacía nada', () => {
    const down = sql('0104_membresias_datos_demo.down.sql');
    expect(down).not.toMatch(/TRUNCATE/i);
    expect(down.match(/'[0-9a-f-]{36}'/g)).toHaveLength(datos.membresias.length + datos.planes.length);
    expect(down).toContain('NOT EXISTS (SELECT 1 FROM membresias m WHERE m.plan_id = p.id)');
  });
});
