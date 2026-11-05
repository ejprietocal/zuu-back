/**
 * Proveedores (aliados) ficticios que se agregan a los 7 del juego base. Todos los nombres son inventados:
 * cualquier parecido con empresas reales es casual.
 */
import type { SlugCategoria } from './tipos.js';

export type Tamano = 'grande' | 'mediano' | 'pequeno';
export type MetodoPago = 'transferencia' | 'contraentrega' | 'efectivo' | 'acuerdo';
export type Glifo = 'egg' | 'leaf' | 'cow' | 'fish' | 'pig' | 'gear' | 'wheat' | 'box' | 'tractor' | 'sprout';

export interface AliadoSpec {
  /** Slug del aliado (base de su UUID: `uuid('aliado:<k>')`). */
  k: string;
  nombre: string;
  /** Nombre corto que usan como «marca propia» en huevos, alevinos, etc. */
  marca: string;
  /** Clave del municipio donde queda la tienda. */
  mun: string;
  glifo: Glifo;
  cats: readonly SlugCategoria[];
  principal: SlugCategoria;
  tam: Tamano;
  /** Radio de cobertura (km en línea recta). */
  radio: number;
  /** Multiplicador de precios del proveedor frente al precio de referencia. */
  precio: number;
  pagos: readonly MetodoPago[];
  usuario: string;
  descripcion: string;
  /** Fecha de alta, 'YYYY-MM-DD'. */
  alta: string;
  estado: 'aprobado' | 'pendiente' | 'suspendido';
  verificado: boolean;
  /** Solo suspendidos: desde cuándo (los pedidos del aliado son anteriores) y por qué. */
  suspendidoDesde?: string;
  motivoSuspension?: string;
  /** Solo para algunos: porcentaje de comisión propio. */
  comision?: number;
}

const T = 'transferencia' as const;
const C = 'contraentrega' as const;
const E = 'efectivo' as const;
const A = 'acuerdo' as const;

// prettier-ignore
export const ALIADOS_NUEVOS: readonly AliadoSpec[] = [
  {
    k: 'agro-capital', nombre: 'Mayorista Agro Capital', marca: 'Agro Capital', mun: 'bogota', glifo: 'box',
    cats: ['avicultura', 'ganaderia', 'porcicultura', 'piscicultura', 'agricultura', 'maquinaria', 'agroindustria'], principal: 'agricultura',
    tam: 'grande', radio: 430, precio: 0.96, pagos: [T, A], usuario: 'Gustavo Ramírez', alta: '2026-01-22', estado: 'aprobado', verificado: true, comision: 2,
    descripcion: 'Mayorista de insumos agropecuarios con bodega en Bogotá. Precios de volumen para almacenes, cooperativas y grandes productores de todo el centro del país.',
  },
  {
    k: 'insumos-sabana', nombre: 'Insumos Agropecuarios de la Sabana', marca: 'Insumos Sabana', mun: 'chia', glifo: 'leaf',
    cats: ['ganaderia', 'agricultura', 'avicultura', 'maquinaria'], principal: 'ganaderia',
    tam: 'mediano', radio: 150, precio: 1.0, pagos: [T, C, E], usuario: 'Claudia Bermúdez', alta: '2026-01-28', estado: 'aprobado', verificado: true,
    descripcion: 'Almacén agropecuario de la Sabana de Bogotá: nutrición para el hato lechero, fertilizantes y herramientas. Entregas diarias en Chía, Cajicá y Zipaquirá.',
  },
  {
    k: 'avicola-sabana-fresca', nombre: 'Avícola Sabana Fresca', marca: 'Sabana Fresca', mun: 'funza', glifo: 'egg',
    cats: ['avicultura', 'agroindustria'], principal: 'avicultura',
    tam: 'mediano', radio: 170, precio: 1.01, pagos: [T, C, A], usuario: 'Néstor Villamil', alta: '2026-02-03', estado: 'aprobado', verificado: true,
    descripcion: 'Granja avícola con clasificadora propia: huevo fresco AA, A y B todos los días, concentrado y empaques para productores de la Sabana.',
  },
  {
    k: 'agro-tequendama', nombre: 'Agroinsumos del Tequendama', marca: 'Tequendama', mun: 'la-mesa', glifo: 'sprout',
    cats: ['agricultura', 'ganaderia', 'porcicultura'], principal: 'agricultura',
    tam: 'pequeno', radio: 100, precio: 1.05, pagos: [T, C, E], usuario: 'Rosalba Cortés', alta: '2026-02-12', estado: 'aprobado', verificado: false,
    descripcion: 'Tienda agrícola de tierra templada: abonos, semillas de hortalizas y alimento para cerdos y ganado de las fincas del Tequendama.',
  },
  {
    k: 'ubate-ganadero', nombre: 'Distribuciones Ubaté Ganadero', marca: 'Ubaté Ganadero', mun: 'ubate', glifo: 'cow',
    cats: ['ganaderia', 'agricultura', 'maquinaria'], principal: 'ganaderia',
    tam: 'mediano', radio: 190, precio: 0.99, pagos: [T, C, A], usuario: 'Efraín Gómez', alta: '2026-01-30', estado: 'aprobado', verificado: true,
    descripcion: 'En el corazón de la cuenca lechera: sales, concentrados, drogas veterinarias, cercas eléctricas y semillas de pasto para el hato.',
  },
  {
    k: 'agro-cucuta', nombre: 'Insumos Agro Cúcuta', marca: 'Agro Cúcuta', mun: 'cucuta', glifo: 'wheat',
    cats: ['agricultura', 'ganaderia', 'avicultura', 'porcicultura'], principal: 'agricultura',
    tam: 'mediano', radio: 260, precio: 1.03, pagos: [T, C, E], usuario: 'Yolanda Peñaranda', alta: '2026-02-18', estado: 'aprobado', verificado: true,
    descripcion: 'Surtido completo para fincas del área metropolitana de Cúcuta, Pamplona y Ocaña: fertilizantes, concentrados, sanidad y herramientas.',
  },
  {
    k: 'agrovet-oriente', nombre: 'Agrovet Oriente', marca: 'Agrovet', mun: 'marinilla', glifo: 'cow',
    cats: ['ganaderia', 'agricultura', 'avicultura', 'porcicultura'], principal: 'ganaderia',
    tam: 'mediano', radio: 140, precio: 1.0, pagos: [T, C, A], usuario: 'Ángela Montoya', alta: '2026-02-05', estado: 'aprobado', verificado: true,
    descripcion: 'Agroveterinaria del Oriente antioqueño con entregas a fincas lecheras, porcícolas y avícolas. Asesoría técnica por WhatsApp.',
  },
  {
    k: 'porcicola-la-ceja', nombre: 'Porcícola Altos de La Ceja', marca: 'Altos de La Ceja', mun: 'la-ceja', glifo: 'pig',
    cats: ['porcicultura', 'agricultura'], principal: 'porcicultura',
    tam: 'mediano', radio: 160, precio: 0.98, pagos: [T, A], usuario: 'Fabio Arango', alta: '2026-02-20', estado: 'aprobado', verificado: true,
    descripcion: 'Productores de lechones y alimento balanceado para cerdos. Línea completa desde preiniciación hasta ceba con acompañamiento sanitario.',
  },
  {
    k: 'agrocentro-boyaca', nombre: 'Agrocentro Boyacá', marca: 'Agrocentro', mun: 'tunja', glifo: 'wheat',
    cats: ['agricultura', 'maquinaria', 'ganaderia', 'agroindustria'], principal: 'agricultura',
    tam: 'grande', radio: 250, precio: 0.97, pagos: [T, C, E, A], usuario: 'Mauricio Pinzón', alta: '2026-01-25', estado: 'aprobado', verificado: true, comision: 2.5,
    descripcion: 'El centro agrícola del altiplano: semilla de papa, abonos, agroquímicos y maquinaria liviana para cultivos de clima frío.',
  },
  {
    k: 'pecuarios-duitama', nombre: 'Insumos Pecuarios de Duitama', marca: 'Pecuarios Duitama', mun: 'duitama', glifo: 'cow',
    cats: ['ganaderia', 'avicultura', 'porcicultura'], principal: 'ganaderia',
    tam: 'mediano', radio: 150, precio: 1.0, pagos: [T, C, A], usuario: 'Libardo Sandoval', alta: '2026-02-09', estado: 'aprobado', verificado: true,
    descripcion: 'Alimentos balanceados, sales y sanidad para ganadería de leche y avicultura en el valle de Sogamoso, Paipa y Duitama.',
  },
  {
    k: 'truchas-altiplano', nombre: 'Truchas del Altiplano', marca: 'Truchas del Altiplano', mun: 'paipa', glifo: 'fish',
    cats: ['piscicultura'], principal: 'piscicultura',
    tam: 'pequeno', radio: 260, precio: 1.04, pagos: [T, A], usuario: 'Marlén Torres', alta: '2026-03-02', estado: 'aprobado', verificado: true,
    descripcion: 'Ovas, alevinos y alimento para trucha arcoíris en aguas frías. Transporte con oxígeno y certificado sanitario en cada despacho.',
  },
  {
    k: 'agricola-vallecaucana', nombre: 'Distribuidora Agrícola Vallecaucana', marca: 'Agrícola Vallecaucana', mun: 'palmira', glifo: 'tractor',
    cats: ['agricultura', 'maquinaria', 'agroindustria'], principal: 'agricultura',
    tam: 'grande', radio: 280, precio: 0.98, pagos: [T, C, A], usuario: 'Harold Cabal', alta: '2026-01-24', estado: 'aprobado', verificado: true,
    descripcion: 'Abonos, semillas y maquinaria para caña, frutales y hortalizas del Valle del Cauca. Bodega propia y flota de reparto.',
  },
  {
    k: 'avicola-almendros', nombre: 'Avícola Los Almendros', marca: 'Los Almendros', mun: 'tulua', glifo: 'egg',
    cats: ['avicultura', 'agroindustria', 'porcicultura'], principal: 'avicultura',
    tam: 'mediano', radio: 210, precio: 1.0, pagos: [T, C, A], usuario: 'Diana Marulanda', alta: '2026-02-14', estado: 'aprobado', verificado: true,
    descripcion: 'Huevo fresco, pollitas ponedoras y alimento para aves en el centro del Valle. Atendemos tiendas, restaurantes y granjas.',
  },
  {
    k: 'maquinaria-pacifico', nombre: 'Maquinaria Agrícola del Pacífico', marca: 'Maquinaria del Pacífico', mun: 'cali', glifo: 'gear',
    cats: ['maquinaria', 'agroindustria'], principal: 'maquinaria',
    tam: 'mediano', radio: 300, precio: 1.02, pagos: [T, A], usuario: 'Iván Quiñones', alta: '2026-02-24', estado: 'aprobado', verificado: true,
    descripcion: 'Guadañas, fumigadoras, motobombas, plantas eléctricas y repuestos. Garantía y taller de servicio en Cali.',
  },
  {
    k: 'agroinsumos-llanos', nombre: 'Agroinsumos Llanos Orientales', marca: 'Llanos Orientales', mun: 'villavicencio', glifo: 'cow',
    cats: ['ganaderia', 'agricultura', 'maquinaria', 'piscicultura'], principal: 'ganaderia',
    tam: 'grande', radio: 300, precio: 0.99, pagos: [T, C, A], usuario: 'Jairo Morales', alta: '2026-01-27', estado: 'aprobado', verificado: true, comision: 2.2,
    descripcion: 'Surtido para ganadería de carne y doble propósito, arroz, palma y piscicultura en el piedemonte y la altillanura.',
  },
  {
    k: 'piscicola-llanera', nombre: 'Piscícola Llanera', marca: 'Piscícola Llanera', mun: 'granada', glifo: 'fish',
    cats: ['piscicultura'], principal: 'piscicultura',
    tam: 'mediano', radio: 280, precio: 0.97, pagos: [T, A], usuario: 'Beatriz Cuéllar', alta: '2026-02-27', estado: 'aprobado', verificado: true,
    descripcion: 'Alevinos de cachama, yamú y tilapia producidos en el Meta. Alimento extruido y asistencia en siembra y cosecha.',
  },
  {
    k: 'piscicola-magdalena', nombre: 'Piscícola del Alto Magdalena', marca: 'Alto Magdalena', mun: 'neiva', glifo: 'fish',
    cats: ['piscicultura', 'avicultura'], principal: 'piscicultura',
    tam: 'mediano', radio: 260, precio: 1.0, pagos: [T, C, A], usuario: 'Wilson Perdomo', alta: '2026-02-16', estado: 'aprobado', verificado: true,
    descripcion: 'Tilapia roja y negra del Huila: alevinos revertidos, concentrados por etapa y equipos de oxigenación para estanques y jaulas.',
  },
  {
    k: 'agro-surcolombiana', nombre: 'Agropecuaria Surcolombiana', marca: 'Surcolombiana', mun: 'pitalito', glifo: 'sprout',
    cats: ['agricultura', 'ganaderia', 'maquinaria'], principal: 'agricultura',
    tam: 'mediano', radio: 190, precio: 1.02, pagos: [T, C, E], usuario: 'Gloria Salamanca', alta: '2026-03-06', estado: 'aprobado', verificado: true,
    descripcion: 'Insumos para café, granadilla y ganadería del sur del Huila. Fertilizantes de liberación lenta, herramientas y beneficiaderos.',
  },
  {
    k: 'distribuciones-ibague', nombre: 'Distribuciones Agropecuarias Ibagué', marca: 'Agropecuarias Ibagué', mun: 'ibague', glifo: 'box',
    cats: ['ganaderia', 'agricultura', 'avicultura', 'porcicultura', 'maquinaria'], principal: 'agricultura',
    tam: 'grande', radio: 250, precio: 0.99, pagos: [T, C, E, A], usuario: 'Oswaldo Gaitán', alta: '2026-01-26', estado: 'aprobado', verificado: true,
    descripcion: 'Distribuidor con bodega central en Ibagué y reparto a todo el Tolima y el Eje Cafetero: concentrados, abonos, drogas y maquinaria.',
  },
  {
    k: 'granja-espinal', nombre: 'Granja Integral El Espinal', marca: 'Granja El Espinal', mun: 'espinal', glifo: 'pig',
    cats: ['avicultura', 'porcicultura', 'piscicultura'], principal: 'porcicultura',
    tam: 'pequeno', radio: 130, precio: 1.04, pagos: [T, C, E], usuario: 'Arnulfo Barrero', alta: '2026-03-12', estado: 'aprobado', verificado: false,
    descripcion: 'Granja integral que vende huevo, lechones, alevinos y alimento a productores del Tolima y el Alto Magdalena.',
  },
  {
    k: 'ganadera-sinu', nombre: 'Ganadera del Sinú', marca: 'Ganadera del Sinú', mun: 'monteria', glifo: 'cow',
    cats: ['ganaderia', 'agricultura'], principal: 'ganaderia',
    tam: 'grande', radio: 330, precio: 0.98, pagos: [T, C, A], usuario: 'Eliécer Doria', alta: '2026-02-01', estado: 'aprobado', verificado: true, comision: 2.8,
    descripcion: 'Sal mineralizada, melaza, concentrados y drogas veterinarias para el hato ganadero de Córdoba, Sucre y el Urabá.',
  },
  {
    k: 'agricola-cerete', nombre: 'Agrícola y Pecuaria Cereté', marca: 'Agrícola Cereté', mun: 'cerete', glifo: 'wheat',
    cats: ['agricultura', 'ganaderia', 'piscicultura'], principal: 'agricultura',
    tam: 'pequeno', radio: 150, precio: 1.05, pagos: [T, C, E], usuario: 'Zoila Hernández', alta: '2026-03-20', estado: 'aprobado', verificado: false,
    descripcion: 'Semillas de maíz y algodón, fertilizantes y alimento para peces en el valle del Sinú.',
  },
  {
    k: 'agroinsumos-narino', nombre: 'Agroinsumos Nariño Andino', marca: 'Nariño Andino', mun: 'pasto', glifo: 'sprout',
    cats: ['ganaderia', 'agricultura', 'avicultura', 'porcicultura'], principal: 'ganaderia',
    tam: 'mediano', radio: 220, precio: 1.03, pagos: [T, C, A], usuario: 'Segundo Chamorro', alta: '2026-02-11', estado: 'aprobado', verificado: true,
    descripcion: 'Papa, lácteos y cuyes: abonos, semillas de pasto, concentrados y sanidad para productores del altiplano nariñense.',
  },
  {
    k: 'agropecuaria-frontera', nombre: 'Agropecuaria La Frontera', marca: 'La Frontera', mun: 'ipiales', glifo: 'cow',
    cats: ['ganaderia', 'agricultura'], principal: 'ganaderia',
    tam: 'pequeno', radio: 140, precio: 1.06, pagos: [T, E], usuario: 'Hernando Erazo', alta: '2026-03-25', estado: 'aprobado', verificado: false,
    descripcion: 'Insumos para ganadería de leche y cultivos de papa en Ipiales, Túquerres y Guachucal.',
  },
  {
    k: 'insumos-eje', nombre: 'Insumos Cafeteros del Eje', marca: 'Cafeteros del Eje', mun: 'pereira', glifo: 'leaf',
    cats: ['agricultura', 'maquinaria', 'avicultura', 'porcicultura'], principal: 'agricultura',
    tam: 'mediano', radio: 200, precio: 1.0, pagos: [T, C, E, A], usuario: 'Liliana Ocampo', alta: '2026-02-08', estado: 'aprobado', verificado: true,
    descripcion: 'Fertilizantes para café y plátano, fumigadoras, guadañas y alimento para aves y cerdos en Risaralda, Caldas y Quindío.',
  },
  {
    k: 'maquirepuestos-quindio', nombre: 'Maquirepuestos del Quindío', marca: 'Maquirepuestos', mun: 'armenia', glifo: 'gear',
    cats: ['maquinaria', 'agroindustria'], principal: 'maquinaria',
    tam: 'pequeno', radio: 170, precio: 1.04, pagos: [T, E, A], usuario: 'Nelson Giraldo', alta: '2026-04-02', estado: 'aprobado', verificado: true,
    descripcion: 'Repuestos y accesorios para guadañas, motosierras y fumigadoras, además de balanzas y selladoras para beneficio de café.',
  },
  {
    k: 'agropecuaria-caribe', nombre: 'Agropecuaria Caribe Norte', marca: 'Caribe Norte', mun: 'valledupar', glifo: 'cow',
    cats: ['ganaderia', 'avicultura', 'agricultura'], principal: 'ganaderia',
    tam: 'mediano', radio: 300, precio: 1.05, pagos: [T, C, A], usuario: 'Rafael Mendoza', alta: '2026-03-09', estado: 'aprobado', verificado: true,
    descripcion: 'Suministros para ganadería y avicultura en el Cesar, La Guajira y el sur del Magdalena. Entregas programadas por ruta.',
  },
  {
    k: 'agroavicola-giron', nombre: 'Agroavícola Girón', marca: 'Agroavícola Girón', mun: 'giron', glifo: 'egg',
    cats: ['avicultura', 'agroindustria', 'agricultura'], principal: 'avicultura',
    tam: 'mediano', radio: 190, precio: 1.0, pagos: [T, C, A], usuario: 'Sandra Rangel', alta: '2026-05-12', estado: 'aprobado', verificado: true,
    descripcion: 'Distribuidor avícola del área metropolitana de Bucaramanga: huevo clasificado, concentrado, vacunas y empaques.',
  },
  {
    k: 'agro-socorro', nombre: 'Agrocomercial Socorro', marca: 'Agrocomercial Socorro', mun: 'socorro', glifo: 'sprout',
    cats: ['agricultura', 'ganaderia', 'maquinaria'], principal: 'agricultura',
    tam: 'pequeno', radio: 130, precio: 1.04, pagos: [T, C, E], usuario: 'Teresa Mantilla', alta: '2026-06-18', estado: 'aprobado', verificado: false,
    descripcion: 'Abonos, semillas de fríjol y maíz, y herramientas para pequeños productores de la provincia Comunera.',
  },
  // ───────── pendientes de aprobación ─────────
  {
    k: 'veterinaria-la-estrella', nombre: 'Veterinaria La Estrella', marca: 'La Estrella', mun: 'sogamoso', glifo: 'cow',
    cats: ['ganaderia'], principal: 'ganaderia',
    tam: 'pequeno', radio: 90, precio: 1.0, pagos: [T, E], usuario: 'Cecilia Parra', alta: '2026-10-21', estado: 'pendiente', verificado: false,
    descripcion: 'Solicitud en revisión: drogas veterinarias y suplementos para ganado de Sogamoso y alrededores.',
  },
  {
    k: 'semillas-la-cosecha', nombre: 'Semillas y Abonos La Cosecha', marca: 'La Cosecha', mun: 'montenegro', glifo: 'sprout',
    cats: ['agricultura'], principal: 'agricultura',
    tam: 'pequeno', radio: 80, precio: 1.0, pagos: [T, C], usuario: 'Gonzalo Salazar', alta: '2026-10-29', estado: 'pendiente', verificado: false,
    descripcion: 'Solicitud en revisión: semillas, abonos orgánicos y bioinsumos para fincas cafeteras del Quindío.',
  },
  // ───────── suspendidos ─────────
  {
    k: 'agro-tres-hermanos', nombre: 'Agropecuaria Los Tres Hermanos', marca: 'Tres Hermanos', mun: 'girardot', glifo: 'leaf',
    cats: ['agricultura', 'ganaderia', 'avicultura'], principal: 'agricultura',
    tam: 'pequeno', radio: 140, precio: 0.93, pagos: [T, E], usuario: 'Hermes Cifuentes', alta: '2026-03-04', estado: 'suspendido', verificado: false, suspendidoDesde: '2026-08-17',
    motivoSuspension: 'Incumplimientos reiterados en las fechas de entrega: siete reclamaciones en sesenta días.',
    descripcion: 'Almacén agropecuario del Alto Magdalena. Cuenta suspendida por incumplimientos reiterados en las fechas de entrega.',
  },
  {
    k: 'distribuciones-don-eliseo', nombre: 'Distribuciones Don Eliseo', marca: 'Don Eliseo', mun: 'barranquilla', glifo: 'box',
    cats: ['porcicultura', 'avicultura', 'ganaderia'], principal: 'avicultura',
    tam: 'pequeno', radio: 220, precio: 0.95, pagos: [T, C], usuario: 'Eliseo Barrios', alta: '2026-03-16', estado: 'suspendido', verificado: false, suspendidoDesde: '2026-07-06',
    motivoSuspension: 'Reclamaciones por producto vencido en tres pedidos; pendiente de revisión sanitaria.',
    descripcion: 'Distribuidor del Atlántico. Cuenta suspendida mientras se revisan reclamaciones por producto vencido.',
  },
];

/** Indicativo telefónico fijo (marcación nacional 60X) por departamento, para los teléfonos 555 ficticios. */
// prettier-ignore
export const INDICATIVO: Readonly<Record<string, string>> = {
  antioquia: '604', cordoba: '604', 'bogota-dc': '601', cundinamarca: '601', boyaca: '608', meta: '608', huila: '608', tolima: '608',
  'valle-del-cauca': '602', narino: '602', cauca: '602', caldas: '606', risaralda: '606', quindio: '606', santander: '607',
  'norte-de-santander': '607', cesar: '605', atlantico: '605', magdalena: '605', bolivar: '605', sucre: '605', casanare: '608', caqueta: '608',
};
