/**
 * Etapa 3 del generador: pedidos (con ítems, eventos, pagos y comisiones), cotizaciones y liquidaciones.
 * Las reglas son las del juego base y las del backend: máquina de estados con actores válidos, precio por volumen,
 * transporte desde la cobertura del aliado, comisión aliado → categoría → operación → global y liquidaciones
 * mensuales por aliado que suman exactamente sus comisiones.
 */
import type { Azar } from './azar.js';
import { uuid } from './ids.js';
import { AFINIDAD_PERFIL, type MetaAliado, type MetaProducto, type Mundo, type RegistroPedido } from './mundo.js';
import {
  NOTAS_ACEPTADO,
  NOTAS_CANCELA_ADMIN,
  NOTAS_CANCELA_COMPRADOR,
  NOTAS_CANCELA_VENDEDOR,
  NOTAS_CONFIRMADO,
  NOTAS_DEVUELTO_TOTAL,
  NOTAS_ENTREGADO,
  NOTAS_PEDIDO,
  NOTAS_RECHAZADO,
  NOTAS_RECLAMACION,
  NOTAS_RECLAMACION_RESUELTA,
} from './nombres.js';
import { calcularComision, resolverPorcentaje } from './reglas-comision.js';
import { AHORA, DIA, HORA, MIN, enHorario, iso, ms, periodoDe } from './tiempo.js';
import type {
  ComisionJson,
  CotizacionJson,
  LiquidacionJson,
  PagoJson,
  PedidoEventoJson,
  PedidoItemJson,
  PedidoJson,
  SlugCategoria,
  UnidadJson,
  UsuarioJson,
} from './tipos.js';
import { distanciaKm } from './geografia.js';

export const NUM_PEDIDOS_NUEVOS = 780;
/** Los 10 pedidos del juego base ocupan ZA-2026-0001…0010. */
export const PRIMER_NUMERO_NUEVO = 11;
export const NUM_COTIZACIONES_SUELTAS = 36;
const FRACCION_COTIZACION = 0.08;
/** Peso de cada tamaño de tienda al elegir con quién compra un comprador (más parejo que al repartir el catálogo). */
const PESO_PEDIDOS = { grande: 1.8, mediano: 1.2, pequeno: 0.8 } as const;

type Estado =
  'creado' | 'aceptado' | 'rechazado' | 'confirmado' | 'entregado' | 'cancelado' | 'devuelto' | 'en_reclamacion';
type Actor = 'comprador' | 'vendedor' | 'admin';

const CUOTAS: readonly (readonly [Estado, number])[] = [
  ['entregado', 0.55],
  ['confirmado', 0.07],
  ['aceptado', 0.065],
  ['creado', 0.065],
  ['cancelado', 0.085],
  ['rechazado', 0.06],
  ['devuelto', 0.045],
  ['en_reclamacion', 0.06],
];

const INICIO = ms('2026-05-04 07:00');
const FIN_CREACION = ms('2026-11-03 20:00');
/** Ningún evento puede ser posterior a «ahora». */
const LIMITE = AHORA - 15 * MIN;

const VENTANAS: Readonly<Record<Estado, readonly [number, number]>> = {
  entregado: [INICIO, ms('2026-10-30 12:00')],
  devuelto: [INICIO + 5 * DIA, ms('2026-10-22 12:00')],
  en_reclamacion: [ms('2026-08-15 08:00'), ms('2026-10-28 12:00')],
  cancelado: [INICIO, FIN_CREACION],
  rechazado: [INICIO, FIN_CREACION],
  confirmado: [ms('2026-09-28 08:00'), ms('2026-11-03 10:00')],
  aceptado: [ms('2026-10-08 08:00'), ms('2026-11-03 16:00')],
  creado: [ms('2026-10-21 08:00'), FIN_CREACION],
};

interface EventoPlan {
  estado: Estado;
  t: number;
  actor: Actor;
  nota?: string;
}

/** Reparte `total` según las cuotas (método del resto mayor): la suma es siempre exacta. */
export function repartirCuotas(total: number): Map<Estado, number> {
  const base = CUOTAS.map(([e, f]) => ({ e, n: Math.floor(total * f), r: total * f - Math.floor(total * f) }));
  let faltan = total - base.reduce((s, x) => s + x.n, 0);
  for (const x of [...base].sort((a, b) => b.r - a.r)) {
    if (faltan <= 0) break;
    x.n += 1;
    faltan -= 1;
  }
  return new Map(base.map((x) => [x.e, x.n]));
}

/** Precio unitario aplicable por volumen (la misma regla del front y del backend). */
export function precioPorVolumen(unidad: Pick<UnidadJson, 'precio' | 'preciosVolumen'>, cantidad: number): number {
  const tramo = [...unidad.preciosVolumen]
    .filter((p) => cantidad >= p.cantidadMinima)
    .sort((a, b) => b.cantidadMinima - a.cantidadMinima)[0];
  return tramo ? tramo.precio : unidad.precio;
}

const pad = (n: number, largo = 4): string => String(n).padStart(largo, '0');

/** Fecha con densidad creciente (el marketplace crece) dentro de [desde, hasta]. */
function fechaCreciente(azar: Azar, desde: number, hasta: number): number {
  for (let i = 0; i < 200; i++) {
    const t = desde + azar.siguiente() * (hasta - desde);
    const x = (t - INICIO) / (FIN_CREACION - INICIO);
    if (azar.siguiente() < (1 + 0.8 * x) / 1.8) return t;
  }
  return desde;
}

function horaDelDia(azar: Azar, t: number): number {
  const dia = t - (t % DIA);
  return dia + azar.entero(6 * 60, 21 * 60) * MIN;
}

interface Linea {
  eventos: EventoPlan[];
  /** Instante de la última entrega. */
  entregadoMs: number | null;
  reclamo: boolean;
  /** Para `devuelto`: porción del pedido devuelta (1 = total). */
  devolucionTotal: boolean;
}

export function generarPedidos(mundo: Mundo): void {
  const azar = mundo.azar.derivar('pedidos');
  const { datos, aliados, compradores } = mundo;

  // ── índices ──
  const productosDeAliado = new Map<string, MetaProducto[]>();
  for (const m of mundo.metaProductos.values()) {
    if (!m.producto.activo) continue;
    const lista = productosDeAliado.get(m.aliado.json.id) ?? [];
    lista.push(m);
    productosDeAliado.set(m.aliado.json.id, lista);
  }
  const coberturaDe = new Map(
    aliados.map((a) => [a.json.id, new Map(a.json.cobertura.map((c) => [c.municipioId, c]))]),
  );
  const escalaComprador = new Map(compradores.map((c) => [c.json.id, Math.exp(azar.real(-0.7, 0.9))]));
  const pedidosPrevios = new Map<string, number>();
  const aliadosUsados = new Map<string, Map<string, number>>();
  const pedidosPorAliado = new Map<string, number>();
  const vendedorDe = (a: MetaAliado): UsuarioJson => a.vendedor;

  // ── plan: estado y fecha de creación de cada pedido, en orden cronológico ──
  const cuotas = repartirCuotas(NUM_PEDIDOS_NUEVOS);
  const planes: { estado: Estado; creado: number }[] = [];
  for (const [estado, n] of cuotas) {
    for (let i = 0; i < n; i++) {
      let [desde, hasta] = VENTANAS[estado];
      if (estado === 'creado' && azar.prob(0.12)) [desde, hasta] = [ms('2026-09-25 08:00'), ms('2026-10-20 20:00')];
      planes.push({ estado, creado: horaDelDia(azar, fechaCreciente(azar, desde, hasta)) });
    }
  }
  planes.sort((a, b) => a.creado - b.creado || a.estado.localeCompare(b.estado));
  const indicesCotizacion = new Set(
    azar.muestra(
      planes.map((_, i) => i),
      Math.round(NUM_PEDIDOS_NUEVOS * FRACCION_COTIZACION),
    ),
  );
  const indicesReclamoResuelto = new Set(
    azar.muestra(
      planes.map((p, i) => (p.estado === 'entregado' ? i : -1)).filter((i) => i >= 0),
      16,
    ),
  );

  const configs = datos['comision-config'];

  planes.forEach((plan, indice) => {
    const numero = PRIMER_NUMERO_NUEVO + indice;
    const codigo = `ZA-2026-${pad(numero)}`;
    const creado = plan.creado;
    const rng = azar.derivar(`pedido:${numero}`);

    // ── comprador ──
    const posibles = compradores.filter((c) => c.creadoMs + DIA <= creado);
    // Los clientes recurrentes pesan más, pero quien aún no ha comprado nunca tiene prioridad para que todos estrenen.
    const comprador = rng.ponderado(posibles, (c) => {
      const previos = pedidosPrevios.get(c.json.id) ?? 0;
      return previos === 0 ? 6 : 1 + 0.8 * previos;
    });
    pedidosPrevios.set(comprador.json.id, (pedidosPrevios.get(comprador.json.id) ?? 0) + 1);

    // ── aliado que cubre el municipio del comprador ──
    const [catPrincipal, catsSecundarias] = AFINIDAD_PERFIL[comprador.perfil];
    const usados = aliadosUsados.get(comprador.json.id) ?? new Map<string, number>();
    const tieneStock = (m: MetaProducto): boolean =>
      m.creadoMs <= creado && m.producto.unidades.some((u) => u.inventario.cantidad > 0);
    const candidatos = aliados
      .map((a) => {
        if (a.estado === 'pendiente') return null;
        if (a.altaMs + 10 * DIA > creado) return null;
        if (a.suspendidoMs !== null && creado > a.suspendidoMs - 2 * DIA) return null;
        if (!coberturaDe.get(a.json.id)?.has(comprador.municipio.id)) return null;
        const productos = (productosDeAliado.get(a.json.id) ?? []).filter(tieneStock);
        if (!productos.length) return null;
        const hayPrincipal = productos.some((p) => p.categoria === catPrincipal);
        const haySecundaria = productos.some((p) => catsSecundarias.includes(p.categoria));
        const afinidad = 0.25 + (hayPrincipal ? 4 : 0) + (haySecundaria ? 1.2 : 0);
        // Prefiere lo cercano (cae rápido con la distancia), lo que ya le compró y, un poco, a quien aún tiene pocos pedidos.
        const cercania = 1 / (1 + (distanciaKm(a.municipio, comprador.municipio) / 80) ** 2);
        const refuerzo = 1 + 3 / (1 + (pedidosPorAliado.get(a.json.id) ?? 0));
        return {
          a,
          productos,
          peso: PESO_PEDIDOS[a.tam] * afinidad * cercania * refuerzo * (1 + 1.5 * (usados.get(a.json.id) ?? 0)),
        };
      })
      .filter((x): x is { a: MetaAliado; productos: MetaProducto[]; peso: number } => x !== null);
    if (!candidatos.length) throw new Error(`Ningún aliado cubre ${comprador.municipio.nombre} el ${iso(creado)}.`);
    const elegido = rng.ponderado(candidatos, (c) => c.peso);
    const aliado = elegido.a;
    usados.set(aliado.json.id, (usados.get(aliado.json.id) ?? 0) + 1);
    pedidosPorAliado.set(aliado.json.id, (pedidosPorAliado.get(aliado.json.id) ?? 0) + 1);
    aliadosUsados.set(comprador.json.id, usados);

    // ── ítems ──
    const pesoCategoria = (cat: SlugCategoria, primera?: SlugCategoria): number =>
      (cat === catPrincipal ? 6 : catsSecundarias.includes(cat) ? 2 : 0.4) * (primera && primera === cat ? 2 : 1);
    const numItems = rng.ponderado([1, 2, 3, 4], (n) => (n === 1 ? 0.38 : n === 2 ? 0.32 : n === 3 ? 0.2 : 0.1));
    const lineas: { meta: MetaProducto; unidad: UnidadJson; indiceUnidad: number; linea: PedidoItemJson }[] = [];
    let primera: SlugCategoria | undefined;
    for (let i = 0; i < numItems; i++) {
      const libres = elegido.productos.filter((p) => !lineas.some((l) => l.meta.producto.id === p.producto.id));
      if (!libres.length) break;
      const meta = rng.ponderado(libres, (p) => p.rotacion * pesoCategoria(p.categoria, primera));
      primera ??= meta.categoria;
      const conStock = meta.producto.unidades.map((u, j) => ({ u, j })).filter(({ u }) => u.inventario.cantidad > 0);
      const { u: unidad, j: indiceUnidad } =
        conStock.length > 1 && rng.prob(0.15) ? (conStock[1] ?? conStock[0]!) : conStock[0]!;
      const [lo, hi] = meta.rangosPedido[indiceUnidad] ?? [1, 8];
      const escala = escalaComprador.get(comprador.json.id) ?? 1;
      const crudo = Math.round(rng.logUniforme(lo, hi) * (hi >= 10 ? escala : Math.min(escala, 1.5)));
      const cantidad = Math.max(1, Math.min(crudo, Math.floor(hi * 1.5), unidad.inventario.cantidad));
      const precioUnitario = precioPorVolumen(unidad, cantidad);
      lineas.push({
        meta,
        unidad,
        indiceUnidad,
        linea: {
          id: uuid(`item:${numero}:${i}`),
          productoId: meta.producto.id,
          unidadId: unidad.id,
          nombreProducto: meta.producto.nombre,
          nombreUnidad: unidad.nombre,
          cantidad,
          precioUnitario,
          subtotal: precioUnitario * cantidad,
        },
      });
    }
    const items = lineas.map((l) => l.linea);
    const subtotal = items.reduce((s, x) => s + x.subtotal, 0);
    const cobertura = coberturaDe.get(aliado.json.id)?.get(comprador.municipio.id);
    if (!cobertura) throw new Error('Cobertura inexistente.');
    const envio = cobertura.costoEnvio;
    const total = subtotal + envio;

    // ── origen y método de pago ──
    const esCotizacion = indicesCotizacion.has(indice);
    const pagos = aliado.json.metodosPago;
    const metodo = rng.ponderado(pagos, (m) => {
      if (m === 'transferencia') return 6;
      if (m === 'acuerdo') return esCotizacion ? 6 : subtotal >= 1_500_000 ? 4 : 0.4;
      if (m === 'contraentrega') return cobertura.diasEntrega <= 2 ? 2 : 0.3;
      return subtotal <= 1_200_000 ? 1.5 : 0.2;
    });

    // ── línea de tiempo del pedido ──
    const linea = construirLinea(
      rng,
      plan.estado,
      creado,
      cobertura.diasEntrega,
      metodo,
      indicesReclamoResuelto.has(indice),
      esCotizacion,
    );
    const ultimo = linea.eventos[linea.eventos.length - 1];
    if (!ultimo) throw new Error('Pedido sin eventos.');

    const pedidoId = uuid(`pedido:${numero}`);
    const vendedor = vendedorDe(aliado);
    const quien = (actor: Actor): { id: string; nombre: string; rol: string } =>
      actor === 'comprador'
        ? { id: comprador.json.id, nombre: comprador.json.nombre, rol: 'comprador' }
        : actor === 'vendedor'
          ? { id: vendedor.id, nombre: vendedor.nombre, rol: 'vendedor' }
          : { id: mundo.admin.id, nombre: mundo.admin.nombre, rol: 'admin' };
    const eventos: PedidoEventoJson[] = linea.eventos.map((e, i) => {
      const q = quien(e.actor);
      return {
        id: uuid(`ev:${numero}:${i}`),
        pedidoId,
        estadoAnterior: i === 0 ? null : (linea.eventos[i - 1]?.estado ?? null),
        estado: e.estado,
        actorId: q.id,
        actorNombre: q.nombre,
        actorRol: q.rol,
        ...(e.nota ? { nota: e.nota } : {}),
        creadoEn: iso(e.t),
      };
    });

    // ── notas del comprador ──
    const notas = esCotizacion || rng.prob(0.2) ? rng.elegir(NOTAS_PEDIDO) : undefined;
    if (esCotizacion && eventos[0] && !eventos[0].nota) eventos[0].nota = 'Cotización enviada.';

    // ── comisión ──
    const categoriaPrimera = lineas[0]?.meta.categoria ?? 'agricultura';
    const categoriaId = mundo.categoriaId[categoriaPrimera];
    const origen = esCotizacion ? 'cotizacion' : 'carrito';
    const pct = resolverPorcentaje(configs, { aliadoId: aliado.json.id, categoriaId, origen });
    let baseCom = subtotal;
    let estadoCom: ComisionJson['estado'];
    let ajuste: { texto: string } | null = null;
    switch (plan.estado) {
      case 'entregado':
        estadoCom = 'confirmada';
        break;
      case 'cancelado':
      case 'rechazado':
        estadoCom = 'anulada';
        break;
      case 'devuelto':
        if (linea.devolucionTotal) estadoCom = 'anulada';
        else {
          estadoCom = 'ajustada';
          const mayor = [...lineas].sort((a, b) => b.linea.subtotal - a.linea.subtotal)[0];
          if (mayor) {
            const devueltas = Math.max(1, Math.round(mayor.linea.cantidad * rng.real(0.15, 0.6)));
            baseCom = subtotal - devueltas * mayor.linea.precioUnitario;
            ajuste = {
              texto: `Se devolvieron ${devueltas} unidades de «${mayor.linea.nombreProducto}» por producto en mal estado. Comisión ajustada.`,
            };
          }
        }
        break;
      default:
        estadoCom = 'pendiente';
    }
    if (estadoCom === 'ajustada' && ajuste) {
      const evDev = eventos[eventos.length - 1];
      if (evDev) evDev.nota = ajuste.texto;
    }
    const { valor, netoAliado } = calcularComision(baseCom, pct);
    const anulada = estadoCom === 'anulada';
    const comisionId = uuid(`comision:${numero}`);

    const pedido: PedidoJson = {
      id: pedidoId,
      codigo,
      origen,
      compradorId: comprador.json.id,
      compradorNombre: comprador.json.nombre,
      aliadoId: aliado.json.id,
      aliadoNombre: aliado.json.nombre,
      estado: ultimo.estado,
      items,
      subtotal,
      costoTransporte: envio,
      total,
      metodoPago: metodo,
      municipioEntregaId: comprador.municipio.id,
      municipioEntregaNombre: comprador.municipio.nombre,
      direccionEntrega: comprador.direccion,
      ...(notas ? { notas } : {}),
      comision: {
        id: comisionId,
        porcentaje: pct,
        valor: anulada ? 0 : valor,
        netoAliado: anulada ? 0 : netoAliado,
        estado: estadoCom,
      },
      creadoEn: iso(creado),
      actualizadoEn: iso(ultimo.t),
    };
    datos.pedidos.push(pedido);
    datos['pedido-eventos'].push(...eventos);

    // ── pago ──
    const evConfirmado = linea.eventos.find((e) => e.estado === 'confirmado');
    const evAceptado = linea.eventos.find((e) => e.estado === 'aceptado');
    const prefijo = metodo === 'transferencia' ? 'TRF' : metodo === 'acuerdo' ? 'ACU' : 'ENT';
    const base: Omit<PagoJson, 'estado' | 'fecha'> = { id: uuid(`pago:${numero}`), pedidoId, metodo, valor: total };
    if (evConfirmado) {
      datos.pagos.push({
        ...base,
        estado: 'confirmado',
        referencia: `${prefijo}-${900000 + numero * 17}`,
        fecha: iso(evConfirmado.t),
      });
    } else if (evAceptado) {
      datos.pagos.push({
        ...base,
        estado: plan.estado === 'aceptado' ? 'pendiente' : 'rechazado',
        fecha: iso(evAceptado.t),
      });
    }

    datos.comisiones.push({
      id: comisionId,
      pedidoId,
      pedidoCodigo: codigo,
      aliadoId: aliado.json.id,
      aliadoNombre: aliado.json.nombre,
      categoriaId,
      base: baseCom,
      porcentaje: pct,
      valor: anulada ? 0 : valor,
      netoAliado: anulada ? 0 : netoAliado,
      estado: estadoCom,
      creadoEn: iso(creado),
      actualizadoEn: iso(ultimo.t),
    });

    // ── cotización de origen ──
    if (esCotizacion) {
      const estadoCot: CotizacionJson['estado'] =
        plan.estado === 'creado'
          ? creado + 7 * DIA < AHORA
            ? 'vencida'
            : 'enviada'
          : plan.estado === 'rechazado' || plan.estado === 'cancelado'
            ? 'respondida'
            : 'aceptada';
      datos.cotizaciones.push({
        id: uuid(`cot:${numero}`),
        codigo: `CT-2026-${pad(numero)}`,
        compradorId: comprador.json.id,
        aliadoId: aliado.json.id,
        aliadoNombre: aliado.json.nombre,
        items: items.map(({ id: _id, ...resto }) => resto),
        municipioEntregaId: comprador.municipio.id,
        municipioEntregaNombre: comprador.municipio.nombre,
        subtotal,
        transporteEstimado: envio,
        totalEstimado: total,
        estado: estadoCot,
        pedidoId,
        ...(notas ? { notas } : {}),
        creadoEn: iso(creado),
        vigenteHasta: iso(creado + 7 * DIA),
      });
    }

    const reg: RegistroPedido = {
      json: pedido,
      comprador,
      aliado,
      items: lineas.map((l) => ({ meta: l.meta, cantidad: l.linea.cantidad })),
      entregadoMs: linea.entregadoMs,
      huboReclamo: linea.reclamo,
    };
    mundo.pedidos.push(reg);
  });

  generarCotizacionesSueltas(mundo, azar.derivar('cotizaciones-sueltas'), productosDeAliado, coberturaDe);
  generarLiquidaciones(mundo, azar.derivar('liquidaciones'));
}

// ───────────────────────────── línea de tiempo ─────────────────────────────
function construirLinea(
  rng: Azar,
  estado: Estado,
  creado: number,
  diasEntrega: number,
  metodo: string,
  reclamoResuelto: boolean,
  esCotizacion: boolean,
): Linea {
  // Duraciones en minutos entre un evento y el siguiente.
  const aceptar = rng.prob(0.12) ? rng.entero(24 * 60, 3 * 24 * 60) : rng.entero(25, 20 * 60);
  const confirmar =
    metodo === 'transferencia'
      ? rng.entero(60, 30 * 60)
      : metodo === 'acuerdo'
        ? rng.entero(30, 10 * 60)
        : rng.entero(60, 8 * 60);
  const entregar = Math.max(4 * 60, diasEntrega * 24 * 60 + rng.entero(-6 * 60, 30 * 60));
  const secuencia: { estado: Estado; actor: Actor; dur: number; nota?: string }[] = [];
  const notaDe = <T extends string>(xs: readonly T[], p = 1): string | undefined =>
    rng.prob(p) ? rng.elegir(xs) : undefined;
  const acepta = (): { estado: Estado; actor: Actor; dur: number; nota?: string } => ({
    estado: 'aceptado',
    actor: rng.prob(0.93) ? 'vendedor' : 'admin',
    dur: aceptar,
    nota: notaDe(NOTAS_ACEPTADO, 0.55),
  });
  const confirma = (): { estado: Estado; actor: Actor; dur: number; nota?: string } => ({
    estado: 'confirmado',
    actor: rng.prob(0.93) ? 'vendedor' : 'admin',
    dur: confirmar,
    nota: notaDe(NOTAS_CONFIRMADO[metodo] ?? NOTAS_CONFIRMADO['transferencia'] ?? [], 0.8),
  });
  const entrega = (): { estado: Estado; actor: Actor; dur: number; nota?: string } => ({
    estado: 'entregado',
    actor: rng.prob(0.95) ? 'vendedor' : 'admin',
    dur: entregar,
    nota: notaDe(NOTAS_ENTREGADO, 0.6),
  });
  let devolucionTotal = false;

  switch (estado) {
    case 'creado':
      break;
    case 'aceptado':
      secuencia.push(acepta());
      break;
    case 'confirmado':
      secuencia.push(acepta(), confirma());
      break;
    case 'entregado':
      secuencia.push(acepta(), confirma(), entrega());
      if (reclamoResuelto) {
        secuencia.push(
          {
            estado: 'en_reclamacion',
            actor: rng.prob(0.85) ? 'comprador' : 'admin',
            dur: rng.entero(24 * 60, 5 * 24 * 60),
            nota: rng.elegir(NOTAS_RECLAMACION),
          },
          {
            estado: 'entregado',
            actor: rng.prob(0.7) ? 'vendedor' : 'admin',
            dur: rng.entero(24 * 60, 6 * 24 * 60),
            nota: rng.elegir(NOTAS_RECLAMACION_RESUELTA),
          },
        );
      }
      break;
    case 'en_reclamacion':
      secuencia.push(acepta(), confirma(), entrega(), {
        estado: 'en_reclamacion',
        actor: rng.prob(0.85) ? 'comprador' : 'admin',
        dur: rng.entero(24 * 60, 5 * 24 * 60),
        nota: rng.elegir(NOTAS_RECLAMACION),
      });
      break;
    case 'devuelto': {
      secuencia.push(acepta(), confirma(), entrega());
      devolucionTotal = rng.prob(0.6);
      if (rng.prob(0.35)) {
        secuencia.push({
          estado: 'en_reclamacion',
          actor: 'comprador',
          dur: rng.entero(24 * 60, 5 * 24 * 60),
          nota: rng.elegir(NOTAS_RECLAMACION),
        });
      }
      secuencia.push({
        estado: 'devuelto',
        actor: rng.prob(0.7) ? 'vendedor' : 'admin',
        dur: rng.entero(24 * 60, 6 * 24 * 60),
        nota: devolucionTotal ? rng.elegir(NOTAS_DEVUELTO_TOTAL) : 'Devolución parcial aceptada por el proveedor.',
      });
      break;
    }
    case 'rechazado':
      secuencia.push({
        estado: 'rechazado',
        actor: rng.prob(0.95) ? 'vendedor' : 'admin',
        dur: rng.entero(60, 30 * 60),
        nota: rng.elegir(NOTAS_RECHAZADO),
      });
      break;
    case 'cancelado': {
      const desde = rng.ponderado(['creado', 'aceptado', 'confirmado'] as const, (d) =>
        d === 'creado' ? 0.45 : d === 'aceptado' ? 0.35 : 0.2,
      );
      if (desde === 'creado') {
        secuencia.push({
          estado: 'cancelado',
          actor: 'comprador',
          dur: rng.entero(60, 48 * 60),
          nota: rng.elegir(NOTAS_CANCELA_COMPRADOR),
        });
      } else if (desde === 'aceptado') {
        const quien = rng.ponderado(['comprador', 'vendedor', 'admin'] as const, (a) =>
          a === 'comprador' ? 0.55 : a === 'vendedor' ? 0.3 : 0.15,
        );
        const nota =
          quien === 'comprador'
            ? rng.elegir(NOTAS_CANCELA_COMPRADOR)
            : quien === 'vendedor'
              ? rng.elegir(NOTAS_CANCELA_VENDEDOR)
              : rng.elegir(NOTAS_CANCELA_ADMIN);
        secuencia.push(acepta(), { estado: 'cancelado', actor: quien, dur: rng.entero(120, 60 * 60), nota });
      } else {
        const quien = rng.prob(0.7) ? 'vendedor' : 'admin';
        secuencia.push(acepta(), confirma(), {
          estado: 'cancelado',
          actor: quien,
          dur: rng.entero(4 * 60, 72 * 60),
          nota: quien === 'vendedor' ? rng.elegir(NOTAS_CANCELA_VENDEDOR) : rng.elegir(NOTAS_CANCELA_ADMIN),
        });
      }
      break;
    }
  }

  // Instantes acumulados; las acciones del proveedor caen en horario laboral.
  let t = creado;
  const eventos: EventoPlan[] = [
    { estado: 'creado', t, actor: 'comprador', ...(esCotizacion ? { nota: 'Cotización enviada.' } : {}) },
  ];
  for (const paso of secuencia) {
    t += paso.dur * MIN;
    const instante = paso.actor === 'comprador' ? t : enHorario(t, rng.entero(0, 50));
    eventos.push({
      estado: paso.estado,
      t: Math.max(instante, (eventos[eventos.length - 1]?.t ?? creado) + 5 * MIN),
      actor: paso.actor,
      ...(paso.nota ? { nota: paso.nota } : {}),
    });
  }
  // Si algún evento quedó en el futuro, se comprime todo el avance para que termine antes de «ahora».
  const final = eventos[eventos.length - 1]?.t ?? creado;
  if (final > LIMITE) {
    const f = Math.max(0.02, (LIMITE - creado) / (final - creado));
    let previo = creado;
    for (const e of eventos.slice(1)) {
      e.t = Math.max(previo + 5 * MIN, creado + Math.floor((e.t - creado) * f));
      previo = e.t;
    }
  }
  const entregas = eventos.filter((e) => e.estado === 'entregado');
  const reclamo = eventos.some((e) => e.estado === 'en_reclamacion');
  return {
    eventos,
    entregadoMs: entregas.length ? (entregas[entregas.length - 1]?.t ?? null) : null,
    reclamo,
    devolucionTotal,
  };
}

// ───────────────────────────── cotizaciones que no se convirtieron en pedido ─────────────────────────────
function generarCotizacionesSueltas(
  mundo: Mundo,
  azar: Azar,
  productosDeAliado: Map<string, MetaProducto[]>,
  coberturaDe: Map<string, Map<string, { municipioId: string; costoEnvio: number; diasEntrega: number }>>,
): void {
  const { datos, compradores, aliados } = mundo;
  for (let i = 0; i < NUM_COTIZACIONES_SUELTAS; i++) {
    const rng = azar.derivar(`cot:${i}`);
    const creado = horaDelDia(
      rng,
      ms('2026-08-10 08:00') + Math.floor(rng.siguiente() * (ms('2026-11-03 12:00') - ms('2026-08-10 08:00'))),
    );
    const comprador = rng.elegir(compradores.filter((c) => c.creadoMs + DIA <= creado));
    const opciones = aliados.filter(
      (a) =>
        a.estado === 'aprobado' &&
        a.altaMs + 10 * DIA <= creado &&
        coberturaDe.get(a.json.id)?.has(comprador.municipio.id),
    );
    const aliado = rng.elegir(opciones);
    const cobertura = coberturaDe.get(aliado.json.id)?.get(comprador.municipio.id);
    const productos = (productosDeAliado.get(aliado.json.id) ?? []).filter(
      (p) => p.creadoMs <= creado && p.producto.unidades.some((u) => u.inventario.cantidad > 0),
    );
    if (!cobertura || !productos.length) continue;
    const [catPrincipal, secundarias] = AFINIDAD_PERFIL[comprador.perfil];
    const items: CotizacionJson['items'] = [];
    for (let k = 0; k < rng.entero(1, 3); k++) {
      const libres = productos.filter((p) => !items.some((x) => x.productoId === p.producto.id));
      if (!libres.length) break;
      const meta = rng.ponderado(
        libres,
        (p) => p.rotacion * (p.categoria === catPrincipal ? 6 : secundarias.includes(p.categoria) ? 2 : 0.4),
      );
      const unidad = meta.producto.unidades.find((u) => u.inventario.cantidad > 0) ?? meta.producto.unidades[0];
      if (!unidad) continue;
      const [lo, hi] = meta.rangosPedido[meta.producto.unidades.indexOf(unidad)] ?? [1, 8];
      const cantidad = Math.max(1, Math.min(rng.logUniforme(lo, hi), unidad.inventario.cantidad));
      const precioUnitario = precioPorVolumen(unidad, cantidad);
      items.push({
        productoId: meta.producto.id,
        unidadId: unidad.id,
        nombreProducto: meta.producto.nombre,
        nombreUnidad: unidad.nombre,
        cantidad,
        precioUnitario,
        subtotal: precioUnitario * cantidad,
      });
    }
    if (!items.length) continue;
    const subtotal = items.reduce((s, x) => s + x.subtotal, 0);
    const vigente = creado + 7 * DIA;
    const estado: CotizacionJson['estado'] =
      vigente < AHORA ? (rng.prob(0.55) ? 'vencida' : 'respondida') : rng.prob(0.5) ? 'enviada' : 'respondida';
    datos.cotizaciones.push({
      id: uuid(`cot:suelta:${i}`),
      codigo: `CT-2026-${pad(1001 + i)}`,
      compradorId: comprador.json.id,
      aliadoId: aliado.json.id,
      aliadoNombre: aliado.json.nombre,
      items,
      municipioEntregaId: comprador.municipio.id,
      municipioEntregaNombre: comprador.municipio.nombre,
      subtotal,
      transporteEstimado: cobertura.costoEnvio,
      totalEstimado: subtotal + cobertura.costoEnvio,
      estado,
      ...(rng.prob(0.5) ? { notas: rng.elegir(NOTAS_PEDIDO) } : {}),
      creadoEn: iso(creado),
      vigenteHasta: iso(vigente),
    });
  }
}

// ───────────────────────────── liquidaciones ─────────────────────────────
function generarLiquidaciones(mundo: Mundo, azar: Azar): void {
  const { datos } = mundo;
  const baseLiq = new Map(datos.liquidaciones.map((l) => [`${l.aliadoId}:${l.periodo}`, l]));
  const aliadoPorId = new Map(mundo.aliados.map((a) => [a.json.id, a]));
  const registroPorPedido = new Map(mundo.pedidos.map((r) => [r.json.id, r]));
  const mesCorriente = periodoDe(AHORA);

  // Comisiones nuevas que entran a una liquidación: las confirmadas por entrega y las ajustadas por devolución parcial.
  const grupos = new Map<string, { comisiones: ComisionJson[]; aliadoId: string; periodo: string; primera: number }>();
  const nuevas = new Set(mundo.pedidos.map((r) => r.json.id));
  for (const c of datos.comisiones) {
    if (!nuevas.has(c.pedidoId)) continue;
    if (c.estado !== 'confirmada' && c.estado !== 'ajustada') continue;
    const registro = registroPorPedido.get(c.pedidoId);
    if (!registro?.entregadoMs) continue;
    const periodo = periodoDe(registro.entregadoMs);
    const clave = `${c.aliadoId}:${periodo}`;
    const g = grupos.get(clave) ?? { comisiones: [], aliadoId: c.aliadoId, periodo, primera: registro.entregadoMs };
    g.comisiones.push(c);
    g.primera = Math.min(g.primera, registro.entregadoMs);
    grupos.set(clave, g);
  }

  for (const [clave, g] of [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const aliado = aliadoPorId.get(g.aliadoId);
    if (!aliado) continue;
    const previa = baseLiq.get(clave);
    let estado: LiquidacionJson['estado'];
    if (g.periodo === mesCorriente) estado = 'abierta';
    else if (aliado.suspendidoMs !== null && g.periodo >= periodoDe(aliado.suspendidoMs)) estado = 'cerrada';
    else if (g.periodo < '2026-10') estado = 'pagada';
    else estado = azar.prob(0.6) ? 'pagada' : 'cerrada';
    // Si el juego base ya trae la liquidación abierta de ese mes, la nueva queda cerrada (solo puede haber una abierta).
    if (previa && estado === 'abierta') estado = 'cerrada';

    const id = uuid(`liq:${aliado.k}:${g.periodo}${previa ? ':c' : ''}`);
    const [anio, mes] = g.periodo.split('-').map(Number) as [number, number];
    const finMes = Date.UTC(anio, mes, 1, 0, 0);
    const pagadaMs =
      estado === 'pagada'
        ? Math.min(
            AHORA - HORA,
            finMes + (g.periodo === '2026-10' ? azar.entero(1, 2) : azar.entero(3, 10)) * DIA + 10 * HORA,
          )
        : null;
    const pagadaEn = pagadaMs !== null ? iso(Math.max(pagadaMs, g.primera + DIA)) : undefined;

    for (const c of g.comisiones) {
      c.liquidacionId = id;
      if (estado === 'pagada' && c.estado === 'confirmada') {
        c.estado = 'pagada';
        const reg = registroPorPedido.get(c.pedidoId);
        if (reg) reg.json.comision.estado = 'pagada';
      }
    }
    datos.liquidaciones.push({
      id,
      aliadoId: aliado.json.id,
      aliadoNombre: aliado.json.nombre,
      periodo: g.periodo,
      numPedidos: g.comisiones.length,
      totalVentas: g.comisiones.reduce((s, c) => s + c.base, 0),
      totalComisiones: g.comisiones.reduce((s, c) => s + c.valor, 0),
      netoAliado: g.comisiones.reduce((s, c) => s + c.netoAliado, 0),
      estado,
      ...(pagadaEn ? { pagadaEn } : {}),
      creadoEn: iso(g.primera),
    });
  }
}
