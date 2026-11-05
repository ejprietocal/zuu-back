/**
 * Etapa 1 del generador: geografía, proveedores (aliados) con cobertura, usuarios (vendedores, compradores,
 * transportadores y profesionales) y reglas de comisión. Parte de una copia del juego BASE y le AGREGA entidades.
 */
import { Azar } from './azar.js';
import { ALIADOS_NUEVOS, INDICATIVO } from './aliados-demo.js';
import { clonar, type DatosBase } from './base.js';
import {
  CLAVES_DEPARTAMENTO_BASE,
  CLAVES_MUNICIPIO_BASE,
  DEPARTAMENTOS_NUEVOS,
  MUNICIPIOS_NUEVOS,
  distanciaKm,
} from './geografia.js';
import { slug, sinTildes, uuid } from './ids.js';
import { logoDataUri, colorDe } from './logos.js';
import type { MetaAliado, MetaComprador, Mundo, PerfilComprador } from './mundo.js';
import { APELLIDOS, NOMBRES_FINCA, NOMBRES_HOMBRE, NOMBRES_MUJER, VEREDAS } from './nombres.js';
import { DIA, HORA, MIN, iso, ms } from './tiempo.js';
import type {
  AliadoJson,
  CoberturaJson,
  ComisionConfigJson,
  ConjuntoDatos,
  MunicipioJson,
  ProfesionalJson,
  ServicioJson,
  SlugCategoria,
  TransportadorJson,
  UsuarioJson,
} from './tipos.js';
import { SLUGS_CATEGORIA } from './tipos.js';
import type { Tamano } from './aliados-demo.js';

/** Datos de apoyo de los 7 aliados del juego base (para repartirles productos y ampliar su cobertura). */
const META_BASE: Readonly<
  Record<string, { marca: string; tam: Tamano; principal: SlugCategoria; precio: number; radio: number }>
> = {
  'san-isidro': { marca: 'San Isidro', tam: 'grande', principal: 'avicultura', precio: 1, radio: 190 },
  'la-esperanza': { marca: 'La Esperanza', tam: 'grande', principal: 'agricultura', precio: 1.02, radio: 240 },
  'la-cuchilla': { marca: 'La Cuchilla', tam: 'mediano', principal: 'ganaderia', precio: 0.98, radio: 150 },
  'rio-bravo': { marca: 'Río Bravo', tam: 'mediano', principal: 'piscicultura', precio: 1, radio: 170 },
  'granja-cundi': { marca: 'Granja Cundi', tam: 'grande', principal: 'porcicultura', precio: 1.01, radio: 210 },
  maquiagro: { marca: 'Maquiagro', tam: 'grande', principal: 'maquinaria', precio: 1, radio: 230 },
  'campo-verde': { marca: 'Campo Verde', tam: 'pequeno', principal: 'ganaderia', precio: 1, radio: 60 },
};

const PESO_TAMANO = { grande: 3, mediano: 1.4, pequeno: 0.6 } as const;

/** Lleva un instante a horas diurnas (6:00–21:00) del mismo día. */
const diurno = (t: number, azar: Azar): number => t - (t % DIA) + azar.entero(6 * 60, 21 * 60) * MIN;

const HORARIOS = [
  'Lun–Sáb 6:00 a. m. – 5:00 p. m.',
  'Lun–Vie 7:00 a. m. – 6:00 p. m., Sáb 7:00 a. m. – 1:00 p. m.',
  'Lun–Sáb 7:00 a. m. – 5:30 p. m.',
  'Lun–Sáb 6:30 a. m. – 4:30 p. m.',
  'Lun–Vie 8:00 a. m. – 5:00 p. m., Sáb 8:00 a. m. – 12:00 m.',
] as const;

const CIUDADES_GRANDES = new Set([
  'bogota',
  'cali',
  'medellin',
  'barranquilla',
  'cartagena',
  'bucaramanga',
  'cucuta',
  'santa-marta',
  'pereira',
  'manizales',
  'ibague',
]);

const PERFILES: readonly { perfil: PerfilComprador; peso: number; prefijos: readonly string[] }[] = [
  { perfil: 'agricultor', peso: 0.3, prefijos: ['Finca', 'Cultivos', 'Agrícola', 'Parcela'] },
  { perfil: 'ganadero', peso: 0.26, prefijos: ['Hacienda', 'Hato', 'Finca Ganadera', 'Ganadería'] },
  { perfil: 'avicola', peso: 0.18, prefijos: ['Avícola', 'Granja Avícola', 'Galpones', 'Granja'] },
  { perfil: 'porcicultor', peso: 0.1, prefijos: ['Porcícola', 'Granja Porcina', 'Porquerizas'] },
  { perfil: 'piscicultor', peso: 0.08, prefijos: ['Piscícola', 'Estanques', 'Piscifactoría'] },
  { perfil: 'mixto', peso: 0.08, prefijos: ['Finca', 'Granja Integral', 'Parcela'] },
];

export const NUM_COMPRADORES_NUEVOS = 72;

// ───────────────────────────── cobertura ─────────────────────────────
function costoEnvio(km: number, factor: number): number {
  const crudo = (7000 + 230 * km) * factor;
  return Math.min(165_000, Math.max(8000, Math.round(crudo / 1000) * 1000));
}

function diasEntrega(km: number, azar: Azar): number {
  if (km < 60) return 1;
  if (km < 130) return azar.entero(1, 2);
  if (km < 260) return 2;
  if (km < 400) return azar.entero(2, 3);
  if (km < 520) return 3;
  return 4;
}

/** Municipios dentro del radio, del más cercano al más lejano; el propio siempre va primero. */
function calcularCobertura(
  origen: MunicipioJson,
  radio: number,
  todos: readonly MunicipioJson[],
  factorCosto: number,
  azar: Azar,
  yaCubiertos: ReadonlySet<string> = new Set(),
): CoberturaJson[] {
  const cercanos = todos
    .filter((m) => !yaCubiertos.has(m.id))
    .map((m) => ({ m, km: distanciaKm(origen, m) }))
    .filter(({ m, km }) => m.id === origen.id || km <= radio)
    .sort((a, b) => a.km - b.km || a.m.codigoDane.localeCompare(b.m.codigoDane));
  return cercanos.map(({ m, km }) =>
    m.id === origen.id
      ? { municipioId: m.id, costoEnvio: azar.entero(6, 12) * 1000, diasEntrega: 1 }
      : { municipioId: m.id, costoEnvio: costoEnvio(km, factorCosto), diasEntrega: diasEntrega(km, azar) },
  );
}

// ───────────────────────────── utilidades de personas ─────────────────────────────
class GeneradorPersonas {
  private readonly emails = new Set<string>();
  private readonly ids = new Set<string>();
  private telefono = 300;

  constructor(
    private readonly azar: Azar,
    existentes: readonly UsuarioJson[],
  ) {
    for (const u of existentes) {
      this.emails.add(u.email.toLowerCase());
      this.ids.add(u.id);
    }
    this.telefono = 320;
  }

  /** Nombre de pila + dos apellidos; `usuario` es la parte del correo (`primer-nombre.primer-apellido`). */
  persona(): { completo: string; usuario: string } {
    const nombre = this.azar.prob(0.5) ? this.azar.elegir(NOMBRES_MUJER) : this.azar.elegir(NOMBRES_HOMBRE);
    const apellido = this.azar.elegir(APELLIDOS);
    return {
      completo: `${nombre} ${apellido} ${this.azar.elegir(APELLIDOS)}`,
      usuario: `${slug(sinTildes(nombre).split(' ')[0] ?? 'usuario')}.${slug(apellido)}`,
    };
  }

  /** Correo único `<usuario>@demo.zuagroo.test` (si ya existe, agrega un número). */
  email(usuario: string, dominio = 'demo.zuagroo.test'): string {
    const base = usuario;
    let candidato = `${base}@${dominio}`;
    for (let n = 2; this.emails.has(candidato); n++) candidato = `${base}${n}@${dominio}`;
    this.emails.add(candidato);
    return candidato;
  }

  reservarEmail(email: string): string {
    this.emails.add(email.toLowerCase());
    return email;
  }

  id(nombre: string): string {
    let candidato = uuid(nombre);
    for (let n = 2; this.ids.has(candidato); n++) candidato = uuid(`${nombre}:${n}`);
    this.ids.add(candidato);
    return candidato;
  }

  /** Móvil ficticio: +57 3XX 555 NNNN (el rango 555 está reservado para ficción). */
  movil(): string {
    const operador = 300 + (this.telefono % 25);
    const numero = 1000 + this.telefono * 7;
    this.telefono += 1;
    return `+57 ${operador} 555 ${String(numero % 10000).padStart(4, '0')}`;
  }
}

// ───────────────────────────── generador principal ─────────────────────────────
export function generarEntidades(baseOriginal: DatosBase, azar: Azar): Mundo {
  const base = clonar(baseOriginal);
  const datos: ConjuntoDatos = {
    departamentos: [...base.departamentos],
    municipios: [...base.municipios],
    categorias: [...base.categorias],
    usuarios: [...base.usuarios],
    aliados: [...base.aliados],
    productos: [...base.productos],
    'comision-config': [...base['comision-config']],
    pedidos: [...base.pedidos],
    'pedido-eventos': [...base['pedido-eventos']],
    pagos: [...base.pagos],
    liquidaciones: [...base.liquidaciones],
    comisiones: [...base.comisiones],
    calificaciones: [...base.calificaciones],
    cotizaciones: [...base.cotizaciones],
    favoritos: [...base.favoritos],
    'listas-recurrentes': [...base['listas-recurrentes']],
    transportadores: [],
    profesionales: [],
    servicios: [],
  };
  const rng = azar.derivar('entidades');

  // ── geografía ──
  const depPorClave = new Map<string, string>();
  for (const k of CLAVES_DEPARTAMENTO_BASE) depPorClave.set(k, uuid(`dep:${k}`));
  for (const d of DEPARTAMENTOS_NUEVOS) {
    const id = uuid(`dep:${d.k}`);
    depPorClave.set(d.k, id);
    datos.departamentos.push({ id, nombre: d.nombre, codigoDane: d.codigoDane });
  }
  const municipios = new Map<string, MunicipioJson>();
  for (const k of CLAVES_MUNICIPIO_BASE) {
    const m = base.municipios.find((x) => x.id === uuid(`mun:${k}`));
    if (!m) throw new Error(`El municipio base «${k}» no está en municipios.json.`);
    municipios.set(k, m);
  }
  const claveDepDeMun = new Map<string, string>();
  for (const [depK, filas] of Object.entries(MUNICIPIOS_NUEVOS)) {
    const depId = depPorClave.get(depK);
    if (!depId) throw new Error(`Departamento desconocido «${depK}» en la geografía.`);
    for (const [k, nombre, codigoDane, lat, lng] of filas) {
      const m: MunicipioJson = { id: uuid(`mun:${k}`), departamentoId: depId, nombre, codigoDane, lat, lng };
      municipios.set(k, m);
      claveDepDeMun.set(m.id, depK);
      datos.municipios.push(m);
    }
  }
  const nombreDep = new Map(datos.departamentos.map((d) => [d.id, d.nombre]));

  // ── categorías ──
  const categoriaId = {} as Record<SlugCategoria, string>;
  const categoriaSlug = new Map<string, SlugCategoria>();
  for (const s of SLUGS_CATEGORIA) {
    const c = base.categorias.find((x) => x.slug === s);
    if (!c) throw new Error(`Falta la categoría «${s}» en categorias.json.`);
    categoriaId[s] = c.id;
    categoriaSlug.set(c.id, s);
  }

  const personas = new GeneradorPersonas(rng.derivar('personas'), base.usuarios);
  const todosMunicipios = datos.municipios;
  const admin = base.usuarios.find((u) => u.roles.includes('admin'));
  if (!admin) throw new Error('El juego base no trae el usuario administrador.');

  // ── aliados del juego base: metadatos y cobertura ampliada ──
  const aliados: MetaAliado[] = [];
  for (const a of datos.aliados) {
    const meta = META_BASE[a.slug];
    if (!meta) throw new Error(`Aliado base desconocido «${a.slug}».`);
    const vendedor = base.usuarios.find((u) => u.id === a.usuarioId);
    const municipio = base.municipios.find((m) => m.id === a.municipioId);
    if (!vendedor || !municipio) throw new Error(`Faltan el vendedor o el municipio de «${a.slug}».`);
    if (a.estado === 'aprobado') {
      const cubiertos = new Set(a.cobertura.map((c) => c.municipioId));
      a.cobertura.push(
        ...calcularCobertura(municipio, meta.radio, todosMunicipios, rng.real(0.85, 1.15), rng, cubiertos),
      );
    }
    aliados.push({
      json: a,
      k: a.slug,
      marca: meta.marca,
      tam: meta.tam,
      principal: meta.principal,
      cats: a.categoriaIds.map((id) => categoriaSlug.get(id)).filter((s): s is SlugCategoria => !!s),
      precio: meta.precio,
      esBase: true,
      estado: a.estado as MetaAliado['estado'],
      altaMs: ms(a.creadoEn.slice(0, 10)),
      suspendidoMs: null,
      vendedor,
      peso: PESO_TAMANO[meta.tam],
      municipio,
    });
  }

  // ── aliados nuevos y sus vendedores ──
  let indiceNuevo = 0;
  for (const spec of ALIADOS_NUEVOS) {
    const municipio = municipios.get(spec.mun);
    if (!municipio) throw new Error(`Municipio desconocido «${spec.mun}» para el aliado «${spec.k}».`);
    const aliadoId = uuid(`aliado:${spec.k}`);
    const usuarioId = uuid(`usuario:vendedor:${spec.k}`);
    const altaMs = ms(`${spec.alta} 09:00`);
    const departamentoClave = claveDepDeMun.get(municipio.id) ?? 'antioquia';
    const indicativo = INDICATIVO[departamentoClave] ?? '601';
    const primerNombre = slug(spec.usuario.split(' ')[0] ?? 'vendedor');
    const emailVendedor = personas.reservarEmail(`${primerNombre}@${spec.k}.demo.zuagroo.test`);
    const idx = indiceNuevo++;

    const nivelVisitas = { grande: [1500, 3600], mediano: [600, 1500], pequeno: [120, 700] } as const;
    const [vMin, vMax] = nivelVisitas[spec.tam];
    const visitas =
      spec.estado === 'pendiente' ? 0 : spec.estado === 'suspendido' ? rng.entero(150, 450) : rng.entero(vMin, vMax);

    const vecino = todosMunicipios
      .filter((m) => m.id !== municipio.id)
      .map((m) => ({ m, km: distanciaKm(municipio, m) }))
      .sort((a, b) => a.km - b.km)[0]?.m;
    const direccion = rng.prob(0.6)
      ? `${rng.elegir(['Calle', 'Carrera', 'Avenida', 'Diagonal', 'Transversal'])} ${rng.entero(2, 60)} # ${rng.entero(3, 55)}-${rng.entero(10, 95)}, ${municipio.nombre}`
      : `Km ${rng.entero(1, 9)} vía ${municipio.nombre} – ${vecino?.nombre ?? 'zona rural'}`;

    const cobertura =
      spec.estado === 'pendiente'
        ? [{ municipioId: municipio.id, costoEnvio: rng.entero(6, 10) * 1000, diasEntrega: 1 }]
        : calcularCobertura(municipio, spec.radio, todosMunicipios, rng.real(0.8, 1.3), rng);

    const json: AliadoJson = {
      id: aliadoId,
      slug: spec.k,
      nombre: spec.nombre,
      logo: logoDataUri(spec.nombre, spec.glifo, colorDe(idx)),
      verificado: spec.verificado,
      municipioId: municipio.id,
      municipioNombre: municipio.nombre,
      departamentoNombre: nombreDep.get(municipio.departamentoId) ?? '',
      calificacion: 0,
      numCalificaciones: 0,
      usuarioId,
      descripcion: spec.descripcion,
      direccion,
      telefono: `+57 ${indicativo} 555 ${String(108 + idx).padStart(4, '0')}`,
      email: `contacto@${spec.k}.demo.zuagroo.test`,
      horario: rng.elegir(HORARIOS),
      metodosPago: [...spec.pagos],
      cobertura,
      categoriaIds: spec.cats.map((c) => categoriaId[c]),
      estado: spec.estado,
      visitas,
      lat: municipio.lat,
      lng: municipio.lng,
      creadoEn: iso(altaMs),
      ...(spec.estado !== 'pendiente' ? { aprobadoEn: iso(altaMs + rng.entero(1, 4) * DIA + 2 * HORA) } : {}),
      ...(spec.suspendidoDesde ? { suspendidoEn: iso(ms(`${spec.suspendidoDesde} 10:30`)) } : {}),
      ...(spec.motivoSuspension ? { motivoSuspension: spec.motivoSuspension } : {}),
    };
    const ultimo =
      spec.estado === 'suspendido'
        ? ms(`${spec.suspendidoDesde ?? '2026-08-01'} 10:30`) - 2 * DIA
        : ms('2026-11-01 07:30') + rng.entero(0, 3 * 24) * HORA;
    const vendedor: UsuarioJson = {
      id: usuarioId,
      nombre: spec.usuario,
      email: emailVendedor,
      telefono: `+57 310 555 ${String(18 + idx).padStart(4, '0')}`,
      roles: ['vendedor'],
      municipioId: municipio.id,
      aliadoId,
      finca: spec.nombre,
      activo: spec.estado !== 'suspendido',
      creadoEn: iso(altaMs - 5 * DIA),
      ultimoAcceso: iso(Math.min(diurno(ultimo, rng), ms('2026-11-04 07:00'))),
      password: 'demo1234',
    };
    datos.aliados.push(json);
    datos.usuarios.push(vendedor);
    aliados.push({
      json,
      k: spec.k,
      marca: spec.marca,
      tam: spec.tam,
      principal: spec.principal,
      cats: spec.cats,
      precio: spec.precio,
      esBase: false,
      estado: spec.estado,
      altaMs,
      suspendidoMs: spec.suspendidoDesde ? ms(`${spec.suspendidoDesde} 10:30`) : null,
      vendedor,
      peso: spec.estado === 'suspendido' ? 0.3 : PESO_TAMANO[spec.tam],
      municipio,
    });
  }

  // ── compradores ──
  const cubrimiento = new Map<string, number>();
  for (const a of aliados) {
    if (a.estado !== 'aprobado') continue;
    for (const c of a.json.cobertura) cubrimiento.set(c.municipioId, (cubrimiento.get(c.municipioId) ?? 0) + 1);
  }
  const claveDeMun = new Map([...municipios.entries()].map(([k, m]) => [m.id, k]));
  const candidatos = todosMunicipios.filter((m) => (cubrimiento.get(m.id) ?? 0) >= 4);
  const pesoMun = (m: MunicipioJson): number =>
    (cubrimiento.get(m.id) ?? 0) * (CIUDADES_GRANDES.has(claveDeMun.get(m.id) ?? '') ? 0.35 : 1);

  const compradores: MetaComprador[] = [];
  const nombresUsados = new Set(datos.usuarios.map((u) => u.nombre));
  // Un comprador local por cada proveedor aprobado que aún no tiene uno cerca (los 3 compradores del juego base ya lo son
  // de San Isidro, Granja Cundi y Maquiagro): así todas las tiendas reciben pedidos de su zona.
  const PERFIL_DE_CATEGORIA: Readonly<Record<SlugCategoria, PerfilComprador>> = {
    avicultura: 'avicola',
    ganaderia: 'ganadero',
    porcicultura: 'porcicultor',
    piscicultura: 'piscicultor',
    agricultura: 'agricultor',
    maquinaria: 'agricultor',
    agroindustria: 'avicola',
  };
  const municipiosLocales = aliados
    .filter((a) => a.estado === 'aprobado' && !['san-isidro', 'granja-cundi', 'maquiagro'].includes(a.k))
    .map((a) => ({ municipio: a.municipio, perfil: PERFIL_DE_CATEGORIA[a.principal] }));
  for (let i = 0; i < NUM_COMPRADORES_NUEVOS; i++) {
    let persona = personas.persona();
    while (nombresUsados.has(persona.completo)) persona = personas.persona();
    const nombre = persona.completo;
    nombresUsados.add(nombre);
    const local = municipiosLocales[i];
    const perfil = local
      ? (PERFILES.find((p) => p.perfil === local.perfil) ?? PERFILES[0]!)
      : rng.ponderado(PERFILES, (p) => p.peso);
    const municipio = local ? local.municipio : rng.ponderado(candidatos, pesoMun);
    const finca = `${rng.elegir(perfil.prefijos)} ${rng.elegir(NOMBRES_FINCA)}`;
    const tempranos = rng.prob(0.6);
    const creadoMs = tempranos
      ? ms('2026-02-01 09:00') + rng.entero(0, 89 * 24) * HORA
      : ms('2026-05-01 09:00') + rng.entero(0, 150 * 24) * HORA;
    const reciente = rng.prob(0.9);
    const ultimo = reciente
      ? ms('2026-10-18 08:00') + rng.entero(0, 16 * 24) * HORA
      : ms('2026-09-01 08:00') + rng.entero(0, 40 * 24) * HORA;
    const json: UsuarioJson = {
      id: personas.id(`usuario:comprador:${slug(nombre)}`),
      nombre,
      email: personas.email(persona.usuario),
      telefono: personas.movil(),
      roles: ['comprador'],
      municipioId: municipio.id,
      finca,
      activo: true,
      creadoEn: iso(creadoMs),
      ultimoAcceso: iso(Math.min(diurno(ultimo, rng), ms('2026-11-04 07:30'))),
      password: 'demo1234',
    };
    datos.usuarios.push(json);
    compradores.push({
      json,
      perfil: perfil.perfil,
      creadoMs,
      municipio,
      direccion: `${finca}, vereda ${rng.elegir(VEREDAS)}`,
    });
  }
  // Los 3 compradores del juego base también participan (con su perfil y sus fincas).
  const PERFIL_BASE: Readonly<Record<string, PerfilComprador>> = {
    'carlos@demo.zuagroo.test': 'ganadero',
    'luz@demo.zuagroo.test': 'porcicultor',
    'jhon@demo.zuagroo.test': 'avicola',
  };
  const DIRECCION_BASE: Readonly<Record<string, string>> = {
    'carlos@demo.zuagroo.test': 'Finca El Roble, vereda Cimarronas',
    'luz@demo.zuagroo.test': 'Finca Los Naranjos, vereda La Aguadita',
    'jhon@demo.zuagroo.test': 'Avícola El Paraíso, Km 8 vía Girón',
  };
  for (const u of base.usuarios) {
    const perfil = PERFIL_BASE[u.email];
    if (!perfil) continue;
    const municipio = base.municipios.find((m) => m.id === u.municipioId);
    if (!municipio) continue;
    compradores.push({
      json: u,
      perfil,
      creadoMs: ms(u.creadoEn.slice(0, 16).replace('T', ' ')),
      municipio,
      direccion: DIRECCION_BASE[u.email] ?? `${u.finca ?? 'Finca'}, vereda ${rng.elegir(VEREDAS)}`,
    });
  }

  // ── transportadores y profesionales (Etapa 2) ──
  const extras: readonly {
    rol: 'transportador' | 'profesional';
    nombre: string;
    mun: string;
    finca: string;
    detalle: readonly string[];
  }[] = [
    {
      rol: 'transportador',
      nombre: 'Fabio Londoño Prieto',
      mun: 'bogota',
      finca: 'Fletes Sabana',
      detalle: ['Camión NHR 3,5 t', '3500', 'DMO-101'],
    },
    {
      rol: 'transportador',
      nombre: 'Rodrigo Trujillo Cano',
      mun: 'villavicencio',
      finca: 'Transportes Llanos',
      detalle: ['Turbo 4,5 t', '4500', 'DMO-214'],
    },
    {
      rol: 'transportador',
      nombre: 'Amparo Quintana Soto',
      mun: 'cali',
      finca: 'Carga Pacífico',
      detalle: ['Camioneta pickup 1 t', '1000', 'DMO-327'],
    },
    {
      rol: 'transportador',
      nombre: 'Henry Cuéllar Medina',
      mun: 'neiva',
      finca: 'Fletes Huila',
      detalle: ['Camión sencillo 8 t', '8000', 'DMO-438'],
    },
    {
      rol: 'profesional',
      nombre: 'Natalia Pardo Rivera',
      mun: 'bogota',
      finca: 'Médica veterinaria · Bovinos',
      detalle: ['Medicina veterinaria en bovinos de leche y carne.'],
    },
    {
      rol: 'profesional',
      nombre: 'Andrés Felipe Cano Ruiz',
      mun: 'pereira',
      finca: 'Ingeniero agrónomo · Café y plátano',
      detalle: ['Asistencia técnica en café, plátano y frutales.'],
    },
    {
      rol: 'profesional',
      nombre: 'Marcela Oviedo Gaitán',
      mun: 'ibague',
      finca: 'Zootecnista · Porcicultura',
      detalle: ['Nutrición y manejo en granjas porcícolas.'],
    },
    {
      rol: 'profesional',
      nombre: 'Julio César Rivas Peña',
      mun: 'villavicencio',
      finca: 'Ingeniero agrónomo · Pastos y forrajes',
      detalle: ['Establecimiento y manejo de pasturas en el piedemonte.'],
    },
    {
      rol: 'profesional',
      nombre: 'Diana Paola Mora Cárdenas',
      mun: 'neiva',
      finca: 'Bióloga acuicultora · Piscicultura',
      detalle: ['Diseño y manejo sanitario de estanques de tilapia.'],
    },
    {
      rol: 'profesional',
      nombre: 'Esteban Salcedo Pinto',
      mun: 'tunja',
      finca: 'Ingeniero agrónomo · Papa',
      detalle: ['Manejo integrado de plagas y fertilización en papa.'],
    },
    {
      rol: 'profesional',
      nombre: 'Lucía Hurtado Bernal',
      mun: 'cali',
      finca: 'Médica veterinaria · Avicultura',
      detalle: ['Planes sanitarios y vacunación en granjas avícolas.'],
    },
  ];
  const SERVICIOS: Readonly<Record<string, readonly (readonly [string, string, string, number])[]>> = {
    'Médica veterinaria · Bovinos': [
      ['Visita técnica al hato', 'presencial', 'Revisión sanitaria y reproductiva del hato.', 180000],
      ['Asesoría virtual de sanidad', 'virtual', 'Consulta de una hora por videollamada.', 60000],
    ],
    'Ingeniero agrónomo · Café y plátano': [
      [
        'Diagnóstico de suelos y plan de fertilización',
        'presencial',
        'Toma de muestras y recomendación de abonos.',
        250000,
      ],
      ['Asesoría virtual en cultivo', 'virtual', 'Consulta técnica de una hora.', 55000],
    ],
    'Zootecnista · Porcicultura': [
      ['Plan de nutrición para cerdos', 'virtual', 'Formulación de raciones por etapa.', 120000],
      ['Visita a la granja', 'presencial', 'Evaluación de instalaciones y manejo.', 200000],
    ],
    'Ingeniero agrónomo · Pastos y forrajes': [
      ['Plan de pasturas y rotación', 'presencial', 'Diseño de potreros y carga animal.', 280000],
      ['Asesoría virtual en forrajes', 'virtual', 'Consulta técnica de una hora.', 50000],
    ],
    'Bióloga acuicultora · Piscicultura': [
      ['Manejo sanitario de estanques', 'presencial', 'Calidad de agua y plan de bioseguridad.', 220000],
      ['Asesoría virtual en cultivo de peces', 'virtual', 'Consulta técnica de una hora.', 55000],
    ],
    'Ingeniero agrónomo · Papa': [
      ['Manejo integrado de plagas', 'presencial', 'Monitoreo y plan de control en el lote.', 240000],
      ['Asesoría virtual en fertilización', 'virtual', 'Consulta técnica de una hora.', 50000],
    ],
    'Médica veterinaria · Avicultura': [
      ['Plan sanitario y de vacunación', 'virtual', 'Calendario de vacunación y bioseguridad.', 130000],
      ['Visita a galpones', 'presencial', 'Revisión de manejo y necropsias.', 210000],
    ],
  };
  const transportadores: TransportadorJson[] = [];
  const profesionales: ProfesionalJson[] = [];
  const servicios: ServicioJson[] = [];
  const munBaseTransp = base.municipios.find(
    (m) => m.id === base.usuarios.find((u) => u.email === 'wilmer@demo.zuagroo.test')?.municipioId,
  );
  const wilmer = base.usuarios.find((u) => u.email === 'wilmer@demo.zuagroo.test');
  if (wilmer && munBaseTransp) {
    transportadores.push({
      id: uuid('transportador:wilmer'),
      usuarioId: wilmer.id,
      nombreComercial: wilmer.finca ?? 'Transportes Agudelo',
      tipoVehiculo: 'Camión NHR 3,5 t',
      capacidadKg: 3500,
      placa: 'DMO-001',
      municipioBaseId: munBaseTransp.id,
      activo: true,
    });
  }
  const camila = base.usuarios.find((u) => u.email === 'camila@demo.zuagroo.test');
  if (camila) {
    const profId = uuid('profesional:camila');
    profesionales.push({
      id: profId,
      usuarioId: camila.id,
      especialidad: 'Zootecnista · Nutrición animal',
      descripcion: 'Formulación de dietas y manejo nutricional en aves, cerdos y bovinos.',
      municipioId: camila.municipioId,
      verificado: true,
    });
    servicios.push(
      {
        id: uuid(`servicio:camila:0`),
        profesionalId: profId,
        nombre: 'Formulación de raciones',
        descripcion: 'Dieta balanceada por etapa productiva.',
        modalidad: 'virtual',
        precio: 110000,
        activo: true,
      },
      {
        id: uuid(`servicio:camila:1`),
        profesionalId: profId,
        nombre: 'Visita de nutrición a la finca',
        descripcion: 'Evaluación del manejo alimenticio en sitio.',
        modalidad: 'presencial',
        precio: 190000,
        activo: true,
      },
    );
  }
  for (const e of extras) {
    const municipio = municipios.get(e.mun);
    if (!municipio) throw new Error(`Municipio desconocido «${e.mun}».`);
    const creadoMs = ms('2026-02-10 09:00') + rng.entero(0, 120 * 24) * HORA;
    const usuario: UsuarioJson = {
      id: personas.id(`usuario:${e.rol}:${slug(e.nombre)}`),
      nombre: e.nombre,
      email: personas.email(
        `${slug(sinTildes(e.nombre).split(' ')[0] ?? 'usuario')}.${slug(e.nombre.split(' ')[1] ?? 'demo')}`,
      ),
      telefono: personas.movil(),
      roles: [e.rol],
      municipioId: municipio.id,
      finca: e.finca,
      activo: true,
      creadoEn: iso(creadoMs),
      ultimoAcceso: iso(diurno(ms('2026-10-20 08:00') + rng.entero(0, 14 * 24) * HORA, rng)),
      password: 'demo1234',
    };
    datos.usuarios.push(usuario);
    if (e.rol === 'transportador') {
      transportadores.push({
        id: uuid(`transportador:${slug(e.nombre)}`),
        usuarioId: usuario.id,
        nombreComercial: e.finca,
        tipoVehiculo: e.detalle[0] ?? '',
        capacidadKg: Number(e.detalle[1] ?? 1000),
        placa: e.detalle[2] ?? '',
        municipioBaseId: municipio.id,
        activo: true,
      });
    } else {
      const profId = uuid(`profesional:${slug(e.nombre)}`);
      profesionales.push({
        id: profId,
        usuarioId: usuario.id,
        especialidad: e.finca,
        descripcion: e.detalle[0] ?? '',
        municipioId: municipio.id,
        verificado: rng.prob(0.8),
      });
      (SERVICIOS[e.finca] ?? []).forEach(([nombre, modalidad, descripcion, precio], i) => {
        servicios.push({
          id: uuid(`servicio:${slug(e.nombre)}:${i}`),
          profesionalId: profId,
          nombre,
          descripcion,
          modalidad,
          precio,
          activo: true,
        });
      });
    }
  }
  datos.transportadores = transportadores;
  datos.profesionales = profesionales;
  datos.servicios = servicios;

  // ── reglas de comisión adicionales ──
  const ts = (texto: string): string => iso(ms(texto));
  const reglas: ComisionConfigJson[] = [];
  const aliadoPorK = new Map(aliados.map((a) => [a.k, a]));
  for (const spec of ALIADOS_NUEVOS) {
    if (spec.comision === undefined) continue;
    const a = aliadoPorK.get(spec.k);
    if (!a) continue;
    reglas.push({
      id: uuid(`cfg:aliado:${spec.k}`),
      alcance: 'aliado',
      aliadoId: a.json.id,
      porcentaje: spec.comision,
      activo: true,
      actualizadoEn: ts(`2026-0${rng.entero(2, 4)}-${String(rng.entero(3, 26)).padStart(2, '0')} 10:00`),
    });
  }
  const extraAliado = (k: string, porcentaje: number, activo: boolean, fecha: string, sufijo = ''): void => {
    const a = aliadoPorK.get(k);
    if (!a) return;
    reglas.push({
      id: uuid(`cfg:aliado:${k}${sufijo}`),
      alcance: 'aliado',
      aliadoId: a.json.id,
      porcentaje,
      activo,
      actualizadoEn: ts(fecha),
    });
  };
  extraAliado('distribuciones-don-eliseo', 5, true, '2026-03-20 11:00');
  extraAliado('agro-capital', 3, false, '2026-01-25 09:00', ':historica');
  extraAliado('agricola-vallecaucana', 4.5, false, '2026-02-02 09:00', ':historica');
  reglas.push(
    {
      id: uuid('cfg:categoria:ganaderia'),
      alcance: 'categoria',
      categoriaId: categoriaId.ganaderia,
      porcentaje: 3.2,
      activo: true,
      actualizadoEn: ts('2026-02-18 09:30'),
    },
    {
      id: uuid('cfg:categoria:agroindustria'),
      alcance: 'categoria',
      categoriaId: categoriaId.agroindustria,
      porcentaje: 3.5,
      activo: true,
      actualizadoEn: ts('2026-03-02 09:30'),
    },
    {
      id: uuid('cfg:categoria:piscicultura:historica'),
      alcance: 'categoria',
      categoriaId: categoriaId.piscicultura,
      porcentaje: 2,
      activo: false,
      actualizadoEn: ts('2026-01-30 09:30'),
    },
  );
  datos['comision-config'].push(...reglas);

  return {
    base,
    azar,
    datos,
    municipios,
    categoriaId,
    categoriaSlug,
    aliados,
    compradores,
    admin,
    metaProductos: new Map(),
    pedidos: [],
  };
}
