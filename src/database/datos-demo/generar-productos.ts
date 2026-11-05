/**
 * Etapa 2 del generador: productos. Cada combinación tipo × marca × presentación del catálogo es un «grupo de
 * comparación» que ofrecen entre 2 y 6 proveedores, con precios que varían entre ellos, tramos por volumen e
 * inventario (algunos agotados, otros bajos). Los productos del juego base quedan intactos y sus grupos reciben
 * proveedores nuevos.
 */
import type { Azar } from './azar.js';
import { FAMILIAS, TRAMOS, type Familia, type Marca, type Presentacion, type Tipo, type TramosId } from './catalogo.js';
import { slug, uuid } from './ids.js';
import type { MetaAliado, Mundo } from './mundo.js';
import { AHORA, DIA, HORA, MIN, iso, ms } from './tiempo.js';
import type { PrecioVolumenJson, ProductoJson, SlugCategoria, UnidadJson } from './tipos.js';

/** Mínimo de productos activos de proveedores aprobados (el requisito pide ≥ 1600 en total). */
export const MIN_PRODUCTOS_ACTIVOS = 1650;
const MIN_POR_ALIADO = 14;
const MAX_PROVEEDORES_GRUPO = 6;
const DISTRIBUCION_K: readonly (readonly [number, number])[] = [
  [2, 0.34],
  [3, 0.34],
  [4, 0.19],
  [5, 0.09],
  [6, 0.04],
];
const FACTOR_STOCK = { grande: 1.6, mediano: 1, pequeno: 0.55 } as const;

const NOTAS_DESCRIPCION = [
  'Despachamos desde {municipio}.',
  'Stock permanente.',
  'Pregunta por descuentos por volumen.',
  'Producto con trazabilidad por lote.',
  'Entrega programada según tu municipio.',
  'Atención personalizada por WhatsApp.',
] as const;

interface Grupo {
  familia: Familia;
  tipo: Tipo;
  marca: Marca | null;
  clave: string;
  precioRef: number;
  esBase: boolean;
  proveedores: MetaAliado[];
}

/** Precio redondeado como en el catálogo base (múltiplos de 100, 500 o 5000 según el monto). */
export function redondear(valor: number): number {
  const paso = valor < 10_000 ? 100 : valor < 500_000 ? 500 : 5000;
  return Math.max(paso, Math.round(valor / paso) * paso);
}

const r100 = (n: number): number => Math.round(n / 100) * 100;

/** Cantidad típica por línea de pedido cuando no se conoce la presentación del catálogo (productos del juego base). */
function rangoPorAbreviatura(abrev: string): readonly [number, number] {
  switch (abrev) {
    case 'cubeta':
      return [10, 120];
    case 'bulto':
      return [3, 60];
    case 'millar':
      return [1, 15];
    case 'ciento':
      return [1, 12];
    case 'paquete':
      return [3, 50];
    case 'bolsa':
      return [2, 30];
    case 'bloque':
      return [2, 30];
    default:
      return [1, 8];
  }
}

function presentacionDe(familia: Familia, tipo: Tipo): Presentacion {
  return tipo[4] ?? familia.principal;
}

/** Tramos por volumen de una unidad según el estilo comercial del proveedor. */
export function tramosPara(
  precio: number,
  id: TramosId | null,
  estilo: 'estandar' | 'agresivo' | 'ninguno',
): { cantidadMinima: number; precio: number }[] {
  if (!id || estilo === 'ninguno' || precio < 1500) return [];
  const salida: { cantidadMinima: number; precio: number }[] = [];
  let anterior = precio;
  for (const [minimo, descuento] of TRAMOS[id]) {
    const d = estilo === 'agresivo' ? Math.min(0.16, descuento * 1.5) : descuento;
    const valor = Math.min(anterior - 100, r100(precio * (1 - d)));
    if (valor < 100) break;
    salida.push({ cantidadMinima: minimo, precio: valor });
    anterior = valor;
  }
  return salida;
}

function elegirK(azar: Azar): number {
  return azar.ponderado(DISTRIBUCION_K, ([, peso]) => peso)[0];
}

function aleatorioEnRango(azar: Azar, desde: number, hasta: number): number {
  return desde + Math.floor(azar.siguiente() * Math.max(1, hasta - desde));
}

export function generarProductos(mundo: Mundo): void {
  const azar = mundo.azar.derivar('productos');
  const { datos, aliados } = mundo;
  const aliadoPorId = new Map(aliados.map((a) => [a.json.id, a]));
  const slugsUsados = new Set(datos.productos.map((p) => p.slug));

  // ── índice de los grupos del juego base ──
  const baseGrupos = new Map<string, { nombre: string; marca: string; precios: number[]; aliadoIds: Set<string> }>();
  const baseClavePorNombreMarca = new Map<string, string>();
  const baseClavePorNombre = new Map<string, string>();
  for (const p of datos.productos) {
    const g = baseGrupos.get(p.grupoComparacion) ?? {
      nombre: p.nombre,
      marca: p.marca,
      precios: [],
      aliadoIds: new Set<string>(),
    };
    g.precios.push(p.unidades.find((u) => u.esPrincipal)?.precio ?? p.unidades[0]?.precio ?? 0);
    g.aliadoIds.add(p.aliadoId);
    baseGrupos.set(p.grupoComparacion, g);
    baseClavePorNombreMarca.set(`${p.nombre}|${p.marca}`, p.grupoComparacion);
    if (!baseClavePorNombre.has(p.nombre)) baseClavePorNombre.set(p.nombre, p.grupoComparacion);
  }

  // ── grupos del catálogo ──
  const grupos: Grupo[] = [];
  const clavesUsadas = new Set<string>(baseGrupos.keys());
  for (const familia of FAMILIAS) {
    for (const tipo of familia.tipos) {
      const combinaciones: (Marca | null)[] = familia.marcas ? [...familia.marcas] : [null];
      for (const marca of combinaciones) {
        const claveBase = marca
          ? baseClavePorNombreMarca.get(`${tipo[0]}|${marca[0]}`)
          : baseClavePorNombre.get(tipo[0]);
        const esBase = claveBase !== undefined;
        if (!esBase && !azar.prob(familia.cobertura)) continue;
        let clave =
          claveBase ?? slug(`${familia.id} ${tipo[1]} ${marca?.[0] ?? ''} ${presentacionDe(familia, tipo).nombre}`);
        if (!esBase) for (let n = 2; clavesUsadas.has(clave); n++) clave = `${clave}-${n}`;
        clavesUsadas.add(clave);
        const base = claveBase ? baseGrupos.get(claveBase) : undefined;
        const precioRef =
          base && base.precios.length
            ? base.precios.reduce((s, x) => s + x, 0) / base.precios.length
            : tipo[2] * (marca?.[1] ?? 1);
        grupos.push({
          familia,
          tipo,
          marca,
          clave,
          precioRef,
          esBase,
          proveedores: [...(base?.aliadoIds ?? [])]
            .map((id) => aliadoPorId.get(id))
            .filter((a): a is MetaAliado => !!a),
        });
      }
    }
  }

  // ── reparto de proveedores por grupo ──
  const vendedores = aliados.filter((a) => a.estado !== 'pendiente');
  const elegibles = (g: Grupo): MetaAliado[] =>
    vendedores.filter((a) => a.cats.includes(g.familia.categoria) && !g.proveedores.includes(a));
  const pesoAliado = (a: MetaAliado, cat: SlugCategoria): number => a.peso * (a.principal === cat ? 3 : 1);

  for (const g of grupos) {
    const objetivo = Math.max(g.proveedores.length + 1, elegirK(azar));
    const faltan = Math.min(MAX_PROVEEDORES_GRUPO, objetivo) - g.proveedores.length;
    if (faltan <= 0) continue;
    g.proveedores.push(...azar.muestraPonderada(elegibles(g), faltan, (a) => pesoAliado(a, g.familia.categoria)));
  }
  const contarPor = (): Map<string, number> => {
    const m = new Map<string, number>();
    for (const g of grupos) for (const a of g.proveedores) m.set(a.k, (m.get(a.k) ?? 0) + 1);
    return m;
  };
  // Todo aliado aprobado debe tener un surtido mínimo.
  const conteo = contarPor();
  for (const a of aliados.filter((x) => x.estado === 'aprobado')) {
    let n = conteo.get(a.k) ?? 0;
    const candidatos = azar.barajar(
      grupos.filter(
        (g) =>
          a.cats.includes(g.familia.categoria) &&
          !g.proveedores.includes(a) &&
          g.proveedores.length < MAX_PROVEEDORES_GRUPO,
      ),
    );
    while (n < MIN_POR_ALIADO && candidatos.length) {
      candidatos.pop()?.proveedores.push(a);
      n++;
    }
  }
  // Cada grupo necesita al menos 2 proveedores aprobados para que el comparador tenga qué comparar.
  for (const g of grupos) {
    const aprobados = g.proveedores.filter((a) => a.estado === 'aprobado').length;
    if (aprobados >= 2) continue;
    g.proveedores.push(
      ...azar.muestraPonderada(
        elegibles(g).filter((a) => a.estado === 'aprobado'),
        2 - aprobados,
        (a) => pesoAliado(a, g.familia.categoria),
      ),
    );
  }
  // Y el catálogo entero debe superar el mínimo exigido.
  const activosAprobados = (): number =>
    grupos.reduce((s, g) => s + g.proveedores.filter((a) => a.estado === 'aprobado').length, 0);
  let intentos = 0;
  while (activosAprobados() < MIN_PRODUCTOS_ACTIVOS + 80 && intentos++ < 5000) {
    const g = azar.elegir(grupos);
    if (g.proveedores.length >= MAX_PROVEEDORES_GRUPO) continue;
    const [a] = azar.muestraPonderada(elegibles(g), 1, (x) => pesoAliado(x, g.familia.categoria));
    if (a) g.proveedores.push(a);
  }

  // ── metadatos de los productos base ──
  const categoriaDe = (p: ProductoJson): SlugCategoria => mundo.categoriaSlug.get(p.categoriaId) ?? 'agricultura';
  for (const p of datos.productos) {
    const aliado = aliadoPorId.get(p.aliadoId);
    if (!aliado) continue;
    mundo.metaProductos.set(p.id, {
      producto: p,
      aliado,
      categoria: categoriaDe(p),
      rotacion: p.destacado ? 4 : 2.5,
      creadoMs: ms(p.creadoEn.slice(0, 16).replace('T', ' ')),
      rangosPedido: p.unidades.map((u) => rangoPorAbreviatura(u.abreviatura)),
    });
  }

  // ── momento en que cada proveedor actualizó su inventario por última vez ──
  const diaInventario = new Map<string, number>();
  for (const a of aliados) diaInventario.set(a.k, AHORA - azar.entero(0, 6) * DIA - azar.entero(0, 60) * MIN);

  // ── creación de los productos ──
  for (const g of grupos) {
    // Proveedores aprobados que siguen activos en el grupo: nunca bajan de 2 (si no, no habría qué comparar).
    let aprobadosActivos = g.proveedores.filter((a) => a.estado === 'aprobado').length;
    const principalPres = presentacionDe(g.familia, g.tipo);
    const nuevos = g.proveedores.filter(
      (a) => !(g.esBase && datos.productos.some((p) => p.grupoComparacion === g.clave && p.aliadoId === a.json.id)),
    );
    for (const aliado of nuevos) {
      const marca = g.marca ? g.marca[0] : `${g.familia.prefijoMarca ?? ''}${aliado.marca}`;
      const sufijoMarca = g.marca ? ` ${g.marca[0]}` : '';
      let slugProducto = slug(`${g.tipo[0]}${sufijoMarca} ${principalPres.nombre} ${aliado.k}`);
      for (let n = 2; slugsUsados.has(slugProducto); n++) slugProducto = `${slugProducto}-${n}`;
      slugsUsados.add(slugProducto);

      // Precio: referencia del grupo × factor del proveedor × ruido propio.
      const precioPrincipal = redondear(g.precioRef * aliado.precio * (1 + azar.real(-0.025, 0.025)));
      const estilo = azar.ponderado(['estandar', 'agresivo', 'ninguno'] as const, (e) =>
        e === 'estandar' ? 0.65 : e === 'agresivo' ? 0.2 : 0.15,
      );
      const sf = FACTOR_STOCK[aliado.tam];

      const unidades: UnidadJson[] = [];
      const presentaciones: { pres: Presentacion; precio: number }[] = [
        { pres: principalPres, precio: precioPrincipal },
      ];
      if (g.familia.secundaria && !g.tipo[4] && azar.prob(g.familia.probSecundaria ?? 0.2)) {
        const sec = g.familia.secundaria;
        presentaciones.push({ pres: sec, precio: redondear(precioPrincipal * sec.factor * 1.04) });
      }
      const estado = azar.siguiente();
      const agotado = estado < 0.06;
      const bajo = !agotado && estado < 0.16;
      // Agotados: la última actualización queda atrasada; el resto se alinea con el último inventario del proveedor.
      const creadoMs = aleatorioEnRango(
        azar,
        aliado.altaMs + 2 * DIA,
        Math.min(aliado.altaMs + 45 * DIA, ms('2026-10-10 12:00')),
      );
      const medianoche = creadoMs - (creadoMs % DIA);
      const creadoLocal = Math.max(
        aliado.altaMs + DIA,
        medianoche + azar.entero(8, 17) * HORA + azar.entero(0, 59) * MIN,
      );
      const baseActualizado = diaInventario.get(aliado.k) ?? AHORA - DIA;
      const atraso = agotado
        ? azar.entero(3, 25) * DIA
        : azar.prob(0.28)
          ? azar.entero(1, 12) * DIA
          : azar.entero(0, 90) * MIN;
      const actualizadoMs = Math.max(creadoLocal + HORA, Math.min(AHORA - 30 * MIN, baseActualizado - atraso));

      const rangosPedido: (readonly [number, number])[] = [];
      presentaciones.forEach(({ pres, precio }, j) => {
        rangosPedido.push(pres.pedido);
        const cantidades = pres.stock;
        const umbral = Math.max(1, Math.round(cantidades[1] * sf * 0.1));
        const minimo = Math.max(umbral + 1, Math.round(cantidades[0] * sf));
        const maximo = Math.max(minimo + 1, Math.round(cantidades[1] * sf));
        const cantidad = agotado ? 0 : bajo ? azar.entero(1, umbral) : azar.entero(minimo, maximo);
        const tramos: PrecioVolumenJson[] = tramosPara(precio, pres.tramos, estilo).map((t, k) => ({
          id: uuid(`pv:${slugProducto}:${j}:${k}`),
          cantidadMinima: t.cantidadMinima,
          precio: t.precio,
        }));
        unidades.push({
          id: uuid(`unidad:${slugProducto}:${j}`),
          nombre: pres.nombre,
          abreviatura: pres.abrev,
          precio,
          esPrincipal: j === 0,
          preciosVolumen: tramos,
          inventario: { cantidad, umbralBajo: umbral, actualizadoEn: iso(actualizadoMs) },
        });
      });

      const nota = azar.prob(0.35)
        ? ` ${azar.elegir(NOTAS_DESCRIPCION).replace('{municipio}', aliado.municipio.nombre)}`
        : '';
      let activo = true;
      if (aliado.estado === 'aprobado' && aprobadosActivos > 2 && azar.prob(0.025)) {
        activo = false;
        aprobadosActivos -= 1;
      }
      const destacado =
        activo && !agotado && aliado.json.verificado && aliado.estado === 'aprobado' && azar.prob(0.055);
      const producto: ProductoJson = {
        id: uuid(`producto:${slugProducto}`),
        slug: slugProducto,
        aliadoId: aliado.json.id,
        categoriaId: mundo.categoriaId[g.familia.categoria],
        grupoComparacion: g.clave,
        nombre: g.tipo[0],
        marca,
        descripcion: `${g.tipo[3]}${nota}`,
        imagen: null,
        unidades,
        activo,
        destacado,
        calificacion: 0,
        numCalificaciones: 0,
        creadoEn: iso(creadoLocal),
        actualizadoEn: iso(actualizadoMs),
      };
      datos.productos.push(producto);
      mundo.metaProductos.set(producto.id, {
        producto,
        aliado,
        categoria: g.familia.categoria,
        rotacion: g.familia.rotacion * azar.real(0.6, 1.5) * (destacado ? 1.6 : 1),
        creadoMs: creadoLocal,
        rangosPedido,
      });
    }
  }
}
