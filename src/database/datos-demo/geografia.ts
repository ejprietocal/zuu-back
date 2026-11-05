/**
 * Geografía ampliada (datos reales): departamentos y municipios con código DANE (DIVIPOLA) y las coordenadas
 * de la cabecera municipal publicadas por el DANE (redondeadas a 4 decimales). Los 3 departamentos y 8 municipios
 * del juego base no se repiten aquí: vienen de `seeds/data`.
 *
 * Las claves (`k`) siguen la convención del generador del front (`uuid('dep:<k>')`, `uuid('mun:<k>')`).
 */
export interface DepartamentoNuevo {
  k: string;
  nombre: string;
  codigoDane: string;
}

// prettier-ignore
export const DEPARTAMENTOS_NUEVOS: readonly DepartamentoNuevo[] = [
  { k: 'bogota-dc', nombre: 'Bogotá D.C.', codigoDane: '11' },
  { k: 'boyaca', nombre: 'Boyacá', codigoDane: '15' },
  { k: 'valle-del-cauca', nombre: 'Valle del Cauca', codigoDane: '76' },
  { k: 'meta', nombre: 'Meta', codigoDane: '50' },
  { k: 'huila', nombre: 'Huila', codigoDane: '41' },
  { k: 'tolima', nombre: 'Tolima', codigoDane: '73' },
  { k: 'cordoba', nombre: 'Córdoba', codigoDane: '23' },
  { k: 'narino', nombre: 'Nariño', codigoDane: '52' },
  { k: 'caldas', nombre: 'Caldas', codigoDane: '17' },
  { k: 'risaralda', nombre: 'Risaralda', codigoDane: '66' },
  { k: 'quindio', nombre: 'Quindío', codigoDane: '63' },
  { k: 'cesar', nombre: 'Cesar', codigoDane: '20' },
  { k: 'norte-de-santander', nombre: 'Norte de Santander', codigoDane: '54' },
  { k: 'atlantico', nombre: 'Atlántico', codigoDane: '08' },
  { k: 'casanare', nombre: 'Casanare', codigoDane: '85' },
  { k: 'cauca', nombre: 'Cauca', codigoDane: '19' },
  { k: 'caqueta', nombre: 'Caquetá', codigoDane: '18' },
  { k: 'sucre', nombre: 'Sucre', codigoDane: '70' },
  { k: 'bolivar', nombre: 'Bolívar', codigoDane: '13' },
  { k: 'magdalena', nombre: 'Magdalena', codigoDane: '47' },
];

/** [clave, nombre, código DANE, latitud, longitud] */
type FilaMunicipio = readonly [string, string, string, number, number];

// prettier-ignore
export const MUNICIPIOS_NUEVOS: Readonly<Record<string, readonly FilaMunicipio[]>> = {
  antioquia: [
    ['bello', 'Bello', '05088', 6.3336, -75.5552],
    ['envigado', 'Envigado', '05266', 6.1667, -75.5822],
    ['itagui', 'Itagüí', '05360', 6.1751, -75.6121],
    ['marinilla', 'Marinilla', '05440', 6.174, -75.3393],
    ['el-santuario', 'El Santuario', '05697', 6.1369, -75.2655],
    ['yarumal', 'Yarumal', '05887', 6.9638, -75.4188],
    ['caucasia', 'Caucasia', '05154', 7.9773, -75.198],
    ['apartado', 'Apartadó', '05045', 7.883, -76.6253],
    ['sonson', 'Sonsón', '05756', 5.7149, -75.3096],
    ['andes', 'Andes', '05034', 5.6572, -75.8788],
    ['la-ceja', 'La Ceja', '05376', 6.0281, -75.4294],
    ['san-pedro-de-los-milagros', 'San Pedro de los Milagros', '05664', 6.4601, -75.5567],
    ['donmatias', 'Donmatías', '05237', 6.4856, -75.3926],
    ['puerto-berrio', 'Puerto Berrío', '05579', 6.487, -74.41],
    ['el-carmen-de-viboral', 'El Carmen de Viboral', '05148', 6.0829, -75.3339],
  ],
  'bogota-dc': [['bogota', 'Bogotá D.C.', '11001', 4.6493, -74.107]],
  cundinamarca: [
    ['soacha', 'Soacha', '25754', 4.5793, -74.2155],
    ['girardot', 'Girardot', '25307', 4.3131, -74.7982],
    ['chia', 'Chía', '25175', 4.8665, -74.05],
    ['cajica', 'Cajicá', '25126', 4.92, -74.023],
    ['villeta', 'Villeta', '25875', 5.0128, -74.4697],
    ['ubate', 'Ubaté', '25843', 5.3075, -73.8144],
    ['guaduas', 'Guaduas', '25320', 5.0721, -74.6034],
    ['madrid', 'Madrid', '25430', 4.7328, -74.2659],
    ['mosquera', 'Mosquera', '25473', 4.7065, -74.2212],
    ['la-mesa', 'La Mesa', '25386', 4.631, -74.4616],
    ['pacho', 'Pacho', '25513', 5.1369, -74.1561],
    ['choconta', 'Chocontá', '25183', 5.1452, -73.6835],
    ['funza', 'Funza', '25286', 4.7104, -74.2015],
    ['silvania', 'Silvania', '25743', 4.382, -74.4055],
  ],
  boyaca: [
    ['tunja', 'Tunja', '15001', 5.5399, -73.3555],
    ['duitama', 'Duitama', '15238', 5.823, -73.0306],
    ['sogamoso', 'Sogamoso', '15759', 5.724, -72.9244],
    ['chiquinquira', 'Chiquinquirá', '15176', 5.6138, -73.8187],
    ['paipa', 'Paipa', '15516', 5.7799, -73.1178],
    ['villa-de-leyva', 'Villa de Leyva', '15407', 5.6325, -73.5249],
    ['moniquira', 'Moniquirá', '15469', 5.8763, -73.5734],
    ['samaca', 'Samacá', '15646', 5.4922, -73.4856],
    ['ventaquemada', 'Ventaquemada', '15861', 5.3687, -73.5224],
    ['ramiriqui', 'Ramiriquí', '15599', 5.4003, -73.3348],
    ['garagoa', 'Garagoa', '15299', 5.0832, -73.3644],
    ['santa-rosa-de-viterbo', 'Santa Rosa de Viterbo', '15693', 5.8745, -72.9825],
    ['soata', 'Soatá', '15753', 6.3319, -72.6841],
  ],
  'valle-del-cauca': [
    ['cali', 'Cali', '76001', 3.4137, -76.5213],
    ['palmira', 'Palmira', '76520', 3.5315, -76.2988],
    ['tulua', 'Tuluá', '76834', 4.0854, -76.1977],
    ['buga', 'Buga', '76111', 3.9007, -76.299],
    ['cartago', 'Cartago', '76147', 4.7422, -75.9244],
    ['jamundi', 'Jamundí', '76364', 3.2588, -76.5385],
    ['roldanillo', 'Roldanillo', '76622', 4.4136, -76.1523],
    ['el-cerrito', 'El Cerrito', '76248', 3.6842, -76.312],
    ['zarzal', 'Zarzal', '76895', 4.3927, -76.0708],
    ['buenaventura', 'Buenaventura', '76109', 3.8757, -77.0107],
    ['yumbo', 'Yumbo', '76892', 3.5401, -76.4999],
    ['sevilla', 'Sevilla', '76736', 4.2707, -75.9316],
    ['florida', 'Florida', '76275', 3.3241, -76.2342],
    ['candelaria', 'Candelaria', '76130', 3.4084, -76.3465],
  ],
  meta: [
    ['villavicencio', 'Villavicencio', '50001', 4.1264, -73.6226],
    ['acacias', 'Acacías', '50006', 3.9904, -73.766],
    ['granada', 'Granada', '50313', 3.5471, -73.7058],
    ['puerto-lopez', 'Puerto López', '50573', 4.0935, -72.9573],
    ['san-martin', 'San Martín', '50689', 3.7019, -73.6958],
    ['cumaral', 'Cumaral', '50226', 4.27, -73.4871],
    ['restrepo', 'Restrepo', '50606', 4.2596, -73.5654],
    ['guamal', 'Guamal', '50318', 3.8797, -73.7688],
    ['puerto-gaitan', 'Puerto Gaitán', '50568', 4.3149, -72.0876],
  ],
  huila: [
    ['neiva', 'Neiva', '41001', 2.9354, -75.2773],
    ['pitalito', 'Pitalito', '41551', 1.8526, -76.0494],
    ['garzon', 'Garzón', '41298', 2.1965, -75.6271],
    ['la-plata', 'La Plata', '41396', 2.3893, -75.8913],
    ['campoalegre', 'Campoalegre', '41132', 2.6868, -75.3257],
    ['gigante', 'Gigante', '41306', 2.384, -75.5477],
    ['rivera', 'Rivera', '41615', 2.7776, -75.2588],
    ['palermo', 'Palermo', '41524', 2.8896, -75.4353],
    ['aipe', 'Aipe', '41016', 3.224, -75.239],
  ],
  tolima: [
    ['ibague', 'Ibagué', '73001', 4.4322, -75.1943],
    ['espinal', 'Espinal', '73268', 4.1513, -74.8854],
    ['honda', 'Honda', '73349', 5.2118, -74.757],
    ['melgar', 'Melgar', '73449', 4.2037, -74.6413],
    ['chaparral', 'Chaparral', '73168', 3.7229, -75.4808],
    ['libano', 'Líbano', '73411', 4.9204, -75.062],
    ['mariquita', 'Mariquita', '73443', 5.1997, -74.8893],
    ['guamo', 'Guamo', '73319', 4.031, -74.9681],
    ['lerida', 'Lérida', '73408', 4.862, -74.9107],
    ['flandes', 'Flandes', '73275', 4.2764, -74.8188],
    ['fresno', 'Fresno', '73283', 5.1536, -75.0357],
    ['purificacion', 'Purificación', '73585', 3.8572, -74.9356],
  ],
  cordoba: [
    ['monteria', 'Montería', '23001', 8.7598, -75.8731],
    ['cerete', 'Cereté', '23162', 8.8885, -75.7961],
    ['lorica', 'Lorica', '23417', 9.2408, -75.8161],
    ['sahagun', 'Sahagún', '23660', 8.943, -75.4458],
    ['montelibano', 'Montelíbano', '23466', 7.9738, -75.4168],
    ['planeta-rica', 'Planeta Rica', '23555', 8.4082, -75.5832],
    ['tierralta', 'Tierralta', '23807', 8.1706, -76.0598],
    ['cienaga-de-oro', 'Ciénaga de Oro', '23189', 8.8758, -75.6208],
  ],
  narino: [
    ['pasto', 'Pasto', '52001', 1.2124, -77.2788],
    ['ipiales', 'Ipiales', '52356', 0.8277, -77.6464],
    ['tuquerres', 'Túquerres', '52838', 1.085, -77.6167],
    ['tumaco', 'Tumaco', '52835', 1.8074, -78.7641],
    ['la-union', 'La Unión', '52399', 1.6002, -77.1313],
    ['samaniego', 'Samaniego', '52678', 1.3354, -77.5943],
    ['sandona', 'Sandoná', '52683', 1.2834, -77.4731],
    ['guachucal', 'Guachucal', '52317', 0.9597, -77.7316],
    ['tangua', 'Tangua', '52788', 1.0948, -77.3937],
    ['cumbal', 'Cumbal', '52227', 0.9064, -77.7925],
  ],
  caldas: [
    ['manizales', 'Manizales', '17001', 5.0577, -75.491],
    ['la-dorada', 'La Dorada', '17380', 5.4608, -74.6688],
    ['chinchina', 'Chinchiná', '17174', 4.9852, -75.6075],
    ['villamaria', 'Villamaría', '17873', 5.0389, -75.5025],
    ['anserma', 'Anserma', '17042', 5.2365, -75.7843],
    ['aguadas', 'Aguadas', '17013', 5.6102, -75.4549],
    ['salamina', 'Salamina', '17653', 5.403, -75.4872],
  ],
  risaralda: [
    ['pereira', 'Pereira', '66001', 4.805, -75.7197],
    ['dosquebradas', 'Dosquebradas', '66170', 4.8331, -75.6754],
    ['santa-rosa-de-cabal', 'Santa Rosa de Cabal', '66682', 4.8763, -75.6233],
    ['la-virginia', 'La Virginia', '66400', 4.8966, -75.8804],
  ],
  quindio: [
    ['armenia', 'Armenia', '63001', 4.536, -75.6808],
    ['calarca', 'Calarcá', '63130', 4.521, -75.6461],
    ['montenegro', 'Montenegro', '63470', 4.5651, -75.7498],
    ['quimbaya', 'Quimbaya', '63594', 4.6244, -75.7651],
    ['la-tebaida', 'La Tebaida', '63401', 4.4538, -75.7869],
  ],
  cesar: [
    ['valledupar', 'Valledupar', '20001', 10.4605, -73.2594],
    ['aguachica', 'Aguachica', '20011', 8.3068, -73.614],
  ],
  'norte-de-santander': [
    ['cucuta', 'Cúcuta', '54001', 7.9057, -72.5082],
    ['ocana', 'Ocaña', '54498', 8.2486, -73.3561],
    ['pamplona', 'Pamplona', '54518', 7.3728, -72.6477],
  ],
  atlantico: [['barranquilla', 'Barranquilla', '08001', 10.978, -74.8155]],
  casanare: [
    ['yopal', 'Yopal', '85001', 5.3271, -72.3961],
    ['aguazul', 'Aguazul', '85010', 5.1726, -72.5468],
  ],
  cauca: [
    ['popayan', 'Popayán', '19001', 2.4596, -76.5994],
    ['santander-de-quilichao', 'Santander de Quilichao', '19698', 3.015, -76.4851],
  ],
  caqueta: [['florencia', 'Florencia', '18001', 1.6182, -75.6098]],
  sucre: [['sincelejo', 'Sincelejo', '70001', 9.3023, -75.3954]],
  bolivar: [['cartagena', 'Cartagena', '13001', 10.3851, -75.4963]],
  magdalena: [['santa-marta', 'Santa Marta', '47001', 11.2047, -74.1998]],
  santander: [
    ['floridablanca', 'Floridablanca', '68276', 7.0723, -73.0991],
    ['giron', 'Girón', '68307', 7.0704, -73.1668],
    ['barrancabermeja', 'Barrancabermeja', '68081', 7.0649, -73.8492],
    ['socorro', 'Socorro', '68755', 6.4639, -73.2612],
    ['malaga', 'Málaga', '68432', 6.7031, -72.7321],
    ['cimitarra', 'Cimitarra', '68190', 6.3209, -73.953],
    ['san-vicente-de-chucuri', 'San Vicente de Chucurí', '68689', 6.8804, -73.411],
    ['lebrija', 'Lebrija', '68406', 7.1134, -73.2195],
    ['piedecuesta', 'Piedecuesta', '68547', 6.9972, -73.0548],
    ['velez', 'Vélez', '68861', 6.0093, -73.6724],
  ],
};

/** Claves de los departamentos y municipios del juego base (para reconstruir sus UUID con `uuid('mun:<k>')`). */
export const CLAVES_DEPARTAMENTO_BASE = ['antioquia', 'cundinamarca', 'santander'] as const;
export const CLAVES_MUNICIPIO_BASE = [
  'medellin',
  'rionegro',
  'santa-rosa',
  'fusagasuga',
  'zipaquira',
  'facatativa',
  'bucaramanga',
  'san-gil',
] as const;

/** Distancia en línea recta (km), con un decimal: la misma fórmula de `distancia_km()` de la base. */
export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (x: number): number => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}
