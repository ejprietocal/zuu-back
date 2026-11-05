import {
  CIERRE_RECONCILIACION,
  construirCabecera,
  construirDown,
  idempotentePorClaveNatural,
  limpiarVolcado,
  resolverRolesPorCodigo,
  validarCuerpo,
} from './posprocesar.js';
import { iniciales, logoDataUri, colorDe } from './logos.js';

const VOLCADO = `--
-- PostgreSQL database dump
--

\\restrict abc123

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET client_encoding = 'UTF8';
SELECT pg_catalog.set_config('search_path', '', false);
SET row_security = off;

--
-- Data for Name: categorias; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.categorias (id, slug) VALUES
	('11111111-1111-4111-8111-111111111111', 'avicultura'),
	('22222222-2222-4222-8222-222222222222', 'ganaderia') ON CONFLICT DO NOTHING;


--
-- Data for Name: usuarios_roles; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.usuarios_roles (usuario_id, rol_id, created_at) VALUES
	('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-01-15 09:00:00-05'),
	('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '2026-01-15 09:00:00-05') ON CONFLICT DO NOTHING;


--
-- Data for Name: viajes; Type: TABLE DATA; Schema: public; Owner: -
--


\\unrestrict abc123

-- PostgreSQL database dump complete
`;

describe('post-proceso del volcado de pg_dump', () => {
  it('quita SET, set_config, metacomandos de psql y los encabezados de versión', () => {
    const limpio = limpiarVolcado(VOLCADO);
    expect(limpio).not.toMatch(/^SET /m);
    expect(limpio).not.toContain('set_config');
    expect(limpio).not.toContain('restrict');
    expect(limpio).not.toContain('Dumped');
    expect(limpio).not.toContain('database dump');
    expect(limpio).toContain('INSERT INTO public.categorias');
    expect(limpio).not.toContain('viajes');
    expect(limpio).not.toMatch(/\n\n\n/);
    expect(limpio).not.toMatch(/^--\n--$/m);
    expect(limpio.endsWith('\n')).toBe(true);
  });

  it('resuelve el rol de usuarios_roles por código (los UUID de roles cambian en cada base)', () => {
    const roles = new Map([
      ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'comprador'],
      ['dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'vendedor'],
    ]);
    const sql = resolverRolesPorCodigo(limpiarVolcado(VOLCADO), roles);
    expect(sql).toContain(
      "('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (SELECT id FROM public.roles WHERE codigo = 'comprador'), '2026-01-15 09:00:00-05')",
    );
    expect(sql).toContain("(SELECT id FROM public.roles WHERE codigo = 'vendedor')");
    expect(sql).not.toContain('bbbbbbbb');
    expect(sql).toContain('ON CONFLICT DO NOTHING;');
  });

  it('reescribe los ítems sin clave única propia con NOT EXISTS sobre su clave natural', () => {
    const sql = `INSERT INTO public.cotizacion_items (id, cotizacion_id, posicion, cantidad) VALUES
\t('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 1, 5),
\t('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222', 2, 7) ON CONFLICT DO NOTHING;
`;
    const tipos = { id: 'uuid', cotizacion_id: 'uuid', posicion: 'smallint', cantidad: 'integer' };
    const salida = idempotentePorClaveNatural(sql, [
      { tabla: 'cotizacion_items', columnas: ['cotizacion_id', 'posicion'], tipos },
    ]);
    expect(salida).toContain('SELECT v.id::uuid, v.cotizacion_id::uuid, v.posicion::smallint, v.cantidad::integer');
    expect(salida).toContain('FROM (VALUES');
    expect(salida).toContain('AS v(id, cotizacion_id, posicion, cantidad)');
    expect(salida).toContain(
      'WHERE NOT EXISTS (SELECT 1 FROM public.cotizacion_items x WHERE x.cotizacion_id = v.cotizacion_id::uuid AND x.posicion = v.posicion::smallint)',
    );
    expect(salida.trimEnd().endsWith('ON CONFLICT DO NOTHING;')).toBe(true);
    expect(validarCuerpo(salida).insertarSentencias).toBe(1);
    // Una tabla que no está entre las claves naturales no se toca.
    expect(idempotentePorClaveNatural(sql, [])).toBe(sql);
  });

  it('falla si aparece un rol desconocido', () => {
    expect(() => resolverRolesPorCodigo(limpiarVolcado(VOLCADO), new Map())).toThrow(/Rol desconocido/);
  });

  it('valida que todo INSERT sea idempotente y que no haya transacciones ni SET', () => {
    const cuerpo = limpiarVolcado(VOLCADO);
    expect(validarCuerpo(cuerpo).insertarSentencias).toBe(2);
    expect(() => validarCuerpo(`${cuerpo}INSERT INTO public.x (a) VALUES\n\t(1);\n`)).toThrow(/ON CONFLICT/);
    expect(() => validarCuerpo(`${cuerpo}\nBEGIN;\n`)).toThrow(/transacciones/);
    expect(() => validarCuerpo(`SET search_path = '';\n${cuerpo}`)).toThrow(/no permitida/);
  });

  it('la cabecera lista conteos y advertencias; el down desactiva y reactiva los triggers de pedido_eventos', () => {
    const cab = construirCabecera({
      conteos: [{ tabla: 'pedidos', filas: 790 }],
      semilla: 1,
      aprobados: 35,
      pendientes: 3,
      suspendidos: 2,
      esquema: '0001+0002',
    });
    expect(cab).toContain('pedidos');
    expect(cab).toContain('790');
    expect(cab).toContain('SOLO para desarrollo');
    expect(cab).toContain('35 proveedores aprobados');
    const down = construirDown(['pedidos', 'pedido_eventos']);
    expect(down).toContain('BORRA TODOS');
    expect(down.indexOf('DISABLE TRIGGER USER')).toBeLessThan(down.indexOf('TRUNCATE TABLE'));
    expect(down.indexOf('TRUNCATE TABLE')).toBeLessThan(down.indexOf('ENABLE TRIGGER USER'));
    expect(CIERRE_RECONCILIACION).toContain('IS DISTINCT FROM');
  });
});

describe('logos', () => {
  it('iniciales sin tildes ni artículos', () => {
    expect(iniciales('Distribuciones Ubaté Ganadero')).toBe('DU');
    expect(iniciales('Ángela de los Andes')).toBe('AA');
    expect(iniciales('Mayorista Agro Capital')).toBe('MA');
  });

  it('el color es un hex válido y distinto por posición', () => {
    const colores = Array.from({ length: 40 }, (_, i) => colorDe(i));
    for (const c of colores) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(colores).size).toBe(40);
  });

  it('el data URI es SVG, no trae caracteres que rompan una URL y pesa menos de 1 KB', () => {
    for (const g of ['egg', 'leaf', 'cow', 'fish', 'pig', 'gear', 'wheat', 'box', 'tractor', 'sprout'] as const) {
      const uri = logoDataUri('Agro Capital', g, colorDe(3));
      expect(uri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      expect(uri.length).toBeLessThan(1024);
      expect(uri).not.toMatch(/[<>#"]/);
      expect(decodeURIComponent(uri.slice('data:image/svg+xml;utf8,'.length))).toMatch(/^<svg [^>]*>.*<\/svg>$/);
    }
  });
});
