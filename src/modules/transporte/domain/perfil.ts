import { esUrlWeb, limpiar, limpiarOpcional, normalizarWhatsapp, telefonoValido, whatsappValido } from '../../experiencias/domain/campos.js';
import { esUuid } from '../../../common/utils/texto.js';
import {
  CAMPOS_COMPLETITUD,
  esDe,
  TIPOS_VEHICULO,
  type CampoCompletitud,
  type EstadoPerfilTransporte,
  type TipoVehiculo,
} from './vocabularios.js';

/*
 * Reglas del perfil público del transportador (contrato de transporte, §4). Puras, con prueba unitaria. El servicio solo
 * agrega lo que necesita la base (que el municipio base exista y que cada zona sea un departamento o un municipio de ese
 * departamento).
 */

export const NOMBRE_MIN = 3;
export const NOMBRE_MAX = 80;
export const DETALLE_MAX = 120;
export const DESCRIPCION_MIN = 30;
export const DESCRIPCION_MAX = 1000;
export const CAPACIDAD_MIN = 50;
export const CAPACIDAD_MAX = 60_000;
export const ZONAS_MAX = 60;
export const FOTO_MAX = 500;
/** Placa colombiana (carro `ABC123`, moto `ABC12D`), con espacio o guion opcional. Es privada: no sale en el directorio. */
const PLACA = /^[A-Z]{3}[- ]?[0-9]{2}[0-9A-Z]$/;

export interface ZonaEntrada {
  departamentoId: string;
  /** `null` = todo el departamento. */
  municipioId: string | null;
}

/** Cuerpo de `PUT /transportador/perfil` ya parseado (`CambiosTransportadorDto` lo cumple estructuralmente). */
export interface PerfilEntrada {
  nombre: string;
  vehiculo: TipoVehiculo | null;
  vehiculoDetalle: string;
  capacidadKg: number | null;
  placa: string | null;
  municipioBaseId: string;
  zonas: ZonaEntrada[];
  telefono: string | null;
  whatsapp: string | null;
  foto: string | null;
  descripcion: string;
}

export interface PerfilCrudo {
  nombre?: unknown;
  vehiculo?: unknown;
  vehiculoDetalle?: unknown;
  capacidadKg?: unknown;
  placa?: unknown;
  municipioBaseId?: unknown;
  zonas?: unknown;
  telefono?: unknown;
  whatsapp?: unknown;
  foto?: unknown;
  descripcion?: unknown;
}

const zonaCruda = (z: unknown): ZonaEntrada => {
  const o = (z && typeof z === 'object' ? z : {}) as { departamentoId?: unknown; municipioId?: unknown };
  return {
    departamentoId: limpiar(o.departamentoId).toLowerCase(),
    municipioId: limpiarOpcional(o.municipioId)?.toLowerCase() ?? null,
  };
};

/** Recorta textos, vuelve `null` lo vacío, normaliza WhatsApp (`573…`) y la placa (mayúsculas). No valida. */
export function normalizarPerfil(p: PerfilCrudo): PerfilEntrada {
  const vehiculo = limpiar(p.vehiculo);
  const placa = limpiar(p.placa).toUpperCase();
  return {
    nombre: limpiar(p.nombre).replace(/\s+/g, ' '),
    vehiculo: (vehiculo || null) as TipoVehiculo | null,
    vehiculoDetalle: limpiar(p.vehiculoDetalle),
    capacidadKg: typeof p.capacidadKg === 'number' && Number.isFinite(p.capacidadKg) ? p.capacidadKg : null,
    placa: placa || null,
    municipioBaseId: limpiar(p.municipioBaseId).toLowerCase(),
    zonas: Array.isArray(p.zonas) ? p.zonas.map(zonaCruda) : [],
    telefono: limpiarOpcional(p.telefono),
    whatsapp: normalizarWhatsapp(typeof p.whatsapp === 'string' ? p.whatsapp : null),
    foto: limpiarOpcional(p.foto),
    descripcion: limpiar(p.descripcion),
  };
}

/**
 * Errores de FORMA por campo (vacío = se puede guardar). Un perfil incompleto SÍ se puede guardar: lo que falta para
 * mostrarse lo dice `faltantesDePerfil`.
 */
export function validarPerfil(p: PerfilEntrada): Record<string, string> {
  const e: Record<string, string> = {};
  if (p.nombre.length < NOMBRE_MIN || p.nombre.length > NOMBRE_MAX)
    e['nombre'] = `Escribe el nombre de tu empresa o el tuyo (de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres)`;
  if (p.vehiculo !== null && !esDe(TIPOS_VEHICULO, p.vehiculo)) e['vehiculo'] = 'Elige un tipo de vehículo de la lista';
  if (p.vehiculoDetalle.length > DETALLE_MAX) e['vehiculoDetalle'] = `Máximo ${DETALLE_MAX} caracteres`;
  if (
    p.capacidadKg !== null &&
    (!Number.isInteger(p.capacidadKg) || p.capacidadKg < CAPACIDAD_MIN || p.capacidadKg > CAPACIDAD_MAX)
  )
    e['capacidadKg'] = `Indica la capacidad en kilos, entre ${CAPACIDAD_MIN} y ${CAPACIDAD_MAX.toLocaleString('es-CO')}`;
  if (p.placa !== null && !PLACA.test(p.placa)) e['placa'] = 'Escribe la placa como ABC123 (o ABC12D si es moto)';
  if (!esUuid(p.municipioBaseId)) e['municipioBaseId'] = 'Elige el municipio desde donde sales';
  if (p.zonas.length > ZONAS_MAX) e['zonas'] = `Máximo ${ZONAS_MAX} zonas: usa «todo el departamento» si cubres muchos municipios`;
  p.zonas.forEach((z, i) => {
    if (!esUuid(z.departamentoId) || (z.municipioId !== null && !esUuid(z.municipioId)))
      e[`zonas.${i}`] = 'Zona no válida';
  });
  if (p.telefono !== null && !telefonoValido(p.telefono)) e['telefono'] = 'Escribe un teléfono válido, por ejemplo 300 123 4567';
  if (p.whatsapp !== null && !whatsappValido(p.whatsapp))
    e['whatsapp'] = 'Escribe un celular colombiano de 10 dígitos, por ejemplo 300 123 4567';
  if (p.foto !== null && !esUrlWeb(p.foto, FOTO_MAX))
    e['foto'] = 'Pega el enlace de la foto (empieza por https://, máximo 500 caracteres)';
  if (p.descripcion.length > DESCRIPCION_MAX) e['descripcion'] = `Máximo ${DESCRIPCION_MAX} caracteres`;
  return e;
}

/**
 * Quita zonas repetidas y, si el departamento completo está elegido, los municipios sueltos de ese departamento (los cubre).
 * Conserva el orden de primera aparición.
 */
export function depurarZonas(zonas: readonly ZonaEntrada[]): ZonaEntrada[] {
  const completos = new Set(zonas.filter((z) => z.municipioId === null).map((z) => z.departamentoId));
  const vistas = new Set<string>();
  const salida: ZonaEntrada[] = [];
  for (const z of zonas) {
    if (z.municipioId !== null && completos.has(z.departamentoId)) continue;
    const clave = `${z.departamentoId}|${z.municipioId ?? '*'}`;
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push(z);
  }
  return salida;
}

/** Lo mínimo que se mira para decidir si un perfil se puede mostrar. */
export interface DatosCompletitud {
  nombre: string;
  vehiculo: string | null;
  capacidadKg: number | null;
  numZonas: number;
  telefono: string | null;
  whatsapp: string | null;
  descripcion: string;
}

/** Lo que le falta para mostrarse en el directorio, en el orden del formulario (vacío = completo). Mismo criterio que el SQL. */
export function faltantesDePerfil(d: DatosCompletitud): CampoCompletitud[] {
  const falta: Record<CampoCompletitud, boolean> = {
    nombre: d.nombre.trim().length < NOMBRE_MIN,
    vehiculo: !d.vehiculo,
    capacidadKg: d.capacidadKg === null,
    zonas: d.numZonas < 1,
    contacto: !d.telefono && !d.whatsapp,
    descripcion: d.descripcion.trim().length < DESCRIPCION_MIN,
  };
  return CAMPOS_COMPLETITUD.filter((c) => falta[c]);
}

/** Textos de `PERFIL_INCOMPLETO` (al verificar un perfil incompleto). */
export const MENSAJES_FALTANTES: Record<CampoCompletitud, string> = {
  nombre: 'Falta el nombre',
  vehiculo: 'Falta el tipo de vehículo',
  capacidadKg: 'Falta la capacidad de carga',
  zonas: 'Falta al menos una zona de servicio',
  contacto: 'Falta un teléfono o WhatsApp',
  descripcion: `Falta la descripción del servicio (al menos ${DESCRIPCION_MIN} caracteres)`,
};

export const detallesDeFaltantes = (faltantes: readonly CampoCompletitud[]): Record<string, string> =>
  Object.fromEntries(faltantes.map((c) => [c, MENSAJES_FALTANTES[c]]));

/** Estado derivado del perfil (§4.3 del contrato), en este orden: desactivado → incompleto → sin_membresia → visible. */
export function estadoDePerfil(d: {
  activo: boolean;
  cuentaVigente: boolean;
  completo: boolean;
  expuesto: boolean;
}): EstadoPerfilTransporte {
  if (!d.activo || !d.cuentaVigente) return 'desactivado';
  if (!d.completo) return 'incompleto';
  if (!d.expuesto) return 'sin_membresia';
  return 'visible';
}
