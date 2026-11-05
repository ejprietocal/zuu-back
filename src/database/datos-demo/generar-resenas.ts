/**
 * Etapa 4 del generador: calificaciones (ligadas a pedidos entregados), favoritos, listas recurrentes y el
 * recálculo de los promedios denormalizados de aliados y productos.
 */
import type { Azar } from './azar.js';
import { slug, uuid } from './ids.js';
import { AFINIDAD_PERFIL, type MetaComprador, type MetaProducto, type Mundo, type RegistroPedido } from './mundo.js';
import { NOMBRES_LISTA, RESENAS_ALIADO, RESENAS_PRODUCTO, RESENAS_PRODUCTO_BAJA } from './nombres.js';
import { AHORA, DIA, HORA, iso } from './tiempo.js';
import type { CalificacionJson, ListaRecurrenteJson } from './tipos.js';

export const MIN_CALIFICACIONES = 950;
export const MIN_FAVORITOS = 250;
export const NUM_COMPRADORES_CON_LISTA = 30;

/** Promedio con un decimal (como `prom()` del generador del front). */
export function promedio(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const suma = xs.reduce((a, b) => a + b, 0);
  // Redondeo «mitad hacia arriba» con enteros: coincide con round(avg(puntaje), 1) de PostgreSQL sin errores de coma flotante.
  return Math.floor((20 * suma + xs.length) / (2 * xs.length)) / 10;
}

function puntaje(rng: Azar, calidad: number, problema: boolean): number {
  const ruido = (rng.siguiente() + rng.siguiente() + rng.siguiente() - 1.5) * 1.3;
  const centro = problema ? calidad - 1.9 : calidad;
  return Math.max(1, Math.min(5, Math.round(centro + ruido)));
}

function comentarioAliado(rng: Azar, p: number): string {
  return rng.elegir(RESENAS_ALIADO[p] ?? RESENAS_ALIADO[3] ?? []);
}

function comentarioProducto(rng: Azar, p: number, meta: MetaProducto): string {
  if (p <= 2) return rng.prob(0.5) ? rng.elegir(RESENAS_PRODUCTO_BAJA) : comentarioAliado(rng, p);
  const delProducto = rng.elegir(RESENAS_PRODUCTO[meta.categoria] ?? []);
  if (p === 3) return `${delProducto.replace(/\.$/, '')}, aunque el servicio podría mejorar.`;
  return rng.prob(0.3) ? `${delProducto} ${comentarioAliado(rng, p)}` : delProducto;
}

export function generarResenas(mundo: Mundo): void {
  const azar = mundo.azar.derivar('resenas');
  const { datos, aliados, compradores } = mundo;

  // ── calificaciones ──
  // Calidad percibida de cada tienda: las del juego base conservan su reputación; las nuevas varían entre buena y excelente.
  const calidad = new Map(
    aliados.map((a) => {
      const rng = azar.derivar(`calidad:${a.k}`);
      const valor =
        a.estado === 'suspendido'
          ? 2.4
          : a.esBase
            ? Math.max(3.9, Math.min(5, a.json.calificacion + 0.5 + rng.real(-0.15, 0.15)))
            : rng.real(4.0, 5.1);
      return [a.json.id, valor] as const;
    }),
  );
  const yaCalifico = new Set<string>();
  for (const c of datos.calificaciones) yaCalifico.add(`${c.compradorId}:${c.productoId ?? `aliado:${c.aliadoId}`}`);

  const candidatos = mundo.pedidos.filter(
    (r) =>
      r.entregadoMs !== null &&
      ['entregado', 'devuelto', 'en_reclamacion'].includes(r.json.estado) &&
      r.entregadoMs + 2 * DIA < AHORA,
  );
  const nuevas: CalificacionJson[] = [];
  const crear = (
    rng: Azar,
    reg: RegistroPedido,
    meta: MetaProducto | null,
    problema: boolean,
    secuencia: number,
  ): void => {
    const entregado = reg.entregadoMs ?? 0;
    const clave = `${reg.comprador.json.id}:${meta ? meta.producto.id : `aliado:${reg.aliado.json.id}`}`;
    if (yaCalifico.has(clave)) return;
    const fecha = Math.min(AHORA - HORA, entregado + rng.entero(1, 10) * DIA + rng.entero(8, 21) * HORA);
    if (fecha <= entregado) return;
    yaCalifico.add(clave);
    const p = puntaje(rng, calidad.get(reg.aliado.json.id) ?? 4, problema);
    nuevas.push({
      id: uuid(`cal:${reg.json.codigo}:${secuencia}`),
      aliadoId: reg.aliado.json.id,
      ...(meta ? { productoId: meta.producto.id } : {}),
      compradorId: reg.comprador.json.id,
      compradorNombre: reg.comprador.json.nombre,
      puntaje: p,
      comentario: meta ? comentarioProducto(rng, p, meta) : comentarioAliado(rng, p),
      creadoEn: iso(fecha),
    });
  };

  // Primera pasada con probabilidades «naturales»; si faltan reseñas, se invita a más compradores a calificar.
  for (const [pAliado, pProducto] of [
    [0.72, 0.62],
    [0.88, 0.8],
    [1, 1],
  ] as const) {
    for (const reg of candidatos) {
      const rng = azar.derivar(`cal:${reg.json.codigo}:${pAliado}`);
      const problema = reg.json.estado !== 'entregado' || reg.huboReclamo;
      if (rng.prob(pAliado)) crear(rng, reg, null, problema, 0);
      reg.items.forEach((it, i) => {
        if (rng.prob(pProducto)) crear(rng, reg, it.meta, problema, i + 1);
      });
    }
    if (datos.calificaciones.length + nuevas.length >= MIN_CALIFICACIONES) break;
  }
  nuevas.sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id));
  datos.calificaciones.push(...nuevas);

  // ── promedios denormalizados ──
  for (const a of aliados) {
    const mias = datos.calificaciones.filter((c) => c.aliadoId === a.json.id);
    a.json.calificacion = promedio(mias.map((c) => c.puntaje));
    a.json.numCalificaciones = mias.length;
  }
  const porProducto = new Map<string, number[]>();
  for (const c of datos.calificaciones) {
    if (!c.productoId) continue;
    porProducto.set(c.productoId, [...(porProducto.get(c.productoId) ?? []), c.puntaje]);
  }
  const aliadoPorId = new Map(aliados.map((a) => [a.json.id, a]));
  for (const p of datos.productos) {
    const mias = porProducto.get(p.id) ?? [];
    // Igual que el juego base: un producto sin reseñas muestra la calificación de su tienda (con 0 reseñas propias).
    p.calificacion = mias.length ? promedio(mias) : (aliadoPorId.get(p.aliadoId)?.json.calificacion ?? 0);
    p.numCalificaciones = mias.length;
  }

  // ── favoritos ──
  const favoritosPrevios = new Set(datos.favoritos.map((f) => `${f.usuarioId}:${f.productoId}`));
  const productosActivos = [...mundo.metaProductos.values()].filter(
    (m) => m.producto.activo && m.aliado.estado === 'aprobado',
  );
  const cubre = (m: MetaProducto, c: MetaComprador): boolean =>
    m.aliado.json.cobertura.some((x) => x.municipioId === c.municipio.id);
  for (const comprador of compradores) {
    const rng = azar.derivar(`fav:${comprador.json.id}`);
    if (!rng.prob(0.88)) continue;
    const [principal, secundarias] = AFINIDAD_PERFIL[comprador.perfil];
    const disponibles = productosActivos.filter((m) => cubre(m, comprador));
    const quiere = rng.entero(3, 7);
    for (let i = 0; i < quiere; i++) {
      const m = rng.ponderado(
        disponibles,
        (x) => x.rotacion * (x.categoria === principal ? 6 : secundarias.includes(x.categoria) ? 2 : 0.3),
      );
      const clave = `${comprador.json.id}:${m.producto.id}`;
      if (favoritosPrevios.has(clave)) continue;
      favoritosPrevios.add(clave);
      datos.favoritos.push({ usuarioId: comprador.json.id, productoId: m.producto.id });
    }
  }

  // ── listas recurrentes ──
  const conLista = azar.muestra(compradores, NUM_COMPRADORES_CON_LISTA);
  const listas: ListaRecurrenteJson[] = [];
  for (const comprador of conLista) {
    const rng = azar.derivar(`lista:${comprador.json.id}`);
    const proveedores = new Map<string, MetaProducto[]>();
    for (const m of productosActivos) {
      if (!cubre(m, comprador)) continue;
      proveedores.set(m.aliado.json.id, [...(proveedores.get(m.aliado.json.id) ?? []), m]);
    }
    const [principal, secundarias] = AFINIDAD_PERFIL[comprador.perfil];
    const numListas = rng.prob(0.3) ? 2 : 1;
    const nombresUsados = new Set<string>();
    for (let l = 0; l < numListas; l++) {
      const opciones = [...proveedores.values()].filter((ps) => ps.some((p) => p.categoria === principal));
      if (!opciones.length) break;
      const delProveedor = rng.elegir(opciones);
      const items: ListaRecurrenteJson['items'] = [];
      for (let i = 0; i < rng.entero(2, 5); i++) {
        const libres = delProveedor.filter((p) => !items.some((x) => x.productoId === p.producto.id));
        if (!libres.length) break;
        const meta = rng.ponderado(
          libres,
          (p) => p.rotacion * (p.categoria === principal ? 5 : secundarias.includes(p.categoria) ? 1.5 : 0.2),
        );
        const unidad = meta.producto.unidades[0];
        if (!unidad) continue;
        const [lo, hi] = meta.rangosPedido[0] ?? [1, 8];
        items.push({
          productoId: meta.producto.id,
          unidadId: unidad.id,
          cantidad: Math.max(1, Math.round(rng.logUniforme(lo, Math.max(lo, Math.round(hi / 2))))),
        });
      }
      let nombre = rng.elegir(NOMBRES_LISTA);
      while (nombresUsados.has(nombre)) nombre = rng.elegir(NOMBRES_LISTA);
      nombresUsados.add(nombre);
      if (items.length)
        listas.push({
          id: uuid(`lista:${slug(comprador.json.nombre)}:${l}`),
          usuarioId: comprador.json.id,
          nombre,
          items,
        });
    }
  }
  datos['listas-recurrentes'].push(...listas);
}
