import { generarConjunto, SEMILLA } from './generador.js';
import { leerBase } from './base.js';
import { CLAVE_DEMO, HASH_CLAVE_DEMO } from './clave-demo.js';
import { calcularComision, resolverPorcentaje } from './reglas-comision.js';
import { precioPorVolumen, repartirCuotas } from './generar-pedidos.js';
import { promedio } from './generar-resenas.js';
import { AHORA, desdeIso } from './tiempo.js';
import { uuid } from './ids.js';
import bcrypt from 'bcryptjs';
import type { ConjuntoDatos, PedidoJson } from './tipos.js';

/** Máquina de estados del pedido (copia de `zuu-front/.../pedido-estados.ts`): estado → destino → roles permitidos. */
const TRANSICIONES: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  creado: { aceptado: ['vendedor', 'admin'], rechazado: ['vendedor', 'admin'], cancelado: ['comprador'] },
  aceptado: { confirmado: ['vendedor', 'admin'], cancelado: ['comprador', 'vendedor', 'admin'] },
  confirmado: { entregado: ['vendedor', 'admin'], cancelado: ['vendedor', 'admin'] },
  entregado: { en_reclamacion: ['comprador', 'admin'], devuelto: ['vendedor', 'admin'] },
  en_reclamacion: { entregado: ['vendedor', 'admin'], devuelto: ['vendedor', 'admin'] },
  rechazado: {},
  cancelado: {},
  devuelto: {},
};

const porId = <T extends { id: string }>(xs: readonly T[]): Map<string, T> => new Map(xs.map((x) => [x.id, x]));
const sinCampos = <T extends object>(o: T, campos: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(o).filter(([k]) => !campos.includes(k)));

describe('juego de datos de demostración grande', () => {
  const base = leerBase();
  let d: ConjuntoDatos;
  beforeAll(() => {
    d = generarConjunto(base);
  });

  describe('determinismo y base', () => {
    it('dos corridas producen exactamente los mismos datos', () => {
      expect(JSON.stringify(generarConjunto(base))).toBe(JSON.stringify(d));
    });

    it('otra semilla produce otros datos', () => {
      expect(JSON.stringify(generarConjunto(base, SEMILLA + 1))).not.toBe(JSON.stringify(d));
    });

    it('no altera el juego base leído (trabaja sobre una copia)', () => {
      const original = JSON.stringify(leerBase());
      generarConjunto(base);
      expect(JSON.stringify(base)).toBe(original);
    });

    it('conserva intactas las filas del juego base (salvo promedios de calificación y cobertura ampliada)', () => {
      const tolerados: Record<string, readonly string[]> = {
        aliados: ['calificacion', 'numCalificaciones', 'cobertura'],
        productos: ['calificacion', 'numCalificaciones'],
      };
      for (const [archivo, filas] of Object.entries(base) as [keyof typeof base, { id?: string }[]][]) {
        if (archivo === 'favoritos') continue;
        const nuevos = porId(d[archivo] as { id: string }[]);
        for (const fila of filas) {
          const igual = nuevos.get(fila.id ?? '');
          expect(igual, `${archivo} ${fila.id}`).toBeDefined();
          expect(sinCampos(igual as object, tolerados[archivo] ?? []), `${archivo} ${fila.id}`).toEqual(
            sinCampos(fila as object, tolerados[archivo] ?? []),
          );
        }
      }
      for (const f of base.favoritos) expect(d.favoritos).toContainEqual(f);
    });

    it('la cobertura de los aliados base solo crece', () => {
      for (const a of base.aliados) {
        const nuevo = d.aliados.find((x) => x.id === a.id);
        expect(nuevo?.cobertura.slice(0, a.cobertura.length)).toEqual(a.cobertura);
      }
    });

    it('caso del plan: ZA-2026-0002 → venta $2.000.000, 3 % = $60.000, neto $1.940.000', () => {
      const p = d.pedidos.find((x) => x.codigo === 'ZA-2026-0002');
      expect(p?.subtotal).toBe(2_000_000);
      const c = d.comisiones.find((x) => x.pedidoId === p?.id);
      expect(c).toMatchObject({ base: 2_000_000, porcentaje: 3, valor: 60_000, netoAliado: 1_940_000 });
    });

    it('ids únicos en cada tabla', () => {
      for (const archivo of [
        'departamentos',
        'municipios',
        'usuarios',
        'aliados',
        'productos',
        'pedidos',
        'pedido-eventos',
        'pagos',
        'comisiones',
        'liquidaciones',
        'calificaciones',
        'cotizaciones',
        'comision-config',
        'listas-recurrentes',
      ] as const) {
        const ids = (d[archivo] as { id: string }[]).map((x) => x.id);
        expect(new Set(ids).size, archivo).toBe(ids.length);
      }
      const unidades = d.productos.flatMap((p) => p.unidades.map((u) => u.id));
      expect(new Set(unidades).size).toBe(unidades.length);
      const tramos = d.productos.flatMap((p) => p.unidades.flatMap((u) => u.preciosVolumen.map((v) => v.id)));
      expect(new Set(tramos).size).toBe(tramos.length);
    });
  });

  describe('geografía', () => {
    it('tiene ≥ 8 departamentos (incluye los pedidos) y ≥ 30 municipios con código DANE', () => {
      const nombres = d.departamentos.map((x) => x.nombre);
      for (const n of ['Bogotá D.C.', 'Boyacá', 'Valle del Cauca', 'Meta', 'Huila', 'Tolima', 'Córdoba', 'Nariño'])
        expect(nombres).toContain(n);
      expect(d.departamentos.length).toBeGreaterThanOrEqual(8);
      expect(d.municipios.length).toBeGreaterThanOrEqual(30);
      for (const m of d.municipios) {
        expect(m.codigoDane).toMatch(/^\d{5}$/);
        const dep = d.departamentos.find((x) => x.id === m.departamentoId);
        expect(dep, m.nombre).toBeDefined();
        expect(m.codigoDane.startsWith(dep?.codigoDane ?? '??'), `${m.nombre} ${m.codigoDane}`).toBe(true);
        // Colombia: latitud -4 a 13, longitud -82 a -66.
        expect(m.lat).toBeGreaterThan(-4.5);
        expect(m.lat).toBeLessThan(13.5);
        expect(m.lng).toBeGreaterThan(-82);
        expect(m.lng).toBeLessThan(-66);
      }
      expect(new Set(d.municipios.map((m) => m.codigoDane)).size).toBe(d.municipios.length);
      expect(new Set(d.departamentos.map((x) => x.codigoDane)).size).toBe(d.departamentos.length);
    });
  });

  describe('usuarios', () => {
    it('hay ≥ 120 usuarios con los roles pedidos', () => {
      const por = (rol: string): number => d.usuarios.filter((u) => u.roles.includes(rol)).length;
      expect(d.usuarios.length).toBeGreaterThanOrEqual(120);
      expect(por('comprador')).toBeGreaterThanOrEqual(60);
      expect(por('transportador')).toBeGreaterThanOrEqual(3);
      expect(por('profesional')).toBeGreaterThanOrEqual(6);
      expect(por('admin')).toBe(1);
      expect(por('vendedor')).toBe(d.aliados.length);
    });

    it('correos únicos (sin distinguir mayúsculas) de dominio ficticio y teléfonos 555', () => {
      const emails = d.usuarios.map((u) => u.email.toLowerCase());
      expect(new Set(emails).size).toBe(emails.length);
      for (const e of emails) expect(e).toMatch(/@([a-z0-9-]+\.)?demo\.zuagroo\.test$/);
      for (const u of d.usuarios) expect(u.telefono).toMatch(/^\+57 \d{3} 555 \d{4}$/);
    });

    it('conserva los usuarios del juego base y todos comparten la contraseña demo1234', () => {
      for (const email of [
        'carlos@demo.zuagroo.test',
        'ricardo@san-isidro.demo.zuagroo.test',
        'admin@demo.zuagroo.test',
      ]) {
        expect(
          d.usuarios.some((u) => u.email === email),
          email,
        ).toBe(true);
      }
      for (const u of d.usuarios) expect(u.password).toBe(CLAVE_DEMO);
    });

    it('cada vendedor administra exactamente una tienda', () => {
      for (const a of d.aliados) {
        const v = d.usuarios.find((u) => u.id === a.usuarioId);
        expect(v?.roles).toEqual(['vendedor']);
        expect(v?.aliadoId).toBe(a.id);
      }
    });

    it('transportadores, profesionales y servicios (Etapa 2) cuadran con sus usuarios', () => {
      expect(d.transportadores.length).toBeGreaterThanOrEqual(3);
      expect(d.profesionales.length).toBeGreaterThanOrEqual(6);
      for (const t of d.transportadores)
        expect(d.usuarios.find((u) => u.id === t.usuarioId)?.roles).toEqual(['transportador']);
      for (const p of d.profesionales)
        expect(d.usuarios.find((u) => u.id === p.usuarioId)?.roles).toEqual(['profesional']);
      for (const s of d.servicios) expect(d.profesionales.some((p) => p.id === s.profesionalId)).toBe(true);
    });
  });

  describe('proveedores (aliados)', () => {
    it('≥ 30 aprobados (los 6 base + nuevos), ≥ 2 pendientes y ≥ 1 suspendido', () => {
      const n = (e: string): number => d.aliados.filter((a) => a.estado === e).length;
      expect(n('aprobado')).toBeGreaterThanOrEqual(30);
      expect(n('pendiente')).toBeGreaterThanOrEqual(2);
      expect(n('suspendido')).toBeGreaterThanOrEqual(1);
      for (const a of base.aliados.filter((x) => x.estado === 'aprobado'))
        expect(d.aliados.find((x) => x.id === a.id)?.estado).toBe('aprobado');
    });

    it('cada aliado cubre su propio municipio, con costos y días razonables', () => {
      for (const a of d.aliados) {
        expect(
          a.cobertura.some((c) => c.municipioId === a.municipioId),
          a.slug,
        ).toBe(true);
        for (const c of a.cobertura) {
          expect(c.costoEnvio).toBeGreaterThanOrEqual(5000);
          expect(c.costoEnvio).toBeLessThanOrEqual(170_000);
          expect(c.diasEntrega).toBeGreaterThanOrEqual(1);
          expect(c.diasEntrega).toBeLessThanOrEqual(5);
        }
        expect(new Set(a.cobertura.map((c) => c.municipioId)).size).toBe(a.cobertura.length);
        expect(a.categoriaIds.length).toBeGreaterThan(0);
        expect(a.metodosPago.length).toBeGreaterThan(0);
        expect(a.horario).not.toBe('');
      }
    });

    it('los aliados nuevos llevan logo como data URI SVG de menos de 1 KB, distinto entre sí', () => {
      const idsBase = new Set(base.aliados.map((a) => a.id));
      const nuevos = d.aliados.filter((a) => !idsBase.has(a.id));
      expect(nuevos.length).toBeGreaterThanOrEqual(24);
      for (const a of nuevos) {
        expect(a.logo.startsWith('data:image/svg+xml;utf8,'), a.slug).toBe(true);
        expect(a.logo.length, a.slug).toBeLessThanOrEqual(1024);
        expect(a.logo).toContain('%3Csvg');
      }
      expect(new Set(nuevos.map((a) => a.logo)).size).toBe(nuevos.length);
    });

    it('los pendientes no tienen productos ni pedidos', () => {
      for (const a of d.aliados.filter((x) => x.estado === 'pendiente')) {
        expect(
          d.productos.some((p) => p.aliadoId === a.id),
          a.slug,
        ).toBe(false);
        expect(
          d.pedidos.some((p) => p.aliadoId === a.id),
          a.slug,
        ).toBe(false);
      }
    });

    it('los suspendidos tienen pedidos solo anteriores a su suspensión', () => {
      for (const a of d.aliados.filter((x) => x.estado === 'suspendido')) {
        const desde = a.suspendidoEn ? desdeIso(a.suspendidoEn) : Number.POSITIVE_INFINITY;
        expect(a.motivoSuspension).toBeTruthy();
        for (const p of d.pedidos.filter((x) => x.aliadoId === a.id)) expect(desdeIso(p.creadoEn)).toBeLessThan(desde);
      }
    });
  });

  describe('catálogo', () => {
    it('≥ 1600 productos activos de aliados aprobados, todos de su aliado y de una categoría que este vende', () => {
      const aliados = porId(d.aliados);
      const activos = d.productos.filter((p) => p.activo && aliados.get(p.aliadoId)?.estado === 'aprobado');
      expect(activos.length).toBeGreaterThanOrEqual(1600);
      for (const p of d.productos) {
        const a = aliados.get(p.aliadoId);
        expect(a, p.slug).toBeDefined();
        expect(a?.categoriaIds, p.slug).toContain(p.categoriaId);
        expect(p.imagen).toBeNull();
      }
      expect(new Set(d.productos.map((p) => p.categoriaId)).size).toBe(7);
      expect(new Set(d.productos.map((p) => p.slug)).size).toBe(d.productos.length);
    });

    it('cada grupo de comparación lo ofrecen entre 2 y 6 proveedores aprobados, incluidos los grupos del juego base', () => {
      const aliados = porId(d.aliados);
      const grupos = new Map<string, Set<string>>();
      for (const p of d.productos) {
        if (!p.activo || aliados.get(p.aliadoId)?.estado !== 'aprobado') continue;
        grupos.set(p.grupoComparacion, (grupos.get(p.grupoComparacion) ?? new Set()).add(p.aliadoId));
      }
      for (const [g, proveedores] of grupos) {
        expect(proveedores.size, g).toBeGreaterThanOrEqual(2);
        expect(proveedores.size, g).toBeLessThanOrEqual(6);
      }
      for (const g of new Set(base.productos.map((p) => p.grupoComparacion)))
        expect(grupos.get(g)?.size, g).toBeGreaterThanOrEqual(2);
    });

    it('1–2 unidades por producto, una sola principal, tramos de volumen decrecientes e inventario coherente', () => {
      let conTramos = 0;
      for (const p of d.productos) {
        expect(p.unidades.length).toBeGreaterThanOrEqual(1);
        expect(p.unidades.length).toBeLessThanOrEqual(2);
        expect(p.unidades.filter((u) => u.esPrincipal)).toHaveLength(1);
        expect(new Set(p.unidades.map((u) => u.abreviatura)).size).toBe(p.unidades.length);
        for (const u of p.unidades) {
          expect(u.precio).toBeGreaterThan(0);
          let anterior = u.precio;
          let minimo = 0;
          for (const t of u.preciosVolumen) {
            expect(t.cantidadMinima, p.slug).toBeGreaterThan(minimo);
            expect(t.precio, p.slug).toBeLessThan(anterior);
            anterior = t.precio;
            minimo = t.cantidadMinima;
          }
          if (u.preciosVolumen.length) conTramos++;
          expect(u.inventario.cantidad).toBeGreaterThanOrEqual(0);
          expect(desdeIso(u.inventario.actualizadoEn)).toBeLessThanOrEqual(AHORA);
        }
      }
      expect(conTramos).toBeGreaterThan(d.productos.length * 0.7);
    });

    it('hay productos agotados y con inventario bajo, y ~5 % destacados', () => {
      const unidades = d.productos.flatMap((p) => p.unidades);
      expect(unidades.filter((u) => u.inventario.cantidad === 0).length).toBeGreaterThan(50);
      expect(
        unidades.filter((u) => u.inventario.cantidad > 0 && u.inventario.cantidad <= u.inventario.umbralBajo).length,
      ).toBeGreaterThan(50);
      const fraccion = d.productos.filter((p) => p.destacado).length / d.productos.length;
      expect(fraccion).toBeGreaterThan(0.03);
      expect(fraccion).toBeLessThan(0.09);
    });

    it('los precios de un mismo grupo varían entre proveedores sin desbocarse', () => {
      const porGrupo = new Map<string, number[]>();
      for (const p of d.productos) {
        const principal = p.unidades.find((u) => u.esPrincipal)?.precio ?? 0;
        porGrupo.set(p.grupoComparacion, [...(porGrupo.get(p.grupoComparacion) ?? []), principal]);
      }
      let conVariacion = 0;
      for (const [g, precios] of porGrupo) {
        const min = Math.min(...precios);
        const max = Math.max(...precios);
        expect(max / min, g).toBeLessThan(1.35);
        if (max > min) conVariacion++;
      }
      expect(conVariacion).toBeGreaterThan(porGrupo.size * 0.9);
    });
  });

  describe('pedidos', () => {
    it('≥ 700 pedidos, con códigos consecutivos tras los 10 del juego base', () => {
      expect(d.pedidos.length).toBeGreaterThanOrEqual(700);
      const codigos = d.pedidos.map((p) => Number(p.codigo.slice(-4))).sort((a, b) => a - b);
      codigos.forEach((n, i) => expect(n).toBe(i + 1));
      const nuevos = d.pedidos.filter((p) => Number(p.codigo.slice(-4)) > 10);
      for (const p of nuevos) {
        const t = desdeIso(p.creadoEn);
        expect(t).toBeGreaterThanOrEqual(Date.UTC(2026, 4, 1));
        expect(t).toBeLessThan(Date.UTC(2026, 10, 4, 0, 0));
      }
    });

    it('todos los estados, con ≈ 55 % entregados', () => {
      const estados = new Set(d.pedidos.map((p) => p.estado));
      expect(estados.size).toBe(8);
      const entregados = d.pedidos.filter((p) => p.estado === 'entregado').length / d.pedidos.length;
      expect(entregados).toBeGreaterThan(0.5);
      expect(entregados).toBeLessThan(0.6);
      for (const e of estados) expect(d.pedidos.filter((p) => p.estado === e).length, e).toBeGreaterThanOrEqual(10);
    });

    it('totales coherentes: ítems, subtotal, transporte y total (los CHECK de la base los exigen)', () => {
      for (const p of d.pedidos) {
        expect(p.total, p.codigo).toBe(p.subtotal + p.costoTransporte);
        expect(p.subtotal, p.codigo).toBe(p.items.reduce((s, i) => s + i.subtotal, 0));
        expect(p.items.length).toBeGreaterThanOrEqual(1);
        expect(p.items.length).toBeLessThanOrEqual(4);
        for (const i of p.items) expect(i.subtotal, p.codigo).toBe(i.cantidad * i.precioUnitario);
      }
    });

    it('solo usa productos del aliado, con precio por volumen y transporte de su cobertura', () => {
      const productos = porId(d.productos);
      const aliados = porId(d.aliados);
      for (const p of d.pedidos) {
        const a = aliados.get(p.aliadoId);
        const c = a?.cobertura.find((x) => x.municipioId === p.municipioEntregaId);
        expect(c, `${p.codigo} sin cobertura`).toBeDefined();
        expect(p.costoTransporte, p.codigo).toBe(c?.costoEnvio);
        for (const i of p.items) {
          const prod = productos.get(i.productoId);
          expect(prod?.aliadoId, p.codigo).toBe(p.aliadoId);
          const u = prod?.unidades.find((x) => x.id === i.unidadId);
          expect(u, p.codigo).toBeDefined();
          expect(i.precioUnitario, p.codigo).toBe(precioPorVolumen(u!, i.cantidad));
        }
      }
    });

    it('los eventos siguen la máquina de estados, con actores válidos y fechas crecientes hasta «hoy»', () => {
      const pedidos = porId(d.pedidos);
      const porPedido = new Map<string, (typeof d)['pedido-eventos']>();
      for (const e of d['pedido-eventos']) porPedido.set(e.pedidoId, [...(porPedido.get(e.pedidoId) ?? []), e]);
      expect(porPedido.size).toBe(d.pedidos.length);
      for (const [pedidoId, eventos] of porPedido) {
        const pedido = pedidos.get(pedidoId) as PedidoJson;
        const aliado = d.aliados.find((a) => a.id === pedido.aliadoId);
        expect(eventos[0]).toMatchObject({
          estado: 'creado',
          estadoAnterior: null,
          actorRol: 'comprador',
          actorId: pedido.compradorId,
        });
        eventos.forEach((e, i) => {
          if (i > 0) {
            const previo = eventos[i - 1]!;
            expect(e.estadoAnterior, pedido.codigo).toBe(previo.estado);
            expect(TRANSICIONES[previo.estado]?.[e.estado], `${pedido.codigo} ${previo.estado}→${e.estado}`).toContain(
              e.actorRol,
            );
            expect(desdeIso(e.creadoEn), pedido.codigo).toBeGreaterThan(desdeIso(previo.creadoEn));
            if (e.actorRol === 'vendedor') expect(e.actorId).toBe(aliado?.usuarioId);
            if (['cancelado', 'rechazado', 'en_reclamacion', 'devuelto'].includes(e.estado))
              expect(e.nota, `${pedido.codigo} ${e.estado}`).toBeTruthy();
          }
          expect(desdeIso(e.creadoEn)).toBeLessThanOrEqual(AHORA);
        });
        expect(eventos[eventos.length - 1]?.estado).toBe(pedido.estado);
        expect(eventos[0]?.creadoEn).toBe(pedido.creadoEn);
        expect(eventos[eventos.length - 1]?.creadoEn).toBe(pedido.actualizadoEn);
      }
    });

    it('≥ 40 pedidos de origen cotización, cada uno con su cotización', () => {
      const cot = d.pedidos.filter((p) => p.origen === 'cotizacion');
      expect(cot.length).toBeGreaterThanOrEqual(40);
      for (const p of cot) {
        const c = d.cotizaciones.find((x) => x.pedidoId === p.id);
        expect(c, p.codigo).toBeDefined();
        expect(c).toMatchObject({
          compradorId: p.compradorId,
          aliadoId: p.aliadoId,
          subtotal: p.subtotal,
          transporteEstimado: p.costoTransporte,
          totalEstimado: p.total,
        });
        expect(c?.items).toHaveLength(p.items.length);
      }
      for (const c of d.cotizaciones) {
        expect(c.subtotal).toBe(c.items.reduce((s, i) => s + i.subtotal, 0));
        expect(c.totalEstimado).toBe(c.subtotal + c.transporteEstimado);
        expect(desdeIso(c.vigenteHasta)).toBeGreaterThan(desdeIso(c.creadoEn));
      }
      expect(new Set(d.cotizaciones.map((c) => c.codigo)).size).toBe(d.cotizaciones.length);
    });

    it('un pago por pedido a lo sumo, con el estado que corresponde al avance', () => {
      const pagos = new Map<string, typeof d.pagos>();
      for (const g of d.pagos) pagos.set(g.pedidoId, [...(pagos.get(g.pedidoId) ?? []), g]);
      for (const p of d.pedidos) {
        const lista = pagos.get(p.id) ?? [];
        expect(lista.length, p.codigo).toBeLessThanOrEqual(1);
        const eventos = d['pedido-eventos'].filter((e) => e.pedidoId === p.id).map((e) => e.estado);
        const [pago] = lista;
        if (eventos.includes('confirmado')) expect(pago?.estado, p.codigo).toBe('confirmado');
        if (p.estado === 'aceptado') expect(pago?.estado, p.codigo).toBe('pendiente');
        if (p.estado === 'creado' || p.estado === 'rechazado') expect(pago, p.codigo).toBeUndefined();
        if (pago) {
          expect(pago.valor).toBe(p.total);
          expect(desdeIso(pago.fecha)).toBeGreaterThanOrEqual(desdeIso(p.creadoEn));
        }
      }
    });
  });

  describe('comisiones y liquidaciones', () => {
    it('el porcentaje sale de la regla aliado → categoría → operación → global y el valor es round(base × %)', () => {
      const pedidos = porId(d.pedidos);
      for (const c of d.comisiones) {
        const p = pedidos.get(c.pedidoId) as PedidoJson;
        expect(c.porcentaje, p.codigo).toBe(
          resolverPorcentaje(d['comision-config'], {
            aliadoId: c.aliadoId,
            categoriaId: c.categoriaId,
            origen: p.origen,
          }),
        );
        if (c.estado === 'anulada') {
          expect(c).toMatchObject({ valor: 0, netoAliado: 0 });
        } else {
          expect(c.valor, p.codigo).toBe(calcularComision(c.base, c.porcentaje).valor);
          expect(c.netoAliado, p.codigo).toBe(c.base - c.valor);
        }
        if (c.estado !== 'ajustada') expect(c.base, p.codigo).toBe(p.subtotal);
        else expect(c.base).toBeLessThan(p.subtotal);
        expect(p.comision).toMatchObject({
          id: c.id,
          porcentaje: c.porcentaje,
          valor: c.valor,
          netoAliado: c.netoAliado,
          estado: c.estado,
        });
      }
    });

    it('hay reglas de comisión propias de aliados y categorías, una sola activa por objetivo', () => {
      const activas = d['comision-config'].filter((c) => c.activo);
      expect(activas.filter((c) => c.alcance === 'aliado').length).toBeGreaterThanOrEqual(5);
      expect(activas.filter((c) => c.alcance === 'categoria').length).toBeGreaterThanOrEqual(2);
      expect(d['comision-config'].some((c) => !c.activo)).toBe(true);
      const claves = activas.map(
        (c) => `${c.alcance}:${c.aliadoId ?? ''}:${c.categoriaId ?? ''}:${c.tipoOperacion ?? ''}`,
      );
      expect(new Set(claves).size).toBe(claves.length);
    });

    it('el estado de la comisión corresponde al del pedido y los cinco estados aparecen', () => {
      const pedidos = porId(d.pedidos);
      const esperado: Record<string, readonly string[]> = {
        creado: ['pendiente'],
        aceptado: ['pendiente'],
        confirmado: ['pendiente'],
        en_reclamacion: ['pendiente'],
        cancelado: ['anulada'],
        rechazado: ['anulada'],
        entregado: ['confirmada', 'pagada'],
        devuelto: ['anulada', 'ajustada'],
      };
      for (const c of d.comisiones)
        expect(esperado[(pedidos.get(c.pedidoId) as PedidoJson).estado], c.pedidoCodigo).toContain(c.estado);
      expect(new Set(d.comisiones.map((c) => c.estado))).toEqual(
        new Set(['pendiente', 'confirmada', 'ajustada', 'pagada', 'anulada']),
      );
    });

    it('cada liquidación suma exactamente las comisiones que contiene', () => {
      for (const l of d.liquidaciones) {
        const cs = d.comisiones.filter((c) => c.liquidacionId === l.id);
        expect(l.numPedidos, l.id).toBe(cs.length);
        expect(l.totalVentas, l.id).toBe(cs.reduce((s, c) => s + c.base, 0));
        expect(l.totalComisiones, l.id).toBe(cs.reduce((s, c) => s + c.valor, 0));
        expect(l.netoAliado, l.id).toBe(cs.reduce((s, c) => s + c.netoAliado, 0));
        expect(l.totalVentas - l.totalComisiones).toBe(l.netoAliado);
        for (const c of cs) {
          expect(c.aliadoId).toBe(l.aliadoId);
          expect(['confirmada', 'ajustada', 'pagada']).toContain(c.estado);
          if (l.estado === 'pagada') expect(c.estado).not.toBe('confirmada');
        }
        expect((l.estado === 'pagada') === (l.pagadaEn !== undefined)).toBe(true);
      }
    });

    it('liquidaciones mensuales: pagadas hasta septiembre, una sola abierta por aliado y mes, la del mes corriente abierta', () => {
      const abiertas = d.liquidaciones.filter((l) => l.estado === 'abierta');
      const claves = abiertas.map((l) => `${l.aliadoId}:${l.periodo}`);
      expect(new Set(claves).size).toBe(claves.length);
      expect(d.liquidaciones.filter((l) => l.estado === 'pagada').length).toBeGreaterThan(50);
      const meses = new Set(d.liquidaciones.map((l) => l.periodo));
      for (const m of ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'])
        expect(meses.has(m), m).toBe(true);
      for (const l of d.liquidaciones) {
        if (l.periodo === '2026-11') expect(l.estado).toBe('abierta');
        if (
          l.periodo <= '2026-09' &&
          !['agro-tres-hermanos', 'distribuciones-don-eliseo'].some((k) => uuid(`aliado:${k}`) === l.aliadoId)
        )
          expect(l.estado).toBe('pagada');
        if (l.pagadaEn) expect(desdeIso(l.pagadaEn)).toBeLessThanOrEqual(AHORA);
      }
    });
  });

  describe('calificaciones, favoritos y listas', () => {
    it('≥ 900 calificaciones válidas, sin duplicar comprador y producto', () => {
      expect(d.calificaciones.length).toBeGreaterThanOrEqual(900);
      const claves = d.calificaciones.map((c) => `${c.compradorId}:${c.productoId ?? c.aliadoId}`);
      expect(new Set(claves).size).toBe(claves.length);
      const productos = porId(d.productos);
      for (const c of d.calificaciones) {
        expect(c.puntaje).toBeGreaterThanOrEqual(1);
        expect(c.puntaje).toBeLessThanOrEqual(5);
        expect(c.comentario.length).toBeGreaterThan(10);
        expect(desdeIso(c.creadoEn)).toBeLessThanOrEqual(AHORA);
        if (c.productoId) expect(productos.get(c.productoId)?.aliadoId).toBe(c.aliadoId);
      }
    });

    it('los promedios de aliados y productos están recalculados', () => {
      for (const a of d.aliados) {
        const mias = d.calificaciones.filter((c) => c.aliadoId === a.id).map((c) => c.puntaje);
        expect(a.numCalificaciones, a.slug).toBe(mias.length);
        expect(a.calificacion, a.slug).toBe(promedio(mias));
      }
      for (const p of d.productos) {
        const mias = d.calificaciones.filter((c) => c.productoId === p.id).map((c) => c.puntaje);
        expect(p.numCalificaciones, p.slug).toBe(mias.length);
        if (mias.length) expect(p.calificacion, p.slug).toBe(promedio(mias));
      }
    });

    it('≥ 200 favoritos y ≥ 25 listas recurrentes consistentes', () => {
      expect(d.favoritos.length).toBeGreaterThanOrEqual(200);
      const claves = d.favoritos.map((f) => `${f.usuarioId}:${f.productoId}`);
      expect(new Set(claves).size).toBe(claves.length);
      const productos = porId(d.productos);
      const usuarios = porId(d.usuarios);
      for (const f of d.favoritos) {
        expect(productos.has(f.productoId)).toBe(true);
        expect(usuarios.has(f.usuarioId)).toBe(true);
      }
      expect(d['listas-recurrentes'].length).toBeGreaterThanOrEqual(25);
      for (const l of d['listas-recurrentes']) {
        expect(l.items.length).toBeGreaterThanOrEqual(1);
        for (const it of l.items)
          expect(productos.get(it.productoId)?.unidades.some((u) => u.id === it.unidadId)).toBe(true);
      }
    });
  });
});

describe('piezas del generador', () => {
  it('el hash de la clave de demostración corresponde a «demo1234»', async () => {
    expect(await bcrypt.compare(CLAVE_DEMO, HASH_CLAVE_DEMO)).toBe(true);
  });

  it('uuid() reproduce los identificadores del juego base del front', () => {
    expect(uuid('dep:antioquia')).toBe('4ab273b4-ae5f-56a2-add6-544657ae311a');
    expect(uuid('mun:medellin')).toBe('869a65af-1b8c-529b-a6cd-d47b73efd805');
    expect(uuid('aliado:san-isidro')).toBe('081109b1-5368-51ed-b33a-c6b1d8ebad4a');
  });

  it('las cuotas de estados suman exactamente el total', () => {
    for (const n of [100, 700, 779, 780, 1001]) {
      expect([...repartirCuotas(n).values()].reduce((s, x) => s + x, 0)).toBe(n);
    }
  });

  it('el promedio redondea como PostgreSQL (mitad hacia arriba, sin errores de coma flotante)', () => {
    expect(promedio([])).toBe(0);
    expect(promedio([4, 5, 4, 4])).toBe(4.3);
    expect(promedio([5, 4, 4, 4, 4, 5, 5, 4, 5, 4, 4, 5, 4, 5, 4, 5, 4, 4, 4, 4])).toBe(4.4);
    expect(promedio([1, 2])).toBe(1.5);
  });

  it('la resolución de comisión prefiere aliado, luego categoría, operación y global; ignora las inactivas', () => {
    const cfg = (
      alcance: string,
      porcentaje: number,
      extra: Record<string, string | boolean> = {},
    ): ConjuntoDatos['comision-config'][number] => ({
      id: `${alcance}${porcentaje}`,
      alcance,
      porcentaje,
      activo: true,
      actualizadoEn: '',
      ...extra,
    });
    const reglas = [
      cfg('global', 3),
      cfg('operacion', 3.5, { tipoOperacion: 'cotizacion' }),
      cfg('categoria', 4, { categoriaId: 'c1' }),
      cfg('aliado', 2.5, { aliadoId: 'a1' }),
      cfg('aliado', 9, { aliadoId: 'a2', activo: false }),
    ];
    expect(resolverPorcentaje(reglas, { aliadoId: 'a1', categoriaId: 'c1', origen: 'cotizacion' })).toBe(2.5);
    expect(resolverPorcentaje(reglas, { aliadoId: 'a9', categoriaId: 'c1', origen: 'cotizacion' })).toBe(4);
    expect(resolverPorcentaje(reglas, { aliadoId: 'a9', categoriaId: 'c9', origen: 'cotizacion' })).toBe(3.5);
    expect(resolverPorcentaje(reglas, { aliadoId: 'a2', categoriaId: 'c9', origen: 'carrito' })).toBe(3);
    expect(calcularComision(2_000_000, 3)).toEqual({ valor: 60_000, netoAliado: 1_940_000 });
  });
});
