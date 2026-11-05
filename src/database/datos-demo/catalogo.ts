/**
 * Catálogo de referencia del marketplace: familias de productos (tipo × marca × presentación) con precios en COP
 * realistas para 2026. Las marcas son ficticias (o las del juego base). Cada combinación tipo × marca es un
 * «grupo de comparación» que varios proveedores ofrecen con pequeñas diferencias de precio.
 *
 * Datos puros: el generador (`generar-productos.ts`) decide qué proveedores ofrecen cada grupo.
 */
import type { SlugCategoria } from './tipos.js';

export type TramosId =
  'cubeta' | 'bulto' | 'millar' | 'unidad' | 'paquete' | 'bolsa' | 'caja' | 'frasco' | 'ave' | 'rollo' | 'equipo';

/** Tramos por volumen: [cantidad mínima, descuento]. Los cuatro primeros son los del generador del front. */
// prettier-ignore
export const TRAMOS: Readonly<Record<TramosId, readonly (readonly [number, number])[]>> = {
  cubeta: [[10, 0.02], [50, 0.04], [100, 0.06]],
  bulto: [[10, 0.03], [50, 0.06]],
  millar: [[5, 0.03]],
  unidad: [[3, 0.03]],
  paquete: [[10, 0.04]],
  bolsa: [[10, 0.04]],
  caja: [[5, 0.03], [20, 0.05]],
  frasco: [[6, 0.04], [24, 0.07]],
  ave: [[100, 0.07], [500, 0.12]],
  rollo: [[3, 0.03], [10, 0.06]],
  equipo: [[2, 0.03]],
};

export interface Presentacion {
  nombre: string;
  /** Forma corta y comparable entre proveedores (única por producto). */
  abrev: string;
  /** Precio relativo a la presentación principal (solo se usa en las secundarias). */
  factor: number;
  tramos: TramosId | null;
  /** Existencias típicas de un proveedor mediano. */
  stock: readonly [number, number];
  /** Cantidad por línea de pedido. */
  pedido: readonly [number, number];
}

/** [nombre del producto, clave del grupo, precio de referencia, descripción corta, presentación propia (opcional)] */
export type Tipo = readonly [
  nombre: string,
  clave: string,
  precio: number,
  detalle: string,
  presentacion?: Presentacion,
];
/** [nombre de la marca, factor de precio frente a la referencia] */
export type Marca = readonly [string, number];

export interface Familia {
  id: string;
  categoria: SlugCategoria;
  /** `null` = marca propia del proveedor (huevos, alevinos…). */
  marcas: readonly Marca[] | null;
  /** Prefijo de la marca propia («Genética Cundi»). */
  prefijoMarca?: string;
  principal: Presentacion;
  secundaria?: Presentacion;
  probSecundaria?: number;
  tipos: readonly Tipo[];
  /** Fracción de las combinaciones tipo × marca que se publican (los grupos del juego base siempre se publican). */
  cobertura: number;
  /** Qué tanto se pide frente a otros productos (consumibles > equipos). */
  rotacion: number;
}

const p = (
  nombre: string,
  abrev: string,
  tramos: TramosId | null,
  stock: readonly [number, number],
  pedido: readonly [number, number],
  factor = 1,
): Presentacion => ({ nombre, abrev, factor, tramos, stock, pedido });

const CUBETA = p('Cubeta x30', 'cubeta', 'cubeta', [40, 700], [10, 120]);
const CAJA_HUEVO = p('Caja x180', 'caja', 'caja', [8, 120], [2, 25], 5.8);
const BULTO_40 = p('Bulto 40 kg', 'bulto', 'bulto', [20, 300], [3, 60]);
const BULTO_20 = p('Bulto 20 kg', 'bulto20', 'bulto', [20, 260], [2, 30], 0.55);
const BULTO_50 = p('Bulto 50 kg', 'bulto', 'bulto', [25, 350], [3, 70]);
const BULTO_25 = p('Bulto 25 kg', 'bulto', 'bulto', [20, 300], [2, 40]);
const AVE = p('Unidad', 'unidad', 'ave', [200, 3000], [50, 800]);
const UNIDAD = p('Unidad', 'unidad', 'unidad', [5, 90], [1, 8]);
const UNIDAD_CONSUMO = p('Unidad', 'unidad', 'frasco', [20, 400], [2, 36]);
const UNIDAD_ECONOMICA = p('Unidad', 'unidad', 'frasco', [30, 500], [2, 40]);
const EQUIPO = p('Unidad', 'unidad', 'equipo', [3, 40], [1, 4]);
const EQUIPO_GRANDE = p('Unidad', 'unidad', null, [1, 8], [1, 2]);
const MILLAR = p('Millar', 'millar', 'millar', [6, 120], [1, 15]);
const CIENTO = p('Ciento', 'ciento', null, [60, 900], [1, 12], 0.123);
const BOLSA_5 = p('Bolsa 5 kg', 'bolsa', 'bolsa', [20, 260], [2, 40]);
const BOLSA_1 = p('Bolsa 1 kg', 'bolsa', 'bolsa', [30, 400], [2, 40]);
const BOLSA_100 = p('Bolsa 100 g', 'bolsa', 'bolsa', [40, 500], [2, 40]);
const BOLSA_10KG = p('Bolsa 10 kg', 'bolsa', 'bolsa', [15, 200], [1, 20]);
const SOBRE = p('Sobre', 'sobre', 'bolsa', [40, 500], [2, 40]);
const PAQUETE_100 = p('Paquete x100', 'paquete', 'paquete', [30, 450], [3, 50]);
const PAQUETE_50 = p('Paquete x50', 'paquete', 'paquete', [30, 400], [3, 40]);
const ROLLO = p('Rollo', 'rollo', 'rollo', [5, 70], [1, 8]);
const CANECA = p('Caneca 200 L', 'caneca', null, [6, 60], [1, 6]);
const BLOQUE_20 = p('Bloque 20 kg', 'bloque', null, [10, 120], [2, 30]);
const DOSIS_1000 = p('Frasco 1000 dosis', 'frasco', 'frasco', [10, 160], [1, 12]);
const CAJA_100 = p('Caja x100', 'caja', 'caja', [20, 260], [1, 10]);

// ───────────────────────────── AVICULTURA ─────────────────────────────
// prettier-ignore
const MARCAS_PONEDORAS: readonly Marca[] = [
  ['NutriPostura', 1], ['Avimax', 1.06], ['Ponedora Oro', 1.1], ['Granjero Plus', 0.95], ['AviCampo', 0.92], ['Postura Fuerte', 1.03], ['ProteAgro', 0.98],
];
// prettier-ignore
const MARCAS_POLLO: readonly Marca[] = [
  ['PolloFuerte', 1.04], ['Avimax', 1.06], ['Pollo Dorado', 1], ['GranjaPlus', 0.96], ['NutriPollo', 0.93], ['AviCampo', 0.92],
];

// prettier-ignore
const AVICULTURA: readonly Familia[] = [
  {
    id: 'huevo', categoria: 'avicultura', marcas: null, principal: CUBETA, secundaria: CAJA_HUEVO, probSecundaria: 0.25, cobertura: 1, rotacion: 5,
    tipos: [
      ['Huevo AA', 'aa', 16500, 'Huevo fresco clasificado AA, empacado en cubeta de 30 unidades. Postura del día, sin lavar.'],
      ['Huevo A', 'a', 15200, 'Huevo A para panadería y restaurantes. Cubeta de 30 unidades.'],
      ['Huevo AAA', 'aaa', 18900, 'Huevo extra grande AAA, calibre uniforme, ideal para supermercados y tiendas.'],
      ['Huevo B', 'b', 13800, 'Huevo B de buen peso para uso industrial y de cocina.'],
      ['Huevo C', 'c', 12400, 'Huevo C económico para repostería y procesamiento.'],
      ['Huevo orgánico', 'organico', 24500, 'Huevo de gallinas en pastoreo alimentadas sin hormonas. Cubeta de 30 unidades.'],
      ['Huevo criollo de campo', 'criollo', 21000, 'Huevo de gallina criolla de patio, cáscara de color variado.'],
      ['Huevo rojo AA', 'rojo-aa', 17600, 'Huevo de cáscara roja clasificado AA, postura de gallinas de línea parda.'],
    ],
  },
  {
    id: 'conc-ponedoras', categoria: 'avicultura', marcas: MARCAS_PONEDORAS, principal: BULTO_40, secundaria: BULTO_20, probSecundaria: 0.2, cobertura: 0.55, rotacion: 4,
    tipos: [
      ['Concentrado para ponedoras iniciación', 'iniciacion', 125000, 'Alimento balanceado 20 % de proteína para pollitas de 0 a 6 semanas.'],
      ['Concentrado para ponedoras levante', 'levante', 112000, 'Alimento balanceado 15 % de proteína para pollitas de 7 a 16 semanas.'],
      ['Concentrado para ponedoras pre-postura', 'prepostura', 120000, 'Alimento de transición con calcio reforzado antes del inicio de postura.'],
      ['Concentrado para ponedoras fase 1', 'fase-1', 118000, 'Alimento balanceado 17 % de proteína para gallinas en postura.'],
      ['Concentrado para ponedoras fase 2', 'fase-2', 114000, 'Alimento para gallinas en postura de más de 45 semanas, 16 % de proteína.'],
      ['Concentrado para ponedoras fase 3', 'fase-3', 108000, 'Alimento para gallinas de postura tardía, con calcio de liberación lenta.'],
    ],
  },
  {
    id: 'conc-pollo', categoria: 'avicultura', marcas: MARCAS_POLLO, principal: BULTO_40, cobertura: 0.6, rotacion: 4,
    tipos: [
      ['Concentrado para pollo de engorde preinicio', 'preinicio', 142000, 'Alimento 23 % de proteína para pollitos de 1 a 10 días.'],
      ['Concentrado para pollo de engorde inicio', 'inicio', 136000, 'Alimento 22 % de proteína para pollos de 11 a 21 días.'],
      ['Concentrado para pollo de engorde crecimiento', 'crecimiento', 130000, 'Alimento 20 % de proteína para pollos de 22 a 32 días.'],
      ['Concentrado para pollo de engorde engorde', 'engorde', 124000, 'Alimento de acabado 18 % de proteína para pollos de más de 33 días.'],
      ['Concentrado para pollo de engorde finalización', 'finalizacion', 120000, 'Alimento de retiro sin promotores para la última semana.'],
    ],
  },
  {
    id: 'aves-vivas', categoria: 'avicultura', marcas: [['Línea Roja', 1], ['Línea Blanca', 1], ['Genética Andina', 1.08], ['Pardo Sabanero', 0.95]], principal: AVE, cobertura: 0.5, rotacion: 2,
    tipos: [
      ['Pollita ponedora 16 semanas', 'pollita-16', 21500, 'Pollita ponedora de 16 semanas, vacunada y lista para iniciar postura. Mínimo 50 unidades.'],
      ['Pollita ponedora de 1 día', 'pollita-1d', 3400, 'Pollita ponedora de un día de nacida, vacunada contra Marek. Pedido mínimo 100 unidades.'],
      ['Pollito de engorde de 1 día', 'pollito-engorde', 2500, 'Pollito de engorde de un día, vacunado, en caja de 100 unidades.'],
      ['Pollita de levante 8 semanas', 'pollita-8', 12500, 'Pollita de 8 semanas desparasitada y con plan de vacunación al día.'],
      ['Gallina ponedora de descarte', 'descarte', 14000, 'Gallina ponedora de descarte, sana y con peso uniforme, para sacrificio.'],
      ['Gallina criolla reproductora', 'criolla', 38000, 'Gallina criolla de 6 meses, buena madre y ponedora, para sistemas de patio.'],
      ['Pollo campesino de 8 semanas', 'campesino', 18000, 'Pollo de lento crecimiento criado en semipastoreo, listo para sacrificio.'],
    ],
  },
  {
    id: 'sanidad-aves', categoria: 'avicultura', marcas: [['VetAvi', 1.05], ['SanaAve', 1], ['BioGranja', 0.95], ['AvioVet', 1.08], ['Granja Sana', 0.93]], principal: UNIDAD_CONSUMO, cobertura: 0.35, rotacion: 2,
    tipos: [
      ['Vitaminas ADE hidrosolubles 100 g', 'vit-ade', 18000, 'Complejo vitamínico en polvo soluble para aves en estrés o recuperación.'],
      ['Complejo B inyectable 100 ml', 'complejo-b', 24000, 'Vitaminas del complejo B para aves y otras especies de granja.'],
      ['Electrolitos y vitaminas 1 kg', 'electrolitos', 22000, 'Electrolitos para el agua de bebida en épocas de calor.'],
      ['Desinfectante yodado para galpones 1 L', 'yodado', 38000, 'Desinfectante de amplio espectro para galpones y equipos.'],
      ['Antibiótico oral para aves 100 g', 'antibiotico', 28000, 'Polvo soluble para tratamiento respiratorio y digestivo en aves.'],
      ['Vacuna Newcastle', 'newcastle', 48000, 'Vacuna viva contra Newcastle, frasco de 1000 dosis. Requiere cadena de frío.', DOSIS_1000],
      ['Vacuna Gumboro', 'gumboro', 52000, 'Vacuna viva contra enfermedad de Gumboro, frasco de 1000 dosis.', DOSIS_1000],
      ['Desparasitante para aves 250 ml', 'desparasitante', 26000, 'Antiparasitario interno de amplio espectro para el agua de bebida.'],
      ['Probiótico para aves 500 g', 'probiotico', 45000, 'Cultivos lácticos para equilibrar la flora intestinal.'],
      ['Insecticida para galpones 1 L', 'insecticida', 42000, 'Control de ácaros y moscas en galpones y cama.'],
      ['Rodenticida en cebo 1 kg', 'rodenticida', 27000, 'Cebo en bloque para control de roedores en bodegas y galpones.'],
      ['Acidificante de agua 5 L', 'acidificante', 85000, 'Mezcla de ácidos orgánicos para mejorar la calidad del agua de bebida.'],
    ],
  },
  {
    id: 'equipos-aves', categoria: 'avicultura', marcas: [['Avigranja', 1], ['TecnoAve', 1.07], ['Equipagro', 0.94]], principal: EQUIPO, cobertura: 0.5, rotacion: 0.8,
    tipos: [
      ['Bebedero automático tipo campana', 'bebedero-campana', 38000, 'Bebedero de campana con regulador de nivel, para 100 aves.'],
      ['Comedero tolva 10 kg', 'comedero-tolva', 45000, 'Comedero tipo tolva con capacidad de 10 kg y plato antidesperdicio.'],
      ['Comedero lineal de 1 m', 'comedero-lineal', 32000, 'Comedero lineal plástico con rejilla para pollitas.'],
      ['Nido ponedor de 10 huecos', 'nido-10', 280000, 'Nido metálico galvanizado de 10 huecos con perchas.'],
      ['Criadora a gas para 1000 pollitos', 'criadora-gas', 420000, 'Criadora a gas propano con termostato y encendido piezoeléctrico.'],
      ['Termómetro-higrómetro digital', 'termo-higro', 36000, 'Medidor de temperatura y humedad con memoria de máximos y mínimos.'],
      ['Jaula de postura para 4 aves', 'jaula-4', 210000, 'Jaula galvanizada de postura para cuatro aves, con bandeja recolectora.'],
      ['Campana de calefacción eléctrica', 'campana-electrica', 165000, 'Campana de 250 W para el levante de pollitos.'],
      ['Malla para encierro de gallinero', 'malla-gallinero', 190000, 'Malla hexagonal galvanizada de 1,8 m de alto, rollo de 50 m.', ROLLO],
      ['Cortina plástica para galpón', 'cortina', 12000, 'Cortina de polietileno calibre 8 por metro lineal, 2 m de ancho.', ROLLO],
      ['Báscula digital para aves 40 kg', 'bascula-aves', 240000, 'Báscula digital con plato y función de pesaje de lotes.'],
      ['Línea de bebederos de niple de 12 m', 'linea-niple', 135000, 'Línea completa con 100 niples, regulador de presión y tubería.'],
    ],
  },
];

// ───────────────────────────── GANADERÍA ─────────────────────────────
// prettier-ignore
const GANADERIA: readonly Familia[] = [
  {
    id: 'sal', categoria: 'ganaderia', marcas: [['Ganasal', 1], ['SalViva', 1.05], ['Mineralplus', 0.96], ['Ganadero Fuerte', 1.02], ['PastoVivo', 0.93]], principal: BULTO_40, cobertura: 0.55, rotacion: 4,
    tipos: [
      ['Sal mineralizada 4 % fósforo', 'p4', 82000, 'Sal mineralizada con 4 % de fósforo para ganado de carne en pastoreo. Bulto de 40 kg.'],
      ['Sal mineralizada 6 % fósforo', 'p6', 90000, 'Sal mineralizada con 6 % de fósforo para ganado de carne y leche. Bulto de 40 kg.'],
      ['Sal mineralizada 8 % fósforo', 'p8', 98000, 'Sal mineralizada con 8 % de fósforo para ganado de leche y carne. Bulto de 40 kg.'],
      ['Sal mineralizada 10 % fósforo', 'p10', 104000, 'Sal mineralizada de alta fosfatación para vacas de alta producción. Bulto de 40 kg.'],
      ['Sal mineralizada con cobre y selenio', 'cu-se', 112000, 'Mineralizada con cobre, zinc y selenio para zonas deficientes. Bulto de 40 kg.'],
      ['Sal blanca para ganado', 'blanca', 52000, 'Sal común granulada para suplementación básica del hato. Bulto de 40 kg.'],
      ['Sal proteinizada', 'proteinizada', 124000, 'Sal con urea y minerales para suplementar en verano. Bulto de 40 kg.'],
    ],
  },
  {
    id: 'conc-bovino', categoria: 'ganaderia', marcas: [['LecheMax', 1], ['VacaFeliz', 1.04], ['Hato Real', 0.97], ['GanaNutri', 1], ['BovinoPlus', 0.93], ['Rumiante Oro', 1.08]], principal: BULTO_40, cobertura: 0.5, rotacion: 4,
    tipos: [
      ['Concentrado lechero 14 %', 'lechero-14', 78000, 'Concentrado de 14 % de proteína para vacas con buen pasto. Bulto de 40 kg.'],
      ['Concentrado lechero 16 %', 'lechero-16', 84000, 'Concentrado de 16 % de proteína para vacas en producción. Bulto de 40 kg.'],
      ['Concentrado lechero 18 %', 'lechero-18', 89500, 'Concentrado de 18 % de proteína para vacas en producción. Bulto de 40 kg.'],
      ['Concentrado lechero 20 %', 'lechero-20', 96000, 'Concentrado de 20 % de proteína para vacas de alta producción. Bulto de 40 kg.'],
      ['Concentrado para ceba de bovinos', 'ceba', 82000, 'Concentrado energético para engorde de novillos en confinamiento.'],
      ['Concentrado para terneros', 'terneros', 108000, 'Iniciador altamente palatable para terneros de 15 días a 3 meses.'],
      ['Concentrado para levante de novillas', 'novillas', 88000, 'Concentrado de levante para novillas de reemplazo, 16 % de proteína.'],
    ],
  },
  {
    id: 'suplementos-bovinos', categoria: 'ganaderia', marcas: [['Ganasal', 1], ['SalViva', 1.05], ['Mineralplus', 0.96]], principal: BULTO_25, cobertura: 0.65, rotacion: 2.5,
    tipos: [
      ['Bloque multinutricional', 'bloque-multi', 62000, 'Bloque de melaza, urea y minerales para suplementar en verano. 20 kg.', BLOQUE_20],
      ['Bloque mineralizado de 10 kg', 'bloque-10', 38000, 'Bloque mineralizado de lamido para potreros y corrales.', p('Bloque 10 kg', 'bloque', null, [10, 160], [2, 40])],
      ['Melaza de caña', 'melaza', 240000, 'Melaza de caña en caneca de 200 L para mezclas y suplementación.', CANECA],
      ['Urea granulada para suplementación', 'urea-gan', 135000, 'Urea de 46 % para balanceo de raciones. Bulto de 50 kg.', BULTO_50],
      ['Núcleo mineral para ganado', 'nucleo', 115000, 'Premezcla de minerales y vitaminas para preparar mezclas en finca. Bulto de 25 kg.'],
      ['Bicarbonato de sodio ganadero', 'bicarbonato', 98000, 'Regulador ruminal para dietas con altos concentrados. Bulto de 25 kg.'],
      ['Levadura para rumiantes', 'levadura', 210000, 'Levadura viva para mejorar la digestibilidad. Bulto de 20 kg.', BULTO_20],
    ],
  },
  {
    id: 'sanidad-bovina', categoria: 'ganaderia', marcas: [['Bovivet', 1.05], ['GanaSalud', 1], ['VetCampo', 0.95], ['Rumivet', 1.08]], principal: UNIDAD_CONSUMO, cobertura: 0.4, rotacion: 2,
    tipos: [
      ['Ivermectina 1 % inyectable 500 ml', 'ivermectina', 78000, 'Endectocida inyectable de amplio espectro para bovinos.'],
      ['Oxitetraciclina de larga acción 100 ml', 'oxitetraciclina', 36000, 'Antibiótico inyectable de larga acción para bovinos y porcinos.'],
      ['Vitaminas ADE inyectable 500 ml', 'ade-bovino', 62000, 'Suplemento vitamínico inyectable para ganado en pastoreo.'],
      ['Garrapaticida de baño 1 L', 'garrapaticida', 48000, 'Concentrado para baño o aspersión contra garrapatas y moscas.'],
      ['Cicatrizante en aerosol 400 ml', 'cicatrizante', 32000, 'Cicatrizante y repelente de moscas para heridas.'],
      ['Antimastítico intramamario x12 jeringas', 'antimastitico', 95000, 'Tratamiento intramamario para vacas en lactancia.'],
      ['Desparasitante oral para bovinos 1 L', 'desparasitante-bov', 58000, 'Antiparasitario oral para control de nemátodos gastrointestinales.'],
      ['Suero reconstituyente 500 ml', 'suero', 14000, 'Solución electrolítica para rehidratación de terneros.'],
      ['Hierro inyectable para terneros 100 ml', 'hierro-ternero', 33000, 'Hierro dextrano para prevenir anemia en terneros.'],
      ['Calcio-fósforo inyectable 500 ml', 'calcio-fosforo', 38000, 'Solución de calcio y fósforo para hipocalcemia posparto.'],
      ['Selenio y vitamina E 100 ml', 'selenio-e', 41000, 'Inyectable para prevenir distrofia muscular y retención de placenta.'],
    ],
  },
  {
    id: 'equipos-ganaderia', categoria: 'ganaderia', marcas: [['Cercagro', 1], ['Ganatec', 1.06], ['Campo Seguro', 0.94]], principal: EQUIPO, cobertura: 0.45, rotacion: 0.8,
    tipos: [
      ['Electrificador de cerca 10 km', 'electrificador', 520000, 'Electrificador de red o solar con alcance de 10 km y protección contra rayos.'],
      ['Alambre de púas calibre 14', 'alambre-puas', 185000, 'Alambre de púas galvanizado, rollo de 500 m.', ROLLO],
      ['Alambre liso galvanizado calibre 12', 'alambre-liso', 215000, 'Alambre liso galvanizado de alta resistencia, rollo de 500 m.', ROLLO],
      ['Aisladores para cerca eléctrica x100', 'aisladores', 62000, 'Aisladores plásticos tipo anillo para cerca eléctrica.', CAJA_100],
      ['Grapas galvanizadas para cerca', 'grapas', 9500, 'Grapas galvanizadas de 1 1/2", precio por kilo.', p('Kilo', 'kilo', 'bolsa', [60, 600], [5, 50])],
      ['Bebedero para ganado 250 L', 'bebedero-250', 190000, 'Bebedero plástico de alta resistencia con flotador.'],
      ['Comedero para ganado de 2 m', 'comedero-2m', 240000, 'Comedero plástico antidesperdicio para bovinos.'],
      ['Báscula ganadera 1000 kg', 'bascula-ganado', 3800000, 'Báscula con celdas de carga y visor digital para corral.', EQUIPO_GRANDE],
      ['Ordeñadora portátil 2 puestos', 'ordenadora', 4200000, 'Ordeñadora portátil con bomba de vacío y dos unidades de ordeño.', EQUIPO_GRANDE],
      ['Manguera de riego para potreros', 'manguera-potrero', 160000, 'Manguera de polietileno de 1" para riego de potreros, rollo de 100 m.', ROLLO],
      ['Aretes de identificación x50', 'aretes', 55000, 'Aretes plásticos numerados con aplicador, caja de 50 unidades.', CAJA_100],
      ['Pistola dosificadora 50 ml', 'pistola-dosificadora', 42000, 'Pistola dosificadora regulable para drogas orales e inyectables.'],
    ],
  },
];

// ───────────────────────────── PORCICULTURA ─────────────────────────────
// prettier-ignore
const PORCICULTURA: readonly Familia[] = [
  {
    id: 'conc-cerdo', categoria: 'porcicultura', marcas: [['PorciPlus', 1], ['CerdoFuerte', 1.05], ['Porcigan', 0.96], ['GranjaNutri', 0.93], ['PorciOro', 1.08]], principal: BULTO_40, cobertura: 0.6, rotacion: 4,
    tipos: [
      ['Concentrado cerdo preiniciación', 'preiniciacion', 168000, 'Alimento altamente digestible 22 % de proteína para lechones de 7 a 21 días.'],
      ['Concentrado cerdo iniciación', 'iniciacion', 150000, 'Alimento 20 % de proteína para lechones de 21 a 25 kg.'],
      ['Concentrado cerdo levante', 'levante', 96500, 'Alimento para cerdos de 25 a 60 kg, 18 % de proteína. Bulto de 40 kg.'],
      ['Concentrado cerdo ceba', 'ceba', 92000, 'Alimento de engorde para cerdos de 60 kg al sacrificio. Bulto de 40 kg.'],
      ['Concentrado para cerdas gestantes', 'gestantes', 88000, 'Alimento para cerdas gestantes con fibra y minerales de reproducción.'],
      ['Concentrado para cerdas lactantes', 'lactantes', 94000, 'Alimento de alta densidad energética para cerdas lactantes.'],
      ['Concentrado para reproductores', 'reproductores', 98000, 'Alimento balanceado para verracos y cerdas de reemplazo.'],
    ],
  },
  {
    id: 'cerdos-vivos', categoria: 'porcicultura', marcas: null, prefijoMarca: 'Genética ', principal: UNIDAD, cobertura: 1, rotacion: 1.5,
    tipos: [
      ['Lechón destetado', 'lechon', 330000, 'Lechón destetado de 22 kg aprox., desparasitado y con plan sanitario inicial.'],
      ['Lechón recién destetado 8 kg', 'lechon-8', 210000, 'Lechón de 28 a 35 días, 8 kg aprox., vacunado y castrado.'],
      ['Cerdo de ceba en pie 100 kg', 'ceba-pie', 520000, 'Cerdo listo para sacrificio, 100 kg promedio, precio por animal.'],
      ['Cerda de reemplazo 100 kg', 'reemplazo', 1100000, 'Cerda cruzada de 100 kg con selección genética para cría.'],
      ['Cerda de cría gestante', 'cerda-gestante', 1450000, 'Cerda de segundo parto con gestación confirmada.'],
      ['Verraco reproductor', 'verraco', 2200000, 'Verraco de línea terminal con certificado sanitario.'],
    ],
  },
  {
    id: 'sanidad-cerdos', categoria: 'porcicultura', marcas: [['Porcivet', 1.05], ['GranjaSalud', 1], ['VetPorc', 0.95]], principal: UNIDAD_CONSUMO, cobertura: 0.45, rotacion: 2,
    tipos: [
      ['Hierro dextrano inyectable 100 ml', 'hierro', 36000, 'Hierro inyectable para prevenir anemia en lechones.'],
      ['Vitaminas para lechones 100 ml', 'vitaminas-lechones', 28000, 'Complejo vitamínico inyectable para lechones y cerdos en crecimiento.'],
      ['Desparasitante para cerdos 1 L', 'desparasitante-cerdos', 54000, 'Antiparasitario de amplio espectro para el alimento o el agua.'],
      ['Antibiótico inyectable para cerdos 100 ml', 'antibiotico-cerdos', 44000, 'Antibiótico de amplio espectro para infecciones respiratorias y digestivas.'],
      ['Vacuna parvovirosis y erisipela', 'vacuna-parvo', 82000, 'Vacuna combinada para cerdas de cría, frasco de 25 dosis.'],
      ['Desinfectante para corrales 5 L', 'desinfectante-corrales', 78000, 'Desinfectante concentrado para porquerizas y equipos.'],
      ['Acidificante de agua 5 L', 'acidificante-cerdos', 85000, 'Mezcla de ácidos orgánicos para el agua de bebida.'],
      ['Probiótico para cerdos 1 kg', 'probiotico-cerdos', 62000, 'Probiótico en polvo para lechones destetados.'],
      ['Antidiarreico oral para lechones 250 ml', 'antidiarreico', 33000, 'Solución oral para el control de diarreas en lactancia y destete.'],
    ],
  },
  {
    id: 'equipos-cerdos', categoria: 'porcicultura', marcas: [['Porcitec', 1], ['Granja Moderna', 1.06]], principal: EQUIPO, cobertura: 0.55, rotacion: 0.8,
    tipos: [
      ['Comedero tolva para cerdos 50 kg', 'comedero-tolva-cerdos', 190000, 'Comedero tolva galvanizado de 50 kg de capacidad, 4 bocas.'],
      ['Bebedero chupo de acero x10', 'chupo', 85000, 'Chupos de acero inoxidable para cerdos con rosca de 1/2".', CAJA_100],
      ['Lámpara infrarroja 250 W', 'lampara-infrarroja', 48000, 'Lámpara de calor para lechones, con soporte y cable.'],
      ['Cama térmica para lechones', 'cama-termica', 135000, 'Placa térmica de 60 x 40 cm para sala de maternidad.'],
      ['Pistola de vacunación 5 ml', 'pistola-5ml', 52000, 'Pistola automática de vacunación con aguja intercambiable.'],
      ['Báscula para cerdos 300 kg', 'bascula-cerdos', 1450000, 'Báscula de plataforma con jaula para pesaje de cerdos.', EQUIPO_GRANDE],
      ['Piso plástico ranurado para lechones', 'piso-ranurado', 120000, 'Piso plástico ranurado de 60 x 120 cm, fácil de lavar.'],
      ['Hidrolavadora para corrales', 'hidrolavadora-corrales', 1200000, 'Hidrolavadora industrial de 2500 psi con manguera de 10 m.', EQUIPO_GRANDE],
    ],
  },
  {
    id: 'suplementos-cerdos', categoria: 'porcicultura', marcas: [['Porcigan', 1], ['PorciPlus', 1.04], ['GranjaNutri', 0.96]], principal: BULTO_25, cobertura: 0.45, rotacion: 2,
    tipos: [
      ['Premezcla vitamínico-mineral para cerdos', 'premezcla', 210000, 'Premezcla para fabricar alimento en finca. Bulto de 25 kg.'],
      ['Aceite de palma protegido', 'aceite-palma', 150000, 'Fuente de energía grasa para dietas de lechones y lactancia. 20 kg.', BULTO_20],
      ['Lisina 98 %', 'lisina', 560000, 'Aminoácido sintético para balancear dietas. Bulto de 25 kg.'],
      ['Metionina 99 %', 'metionina', 740000, 'Aminoácido sintético para dietas de aves y cerdos. Bulto de 25 kg.'],
      ['Salvado de arroz', 'salvado', 52000, 'Subproducto fibroso del arroz para raciones de cerdos y ganado. Bulto de 40 kg.', BULTO_40],
      ['Torta de soya', 'torta-soya', 98000, 'Fuente de proteína vegetal, 46 %. Bulto de 40 kg.', BULTO_40],
      ['Maíz molido', 'maiz-molido', 72000, 'Maíz amarillo molido para elaboración de raciones. Bulto de 40 kg.', BULTO_40],
      ['Harina de pescado', 'harina-pescado', 185000, 'Harina de pescado 60 % de proteína. Bulto de 40 kg.', BULTO_40],
    ],
  },
];

// ───────────────────────────── PISCICULTURA ─────────────────────────────
// prettier-ignore
const PISCICULTURA: readonly Familia[] = [
  {
    id: 'alevinos', categoria: 'piscicultura', marcas: null, principal: MILLAR, secundaria: CIENTO, probSecundaria: 0.5, cobertura: 1, rotacion: 2,
    tipos: [
      ['Alevino de tilapia roja', 'tilapia-roja', 180000, 'Alevino revertido sexualmente, 2–3 g, con certificado sanitario. Se vende por millar o por ciento.'],
      ['Alevino de cachama blanca', 'cachama-blanca', 210000, 'Alevino de cachama blanca 3–4 g, transportado con oxígeno. Por millar.'],
      ['Alevino de tilapia nilótica', 'tilapia-nilotica', 150000, 'Alevino de tilapia nilótica revertida, 2–3 g, de línea de rápido crecimiento.'],
      ['Alevino de cachama negra', 'cachama-negra', 205000, 'Alevino de cachama negra de 3 g, con transporte en bolsa con oxígeno.'],
      ['Alevino de bocachico', 'bocachico', 190000, 'Alevino de bocachico de 3–4 g, especie nativa para policultivo.'],
      ['Alevino de trucha arcoíris', 'trucha', 320000, 'Alevino de trucha arcoíris de 5 g para aguas frías, certificado sanitario.'],
      ['Alevino de yamú', 'yamu', 240000, 'Alevino de yamú de 3 g, especie amazónica de buen precio.'],
      ['Alevino de carpa', 'carpa', 130000, 'Alevino de carpa común para policultivo y control de algas.'],
      ['Alevino de bagre rayado', 'bagre', 410000, 'Alevino de bagre rayado de 4 g con certificado sanitario.'],
      ['Ovas embrionadas de trucha', 'ovas-trucha', 260000, 'Ovas embrionadas de trucha arcoíris, millar, con 95 % de ojo visible.'],
      ['Alevino de tambacú', 'tambacu', 215000, 'Alevino de híbrido tambacú de 3 g de rápido crecimiento.'],
    ],
  },
  {
    id: 'conc-peces', categoria: 'piscicultura', marcas: [['AcuaNutri', 1], ['PiscisPlus', 1.05], ['Aquagan', 0.96], ['PezFuerte', 0.93]], principal: BULTO_40, cobertura: 0.65, rotacion: 4,
    tipos: [
      ['Concentrado para peces iniciación 45 %', 'inicio-45', 168000, 'Alimento en polvo fino 45 % de proteína para alevinos. Bulto de 40 kg.'],
      ['Concentrado para peces levante 38 %', 'levante-38', 150000, 'Alimento extruido 38 % de proteína para juveniles. Bulto de 40 kg.'],
      ['Concentrado para peces 32 %', 'peces-32', 134000, 'Alimento extruido flotante 32 % de proteína para levante. Bulto de 40 kg.'],
      ['Concentrado para peces engorde 28 %', 'engorde-28', 122000, 'Alimento extruido 28 % de proteína para engorde. Bulto de 40 kg.'],
      ['Concentrado para trucha 40 %', 'trucha-40', 185000, 'Alimento extruido hundible 40 % de proteína para trucha. Bulto de 40 kg.'],
      ['Concentrado para cachama 28 %', 'cachama-28', 118000, 'Alimento extruido flotante 28 % de proteína para cachama. Bulto de 40 kg.'],
      ['Concentrado para tilapia 24 %', 'tilapia-24', 108000, 'Alimento extruido flotante 24 % de proteína para engorde de tilapia.'],
    ],
  },
  {
    id: 'equipos-peces', categoria: 'piscicultura', marcas: [['Piscitec', 1], ['Aquatec', 1.06]], principal: EQUIPO, cobertura: 0.55, rotacion: 0.8,
    tipos: [
      ['Aireador de paletas 1 HP', 'aireador', 2900000, 'Aireador de paletas con motor de 1 HP para estanques de tilapia.', EQUIPO_GRANDE],
      ['Soplador de aire 1.5 HP', 'soplador', 1900000, 'Soplador regenerativo para difusores de aire en estanques y tanques.', EQUIPO_GRANDE],
      ['Red de arrastre 20 m', 'red-arrastre', 480000, 'Red de arrastre con plomos y flotadores para cosecha de estanques.'],
      ['Atarraya de 3 m', 'atarraya', 150000, 'Atarraya de nylon de 3 m para muestreo y pesca.'],
      ['Kit de análisis de agua', 'kit-agua', 240000, 'Kit colorimétrico de pH, amonio, nitritos y dureza.'],
      ['Oxímetro portátil', 'oximetro', 1350000, 'Medidor digital de oxígeno disuelto y temperatura con sonda de 5 m.', EQUIPO_GRANDE],
      ['Jaula flotante de 6 m³', 'jaula-flotante', 3200000, 'Jaula flotante para cultivo en embalses, con malla y flotadores.', EQUIPO_GRANDE],
      ['Malla anjeo para cosecha', 'malla-anjeo', 18000, 'Malla anjeo plástica de 1 m de ancho, precio por metro.', ROLLO],
      ['Tanque plástico de 5000 L', 'tanque-5000', 1200000, 'Tanque plástico para transporte y cuarentena de peces.', EQUIPO_GRANDE],
      ['Cal agrícola para estanques', 'cal-estanques', 24000, 'Cal agrícola para desinfección y control de pH. Bulto de 50 kg.', BULTO_50],
      ['Probiótico para estanques 1 kg', 'probiotico-estanques', 68000, 'Bacterias benéficas para mejorar la calidad del agua y el fondo.', UNIDAD_CONSUMO],
      ['Comedero automático de 20 kg', 'comedero-automatico', 720000, 'Comedero automático programable con tolva de 20 kg.', EQUIPO_GRANDE],
    ],
  },
  {
    id: 'sanidad-peces', categoria: 'piscicultura', marcas: [['Piscivet', 1], ['AcuaSalud', 1.06]], principal: UNIDAD_CONSUMO, cobertura: 0.6, rotacion: 1.5,
    tipos: [
      ['Desinfectante para estanques 1 kg', 'desinfectante-estanques', 62000, 'Desinfectante a base de yodo para estanques y equipos.'],
      ['Vitamina C para peces 1 kg', 'vitamina-c', 84000, 'Vitamina C estabilizada para fortalecer el sistema inmune.'],
      ['Antiparasitario para peces 1 L', 'antiparasitario-peces', 76000, 'Tratamiento de baño contra ectoparásitos.'],
      ['Formalina para baños 5 L', 'formalina', 95000, 'Formalina técnica para baños profilácticos.'],
      ['Antibiótico medicado para peces 1 kg', 'antibiotico-peces', 120000, 'Premezcla medicada para el control de infecciones bacterianas.'],
      ['Azul de metileno 1 L', 'azul-metileno', 36000, 'Solución de azul de metileno para tratamiento de hongos en ovas y peces.'],
    ],
  },
];

// ───────────────────────────── AGRICULTURA ─────────────────────────────
// prettier-ignore
const MARCAS_SEMILLAS: readonly Marca[] = [['Semillas del Valle', 1], ['AgroSiembra', 1.04], ['Siembra Andina', 0.97], ['HortiPlus', 1.06]];

// prettier-ignore
const AGRICULTURA: readonly Familia[] = [
  {
    id: 'fertilizantes', categoria: 'agricultura', marcas: [['AgroFert', 1], ['CampoFértil', 1.04], ['Nutrisuelo', 0.97], ['FertiPlus', 1.02], ['TierraViva', 0.94], ['Abonos Andinos', 0.99]], principal: BULTO_50, cobertura: 0.45, rotacion: 4,
    tipos: [
      ['Fertilizante compuesto 15-15-15', 'npk-15', 148000, 'Fertilizante NPK 15-15-15 granulado para café, plátano y hortalizas. Bulto de 50 kg.'],
      ['Fertilizante compuesto 10-30-10', 'npk-10-30', 156000, 'Fertilizante NPK 10-30-10 de arranque para siembra y establecimiento. Bulto de 50 kg.'],
      ['Fertilizante compuesto 17-6-18-2', 'npk-17', 152000, 'Fertilizante de mantenimiento para café, con magnesio. Bulto de 50 kg.'],
      ['Fertilizante compuesto 25-4-24', 'npk-25', 162000, 'Fertilizante alto en nitrógeno y potasio para cultivos en producción. Bulto de 50 kg.'],
      ['Fertilizante compuesto 12-24-12', 'npk-12', 150000, 'Fertilizante para hortalizas y frutales en etapa de floración. Bulto de 50 kg.'],
      ['Fertilizante compuesto 18-18-18', 'npk-18', 168000, 'Fertilizante balanceado 18-18-18 de rápida solubilidad. Bulto de 50 kg.'],
      ['Urea 46 %', 'urea', 135000, 'Fuente concentrada de nitrógeno para pastos y cultivos. Bulto de 50 kg.'],
      ['DAP 18-46-0', 'dap', 205000, 'Fosfato diamónico, fuente de fósforo y nitrógeno. Bulto de 50 kg.'],
      ['Cloruro de potasio 60 %', 'kcl', 168000, 'Fuente de potasio para frutales, papa y plátano. Bulto de 50 kg.'],
      ['Sulfato de amonio', 'sulfato-amonio', 98000, 'Fuente de nitrógeno y azufre para pastos y arroz. Bulto de 50 kg.'],
      ['Nitrato de amonio 33 %', 'nitrato-amonio', 128000, 'Nitrógeno de rápida absorción para pastos y cultivos. Bulto de 50 kg.'],
      ['Abono orgánico compostado', 'compost', 36000, 'Abono orgánico compostado y estabilizado. Bulto de 40 kg.', BULTO_40],
      ['Gallinaza compostada', 'gallinaza', 28000, 'Gallinaza compostada, tamizada y lista para aplicar. Bulto de 40 kg.', BULTO_40],
      ['Cal dolomita', 'dolomita', 21000, 'Enmienda calcárea con magnesio para corregir la acidez del suelo. Bulto de 50 kg.'],
      ['Roca fosfórica', 'roca-fosforica', 45000, 'Fuente de fósforo de lenta liberación para suelos ácidos. Bulto de 50 kg.'],
    ],
  },
  {
    id: 'semillas-hortalizas', categoria: 'agricultura', marcas: MARCAS_SEMILLAS, principal: SOBRE, cobertura: 0.5, rotacion: 2.5,
    tipos: [
      ['Semilla de tomate chonto', 'tomate', 36000, 'Semilla híbrida de tomate chonto de crecimiento indeterminado. Sobre de 10 g.', SOBRE],
      ['Semilla de cebolla larga', 'cebolla-larga', 38000, 'Semilla certificada de cebolla larga (junca). Bolsa de 100 g.', BOLSA_100],
      ['Semilla de zanahoria', 'zanahoria', 18000, 'Semilla de zanahoria de raíz larga. Bolsa de 100 g.', BOLSA_100],
      ['Semilla de lechuga', 'lechuga', 15000, 'Semilla de lechuga batavia de alta germinación. Sobre de 25 g.', SOBRE],
      ['Semilla de cilantro', 'cilantro', 26000, 'Semilla de cilantro para siembra comercial. Bolsa de 500 g.', p('Bolsa 500 g', 'bolsa', 'bolsa', [30, 400], [2, 30])],
      ['Semilla de habichuela', 'habichuela', 32000, 'Semilla de habichuela de enredadera. Bolsa de 1 kg.', BOLSA_1],
      ['Semilla de pepino cohombro', 'pepino', 28000, 'Semilla híbrida de pepino cohombro para invernadero. Sobre de 25 g.', SOBRE],
      ['Semilla de pimentón', 'pimenton', 36000, 'Semilla de pimentón híbrido de fruto grueso. Sobre de 10 g.', SOBRE],
      ['Semilla de repollo', 'repollo', 22000, 'Semilla de repollo de cabeza compacta. Sobre de 25 g.', SOBRE],
      ['Semilla de ahuyama', 'ahuyama', 29000, 'Semilla de ahuyama de alto rendimiento. Bolsa de 500 g.', p('Bolsa 500 g', 'bolsa', 'bolsa', [30, 400], [2, 30])],
      ['Semilla de fríjol cargamanto', 'frijol', 68000, 'Semilla certificada de fríjol cargamanto. Bolsa de 5 kg.', BOLSA_5],
      ['Semilla de arveja', 'arveja', 62000, 'Semilla certificada de arveja de enredadera. Bolsa de 5 kg.', BOLSA_5],
      ['Semilla de maíz híbrido', 'maiz-hibrido', 98000, 'Semilla certificada de maíz amarillo híbrido, alto rendimiento. Bolsa de 5 kg.', BOLSA_5],
      ['Semilla de maíz criollo', 'maiz-criollo', 48000, 'Semilla de maíz criollo seleccionado. Bolsa de 5 kg.', BOLSA_5],
      ['Semilla de papa pastusa', 'papa-pastusa', 135000, 'Semilla certificada de papa pastusa suprema. Bulto de 50 kg.', BULTO_50],
      ['Semilla de papa criolla', 'papa-criolla', 170000, 'Semilla seleccionada de papa criolla. Bulto de 50 kg.', BULTO_50],
      ['Semilla de soya', 'soya', 88000, 'Semilla de soya de ciclo corto. Bolsa de 5 kg.', BOLSA_5],
      ['Semilla de sorgo forrajero', 'sorgo', 74000, 'Semilla de sorgo forrajero de alta producción. Bolsa de 5 kg.', BOLSA_5],
    ],
  },
  {
    id: 'pastos', categoria: 'agricultura', marcas: [['Pastoforte', 1], ['Forrajera Andina', 1.04], ['AgroPasto', 0.96]], principal: BOLSA_10KG, cobertura: 0.55, rotacion: 2,
    tipos: [
      ['Semilla de pasto brachiaria brizantha', 'brizantha', 180000, 'Semilla de brachiaria brizantha cultivar de alta producción de biomasa. Bolsa de 10 kg.'],
      ['Semilla de pasto brachiaria decumbens', 'decumbens', 150000, 'Semilla de brachiaria decumbens para suelos de baja fertilidad. Bolsa de 10 kg.'],
      ['Semilla de pasto mulato', 'mulato', 260000, 'Semilla de pasto mulato híbrido para pastoreo intensivo. Bolsa de 10 kg.'],
      ['Semilla de pasto kikuyo', 'kikuyo', 120000, 'Semilla de kikuyo para tierra fría. Bolsa de 10 kg.'],
      ['Semilla de pasto raigrás', 'raigras', 280000, 'Semilla de raigrás perenne para clima frío. Bolsa de 25 kg.', p('Bolsa 25 kg', 'bolsa', 'bolsa', [10, 150], [1, 12])],
      ['Esquejes de pasto king grass', 'king-grass', 85000, 'Esquejes de king grass para corte, paquete de 100 cañas.', PAQUETE_100],
      ['Esquejes de pasto maralfalfa', 'maralfalfa', 70000, 'Esquejes de maralfalfa para pasto de corte, paquete de 100 cañas.', PAQUETE_100],
      ['Semilla de alfalfa', 'alfalfa', 210000, 'Semilla de alfalfa certificada. Bolsa de 5 kg.', BOLSA_5],
      ['Semilla de avena forrajera', 'avena', 170000, 'Semilla de avena forrajera para ensilaje. Bulto de 50 kg.', BULTO_50],
      ['Mezcla forrajera para clima frío', 'mezcla-frio', 190000, 'Mezcla de gramíneas y leguminosas para praderas de altura. Bolsa de 10 kg.'],
    ],
  },
  {
    id: 'agroquimicos', categoria: 'agricultura', marcas: [['AgroProtek', 1], ['CampoSano', 1.05], ['Defensa Agro', 0.95], ['Cultivos Plus', 1.02]], principal: UNIDAD_ECONOMICA, cobertura: 0.4, rotacion: 3,
    tipos: [
      ['Herbicida glifosato 480 g/L (1 L)', 'glifosato', 28000, 'Herbicida sistémico no selectivo para control de malezas en presiembra.'],
      ['Herbicida 2,4-D amina (1 L)', '24d', 26000, 'Herbicida selectivo de hoja ancha para pastos y cereales.'],
      ['Herbicida selectivo para maíz (1 L)', 'herbicida-maiz', 62000, 'Herbicida posemergente selectivo para cultivos de maíz.'],
      ['Fungicida mancozeb 80 % (1 kg)', 'mancozeb', 42000, 'Fungicida protectante para papa, tomate y hortalizas.'],
      ['Fungicida a base de cobre (1 kg)', 'cobre', 38000, 'Fungicida bactericida cúprico para café, frutales y hortalizas.'],
      ['Fungicida sistémico (500 ml)', 'fungicida-sistemico', 78000, 'Fungicida sistémico curativo para roya y mildeo.'],
      ['Insecticida cipermetrina 25 % (1 L)', 'cipermetrina', 46000, 'Insecticida piretroide de contacto e ingestión.'],
      ['Insecticida clorpirifos 48 % (1 L)', 'clorpirifos', 62000, 'Insecticida de amplio espectro para suelos y follaje.'],
      ['Insecticida biológico Bt (500 g)', 'bt', 58000, 'Bacillus thuringiensis para control de orugas, apto para agricultura orgánica.'],
      ['Acaricida (500 ml)', 'acaricida', 70000, 'Acaricida de contacto para control de arañita roja.'],
      ['Coadyuvante adherente (1 L)', 'coadyuvante', 24000, 'Mejora la adherencia y cobertura de los productos fitosanitarios.'],
      ['Fertilizante foliar completo (1 L)', 'foliar', 36000, 'Fertilizante foliar con macro y micronutrientes.'],
      ['Regulador de pH para caldos (1 L)', 'regulador-ph', 18000, 'Acidificante para mejorar la eficacia de la mezcla de aspersión.'],
      ['Fungicida para semillas (500 g)', 'fungicida-semillas', 52000, 'Tratamiento de semillas contra hongos del suelo.'],
    ],
  },
  {
    id: 'bioinsumos-riego', categoria: 'agricultura', marcas: [['BioCampo', 1], ['Suelo Vivo', 1.05], ['Tierra Fértil', 0.96]], principal: UNIDAD_CONSUMO, cobertura: 0.5, rotacion: 1.5,
    tipos: [
      ['Micorrizas bolsa 1 kg', 'micorrizas', 38000, 'Inóculo de hongos micorrízicos para mejorar la absorción de fósforo.', BOLSA_1],
      ['Trichoderma 1 kg', 'trichoderma', 42000, 'Hongo benéfico para control biológico de enfermedades del suelo.', BOLSA_1],
      ['Humus de lombriz', 'humus', 48000, 'Humus de lombriz tamizado. Bulto de 40 kg.', BULTO_40],
      ['Cascarilla de arroz', 'cascarilla', 9000, 'Cascarilla de arroz para camas y sustratos. Bulto de 20 kg.', BULTO_20],
      ['Turba para almácigos', 'turba', 38000, 'Turba rubia para sustrato de almácigos. Bulto de 50 L.', p('Bulto 50 L', 'bulto', 'bulto', [20, 200], [2, 30])],
      ['Plástico para invernadero', 'plastico-invernadero', 1100000, 'Plástico de invernadero calibre 6 con protección UV, rollo de 4 x 50 m.', ROLLO],
      ['Malla sombra 80 %', 'malla-sombra', 640000, 'Malla sombra 80 % de 4 x 100 m, tejido resistente.', ROLLO],
      ['Mulch plástico', 'mulch', 380000, 'Cobertura plástica bicolor para cultivos, rollo de 1000 m.', ROLLO],
      ['Cinta de riego por goteo', 'cinta-goteo', 420000, 'Cinta de goteo de 16 mm, espaciada a 20 cm, rollo de 1000 m.', ROLLO],
      ['Manguera de riego 1 pulgada', 'manguera-1', 160000, 'Manguera de polietileno de 1", rollo de 100 m.', ROLLO],
      ['Aspersores de impacto x10', 'aspersores', 85000, 'Aspersores de impacto de 1/2" con boquilla de latón.', CAJA_100],
      ['Bandejas de germinación x25', 'bandejas-germinacion', 62000, 'Bandejas de poliestireno de 200 celdas para almácigos.', PAQUETE_50],
      ['Kit de riego por goteo 1 ha', 'kit-goteo', 1900000, 'Kit completo de riego por goteo para una hectárea, con filtro y cabezal.', EQUIPO_GRANDE],
      ['Estacas para tutorado x100', 'estacas', 78000, 'Estacas de madera inmunizada para tutorado, paquete de 100.', PAQUETE_100],
    ],
  },
];

// ───────────────────────────── MAQUINARIA ─────────────────────────────
// prettier-ignore
const MAQUINARIA: readonly Familia[] = [
  {
    id: 'guadanas', categoria: 'maquinaria', marcas: [['Fortaleza', 1], ['AgroMotor', 1.05], ['TitanCampo', 0.95], ['Vulcano', 1.1], ['RuralPower', 0.9]], principal: EQUIPO, cobertura: 0.6, rotacion: 1.2,
    tipos: [
      ['Guadaña a gasolina 43 cc', 'g43', 920000, 'Guadaña 2 tiempos de 43 cc, eje rígido y arnés. Incluye disco y nylon.'],
      ['Guadaña a gasolina 52 cc', 'g52', 1180000, 'Guadaña 2 tiempos, 52 cc, eje rígido y arnés. Incluye disco y nylon.'],
      ['Guadaña a gasolina 63 cc', 'g63', 1420000, 'Guadaña profesional de 63 cc para uso intensivo. Incluye disco y nylon.'],
      ['Guadaña eléctrica 1500 W', 'g-electrica', 640000, 'Guadaña eléctrica de 1500 W, ligera, para jardines y cercas.'],
      ['Guadaña de batería', 'g-bateria', 980000, 'Guadaña a batería de litio con autonomía de 90 minutos.'],
    ],
  },
  {
    id: 'fumigadoras', categoria: 'maquinaria', marcas: [['Agrospray', 1], ['Fumigamax', 1.04], ['SprayPro', 0.96]], principal: EQUIPO, cobertura: 0.75, rotacion: 1.5,
    tipos: [
      ['Fumigadora de espalda 20 L', 'f20', 245000, 'Fumigadora manual de palanca, tanque de 20 litros, lanza de acero inoxidable.'],
      ['Fumigadora de espalda 16 L', 'f16', 215000, 'Fumigadora manual de palanca con tanque de 16 litros y boquilla regulable.'],
      ['Fumigadora de espalda a motor 25 L', 'f25-motor', 1350000, 'Fumigadora a motor de 2 tiempos con tanque de 25 L y alcance de 10 m.'],
      ['Fumigadora eléctrica de batería 20 L', 'f20-bateria', 420000, 'Fumigadora de batería recargable con autonomía de 6 horas.'],
      ['Fumigadora estacionaria 200 L', 'f200', 2800000, 'Equipo estacionario con bomba y manguera de 30 m para fumigación de fincas.', EQUIPO_GRANDE],
      ['Pulverizador manual 5 L', 'p5', 68000, 'Pulverizador de presión previa de 5 litros para huertas y jardines.'],
    ],
  },
  {
    id: 'bombas-energia', categoria: 'maquinaria', marcas: [['Fortaleza', 1], ['AguaFuerte', 1.05], ['Hidrocampo', 0.95], ['Energía Rural', 1.08]], principal: EQUIPO, cobertura: 0.55, rotacion: 1.2,
    tipos: [
      ['Motobomba 2" 6.5 HP', 'mb2', 1560000, 'Motobomba a gasolina de 2 pulgadas, 6.5 HP, para riego y trasiego de agua.', EQUIPO_GRANDE],
      ['Motobomba 3" 9 HP', 'mb3', 2350000, 'Motobomba a gasolina de 3 pulgadas, 9 HP, de alto caudal.', EQUIPO_GRANDE],
      ['Motobomba 1.5" 4 HP', 'mb15', 1100000, 'Motobomba liviana de 1,5 pulgadas, 4 HP, para riego por aspersión.', EQUIPO_GRANDE],
      ['Electrobomba sumergible 1 HP', 'sumergible', 980000, 'Electrobomba sumergible de 1 HP para pozo profundo.'],
      ['Electrobomba periférica 1 HP', 'periferica', 460000, 'Electrobomba periférica de 1 HP para presión doméstica y riego.'],
      ['Planta eléctrica 3 kVA', 'planta-3', 2600000, 'Planta eléctrica a gasolina de 3 kVA con arranque manual.', EQUIPO_GRANDE],
      ['Planta eléctrica 6.5 kVA', 'planta-65', 4900000, 'Planta eléctrica a gasolina de 6,5 kVA con arranque eléctrico.', EQUIPO_GRANDE],
      ['Motosierra 45 cc', 'motosierra', 780000, 'Motosierra de 45 cc con espada de 18" y cadena de repuesto.'],
      ['Hidrolavadora 2200 psi', 'hidrolavadora', 1100000, 'Hidrolavadora a gasolina de 2200 psi para limpieza de equipos y corrales.', EQUIPO_GRANDE],
    ],
  },
  {
    id: 'herramientas', categoria: 'maquinaria', marcas: [['Forjacampo', 1], ['Herramientas del Sur', 0.95], ['Acero Fino', 1.07]], principal: UNIDAD, cobertura: 0.5, rotacion: 1.5,
    tipos: [
      ['Machete 22 pulgadas con funda', 'machete', 24000, 'Machete de acero al carbono con mango plástico y funda de cuero.', UNIDAD_ECONOMICA],
      ['Pala redonda con cabo', 'pala', 38000, 'Pala redonda de acero forjado con cabo de madera.', UNIDAD_ECONOMICA],
      ['Azadón con cabo', 'azadon', 36000, 'Azadón de acero forjado de 3 lb con cabo de madera.', UNIDAD_ECONOMICA],
      ['Hacha 4 lb', 'hacha', 42000, 'Hacha de acero forjado de 4 libras con cabo de madera.', UNIDAD_ECONOMICA],
      ['Tijera de podar', 'tijera-podar', 48000, 'Tijera de podar de una mano con hoja de acero endurecido.', UNIDAD_ECONOMICA],
      ['Carretilla reforzada 100 L', 'carretilla', 185000, 'Carretilla de lámina calibre 20 con llanta neumática.', EQUIPO],
      ['Motocultor 7 HP', 'motocultor', 3900000, 'Motocultor a gasolina de 7 HP con fresas y tracción en dos velocidades.', EQUIPO_GRANDE],
      ['Picadora de pasto estacionaria', 'picadora', 2100000, 'Picadora de forraje con motor de 6.5 HP, capacidad de 800 kg/h.', EQUIPO_GRANDE],
      ['Molino de maíz manual', 'molino-manual', 280000, 'Molino manual de hierro fundido para maíz y granos.', EQUIPO],
      ['Molino de martillos 5 HP', 'molino-martillos', 3600000, 'Molino de martillos para granos y raciones, motor de 5 HP.', EQUIPO_GRANDE],
      ['Despulpadora de café', 'despulpadora', 1800000, 'Despulpadora de café de un cilindro con motor de 1 HP.', EQUIPO_GRANDE],
      ['Desgranadora de maíz', 'desgranadora', 1200000, 'Desgranadora de maíz con motor de gasolina, capacidad de 500 kg/h.', EQUIPO_GRANDE],
    ],
  },
  {
    id: 'repuestos', categoria: 'maquinaria', marcas: [['Fortaleza', 1], ['RepuMax', 1], ['AgroPartes', 0.95]], principal: UNIDAD_ECONOMICA, cobertura: 0.5, rotacion: 2,
    tipos: [
      ['Disco de corte de 3 puntas', 'disco-3', 22000, 'Disco de acero de 3 puntas para guadaña, 255 mm.'],
      ['Nylon redondo 3 mm', 'nylon', 38000, 'Línea de nylon redonda de 3 mm, rollo de 1 kg.'],
      ['Bujía para guadaña', 'bujia', 12000, 'Bujía de repuesto compatible con motores de 2 tiempos.'],
      ['Filtro de aire para guadaña', 'filtro-aire', 14000, 'Filtro de aire de espuma para guadañas de 43 a 63 cc.'],
      ['Cabezal de nylon universal', 'cabezal', 29000, 'Cabezal de golpe para línea de nylon, rosca universal.'],
      ['Arnés doble para guadaña', 'arnes', 85000, 'Arnés doble acolchado con gancho de seguridad.'],
      ['Cadena para motosierra 18 pulgadas', 'cadena', 52000, 'Cadena de repuesto de 18" paso 3/8".'],
      ['Sable guía de motosierra 18 pulgadas', 'sable', 96000, 'Espada guía de 18" para motosierras de 45 a 52 cc.'],
      ['Kit de empaques para fumigadora', 'kit-empaques', 24000, 'Juego de empaques, válvulas y filtros para fumigadoras de espalda.'],
    ],
  },
];

// ───────────────────────────── AGROINDUSTRIA ─────────────────────────────
// prettier-ignore
const AGROINDUSTRIA: readonly Familia[] = [
  {
    id: 'empaques-huevo', categoria: 'agroindustria', marcas: [['EmpaquesEco', 1], ['Cartonagro', 1.04], ['EcoPack', 0.96]], principal: PAQUETE_100, cobertura: 0.65, rotacion: 3,
    tipos: [
      ['Bandeja de cartón para huevo x30', 'bandeja-30', 78000, 'Bandeja de cartón reciclado para 30 huevos. Paquete de 100 unidades.'],
      ['Bandeja de cartón para huevo x12', 'bandeja-12', 52000, 'Bandeja de cartón reciclado para 12 huevos. Paquete de 100 unidades.'],
      ['Bandeja plástica para huevo x30', 'bandeja-plastica', 135000, 'Bandeja plástica reutilizable para 30 huevos. Paquete de 50 unidades.', PAQUETE_50],
      ['Caja de cartón para 12 bandejas', 'caja-12', 190000, 'Caja corrugada para transportar 12 bandejas de huevo. Paquete de 50 unidades.', PAQUETE_50],
      ['Estuche para media docena', 'estuche-6', 68000, 'Estuche de cartón para 6 huevos, paquete de 200 unidades.', p('Paquete x200', 'paquete', 'paquete', [20, 300], [2, 30])],
      ['Etiquetas adhesivas para huevo', 'etiquetas', 24000, 'Etiquetas adhesivas impresas con fecha de postura, rollo de 1000.', ROLLO],
    ],
  },
  {
    id: 'empaques-general', categoria: 'agroindustria', marcas: [['EcoPack', 1], ['Plastiagro', 1], ['Empacampo', 1.03]], principal: PAQUETE_100, cobertura: 0.5, rotacion: 2.5,
    tipos: [
      ['Costal de fibra 50 kg', 'costal-fibra', 220000, 'Costal de fibra natural para empaque de granos, paquete de 100.'],
      ['Costal de polipropileno 50 kg', 'costal-pp', 250000, 'Costal de polipropileno laminado, paquete de 100 unidades.'],
      ['Bolsa al vacío 20 x 30', 'bolsa-vacio', 48000, 'Bolsa de coextrusión para empacadora al vacío, paquete de 100.'],
      ['Canastilla plástica 40 L', 'canastilla', 28000, 'Canastilla plástica apilable de 40 L para frutas y hortalizas.', UNIDAD_ECONOMICA],
      ['Estiba plástica 1 x 1.2 m', 'estiba', 160000, 'Estiba plástica reforzada de 1 x 1,2 m, resistente a la humedad.', EQUIPO],
      ['Cinta de embalaje x6', 'cinta', 36000, 'Cinta de embalaje transparente de 48 mm, paquete de 6 rollos.', p('Paquete x6', 'paquete', 'paquete', [30, 400], [2, 30])],
      ['Hilo para costal', 'hilo-costal', 12000, 'Cono de hilo de polipropileno para cosedora de costales.', UNIDAD_ECONOMICA],
      ['Caja plegable para frutas 10 kg', 'caja-fruta', 70000, 'Caja corrugada para empaque de 10 kg de fruta, paquete de 25.', p('Paquete x25', 'paquete', 'paquete', [30, 400], [2, 30])],
      ['Bolsa biodegradable para hortalizas', 'bolsa-bio', 56000, 'Bolsa biodegradable de 30 x 40 cm, paquete de 500.', p('Paquete x500', 'paquete', 'paquete', [20, 300], [1, 20])],
      ['Bolsa plástica transparente 40 x 60', 'bolsa-40-60', 14000, 'Bolsa plástica calibre 2 para empaque de granos y fruta, por kilo.', p('Kilo', 'kilo', 'bolsa', [60, 600], [5, 80])],
    ],
  },
  {
    id: 'equipos-transformacion', categoria: 'agroindustria', marcas: [['Selloplus', 1], ['Industrial Campo', 1.05], ['TecnoProceso', 0.96]], principal: EQUIPO, cobertura: 0.55, rotacion: 0.8,
    tipos: [
      ['Selladora de bolsas 30 cm', 'selladora-30', 195000, 'Selladora de impulso de 30 cm para empaque de productos agrícolas.'],
      ['Selladora de bolsas 45 cm de pedal', 'selladora-45', 520000, 'Selladora de pedal de 45 cm con resistencia de repuesto.'],
      ['Empacadora al vacío de mesa', 'empacadora-vacio', 1900000, 'Empacadora al vacío de cámara para carnes, quesos y granos.', EQUIPO_GRANDE],
      ['Balanza digital 40 kg', 'balanza-40', 285000, 'Balanza digital de 40 kg con plato de acero inoxidable y batería.'],
      ['Balanza de plataforma 300 kg', 'balanza-300', 1150000, 'Balanza de plataforma de 300 kg con visor de alta visibilidad.', EQUIPO_GRANDE],
      ['Marmita de acero inoxidable 100 L', 'marmita', 3800000, 'Marmita de acero inoxidable con chaqueta de vapor y agitador.', EQUIPO_GRANDE],
      ['Pasteurizador de leche 100 L', 'pasteurizador', 5200000, 'Pasteurizador de baja temperatura con control digital.', EQUIPO_GRANDE],
      ['Mesa de acero inoxidable 2 m', 'mesa-acero', 1400000, 'Mesa de trabajo en acero inoxidable de 2 m con entrepaño.', EQUIPO_GRANDE],
      ['Molino de carne eléctrico', 'molino-carne', 980000, 'Molino de carne eléctrico de 1 HP con boca N.° 22.'],
      ['Termómetro digital de punzón', 'termometro-punzon', 38000, 'Termómetro digital de punzón con rango de -50 a 300 °C.', UNIDAD_CONSUMO],
      ['Deshidratador de frutas 10 bandejas', 'deshidratador', 2400000, 'Deshidratador eléctrico de 10 bandejas con control de temperatura.', EQUIPO_GRANDE],
    ],
  },
  {
    id: 'dotacion', categoria: 'agroindustria', marcas: [['Higienagro', 1], ['ProtegeCampo', 0.97]], principal: UNIDAD_ECONOMICA, cobertura: 0.65, rotacion: 2,
    tipos: [
      ['Guantes de nitrilo caja x100', 'guantes', 42000, 'Guantes de nitrilo desechables, caja de 100 unidades.', CAJA_100],
      ['Delantal impermeable', 'delantal', 18000, 'Delantal de PVC impermeable para procesos con agua.'],
      ['Botas de caucho', 'botas', 58000, 'Botas de caucho antideslizantes, par.'],
      ['Tapabocas desechables x50', 'tapabocas', 14000, 'Tapabocas de tres capas, caja de 50 unidades.', PAQUETE_50],
      ['Overol impermeable', 'overol', 55000, 'Overol impermeable con capucha para fumigación y lavado.'],
      ['Gorro desechable x100', 'gorro', 16000, 'Gorro desechable de polipropileno, paquete de 100.', PAQUETE_100],
      ['Desinfectante de amonio cuaternario 5 L', 'amonio', 68000, 'Desinfectante de amplio espectro para superficies, 5 L.'],
      ['Jabón desinfectante 5 L', 'jabon', 44000, 'Jabón líquido bactericida para manos y equipos, 5 L.'],
    ],
  },
];

export const FAMILIAS: readonly Familia[] = [
  ...AVICULTURA,
  ...GANADERIA,
  ...PORCICULTURA,
  ...PISCICULTURA,
  ...AGRICULTURA,
  ...MAQUINARIA,
  ...AGROINDUSTRIA,
];
