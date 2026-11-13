import { randomUUID } from 'node:crypto';
import {
  DIAS_SEMANA,
  ESPECIALIDADES,
  MODALIDADES_ATENCION,
  UNIDADES_SERVICIO,
  type DiaSemana,
  type Especialidad,
  type EstadoFichaProfesional,
  type ModalidadAtencion,
  type UnidadServicio,
} from '../../../common/types/dominio.js';
import { esUuid } from '../../../common/utils/texto.js';
import { esUrlWeb } from '../../../common/utils/url.js';
import { ordenarDias, ordenarModalidades } from './vocabularios.js';

/*
 * Reglas de la ficha del profesional: puras (sin Nest ni base de datos), con prueba unitaria. Las usa el PUT de la ficha
 * propia (`normalizarFicha` + `validarFicha`), el PATCH del administrador (`faltantesDeFicha`) y `estadoDeFicha`, que refleja
 * a mano el CASE de `SQL_ESTADO_FICHA` (profesionales.sql.ts): si cambias uno, cambia el otro. Contrato (docs/contrato-profesionales.md): §4, §6 (E3) y §7.
 */

const NUL = '\u0000';

export const TITULO_MIN = 3;
export const TITULO_MAX = 60;
export const ENFOQUES_MAX = 6;
export const ENFOQUE_MIN = 2;
export const ENFOQUE_MAX = 40;
export const DESCRIPCION_MIN = 20;
export const DESCRIPCION_MAX = 400;
export const EXPERIENCIA_MAX = 60;
export const MUNICIPIOS_ATENCION_MAX = 20;
export const TARIFA_MAX = 5_000_000;
export const SERVICIOS_MAX = 20;
export const SERVICIO_NOMBRE_MIN = 2;
export const SERVICIO_NOMBRE_MAX = 60;
export const SERVICIO_DESCRIPCION_MAX = 160;
export const PRECIO_SERVICIO_MAX = 50_000_000;
export const FOTO_MAX = 500;
/** Mensaje de `detalles.foto` (también lo usa el tope de tamaño del DTO). */
export const MENSAJE_FOTO = 'Debe ser un enlace http o https de hasta 500 caracteres';

export const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;
const TELEFONO_VALIDO = /^\+?[\d\s()-]{7,20}$/;

export interface ServicioEntrada {
  /** Solo al editar un servicio que ya existe (o al reenviar uno dado de baja). Sin `id` el servidor genera uno. */
  id?: string;
  nombre: string;
  descripcion: string;
  precio: number;
  unidad: UnidadServicio;
}

export interface DisponibilidadEntrada {
  dias: DiaSemana[];
  horaInicio: string;
  horaFin: string;
  recibeConsultas: boolean;
  modalidades: ModalidadAtencion[];
}

/** Cuerpo del PUT de la ficha ya parseado (`CambiosPerfilDto` lo cumple estructuralmente). */
export interface FichaEntrada {
  /**
   * Enlace a la foto de perfil. Ausente (`undefined`) = no cambia la que ya tiene; `null` o vacío = la quita; texto = la
   * reemplaza (debe ser http/https de hasta 500 caracteres).
   */
  foto?: string | null;
  titulo: string;
  especialidad: Especialidad;
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: string;
  municipiosAtencionIds: string[];
  tarifaConsulta: number;
  telefono: string;
  servicios: ServicioEntrada[];
  disponibilidad: DisponibilidadEntrada;
}

/** Servicio ya con id definitivo (el del cliente o uno generado), listo para escribir. */
export type ServicioParaGuardar = ServicioEntrada & { id: string };

const clave = (texto: string): string => texto.toLocaleLowerCase('es-CO');

/** Quita los repetidos conservando el primero y el orden. */
const sinRepetidos = (valores: readonly string[], llave: (v: string) => string = (v) => v): string[] => {
  const vistos = new Set<string>();
  return valores.filter((v) => {
    const k = llave(v);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
};

/** Foto recortada y sin bytes NUL; vacía o `null` → `null` (sin foto). */
const fotoLimpia = (foto: string | null): string | null =>
  (typeof foto === 'string' ? foto.replaceAll(NUL, '').trim() : '') || null;

/**
 * Deja el cuerpo en su forma canónica antes de validarlo y guardarlo: textos recortados; enfoques sin vacíos ni repetidos
 * (sin distinguir mayúsculas); ids de municipios y de servicios en minúsculas y sin repetir municipios; días y modalidades
 * sin repetidos y en orden canónico; y, si atiende visitas y no eligió municipios, solo el municipio base. No muta la entrada.
 */
export function normalizarFicha(f: FichaEntrada): FichaEntrada {
  const modalidades = ordenarModalidades(f.disponibilidad.modalidades);
  const municipioId = f.municipioId.trim().toLowerCase();
  const atencion = sinRepetidos(f.municipiosAtencionIds.map((id) => id.trim().toLowerCase()).filter(Boolean));
  return {
    ...(f.foto === undefined ? {} : { foto: fotoLimpia(f.foto) }),
    titulo: f.titulo.trim(),
    especialidad: f.especialidad,
    enfoques: sinRepetidos(f.enfoques.map((e) => e.trim()).filter(Boolean), clave),
    descripcion: f.descripcion.trim(),
    experienciaAnios: f.experienciaAnios,
    municipioId,
    municipiosAtencionIds:
      atencion.length === 0 && modalidades.includes('visita') && municipioId ? [municipioId] : atencion,
    tarifaConsulta: f.tarifaConsulta,
    telefono: f.telefono.trim(),
    servicios: f.servicios.map((s) => {
      const id = s.id?.trim().toLowerCase();
      return {
        ...(id ? { id } : {}),
        nombre: s.nombre.trim(),
        descripcion: s.descripcion.trim(),
        precio: s.precio,
        unidad: s.unidad,
      };
    }),
    disponibilidad: {
      dias: ordenarDias(f.disponibilidad.dias),
      horaInicio: f.disponibilidad.horaInicio.trim(),
      horaFin: f.disponibilidad.horaFin.trim(),
      recibeConsultas: f.disponibilidad.recibeConsultas,
      modalidades,
    },
  };
}

const esEnteroEnRango = (n: unknown, min: number, max: number): boolean =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

const formatoPesos = (n: number): string => n.toLocaleString('es-CO');

/** Teléfono: solo dígitos, espacios, paréntesis y guiones (con `+` opcional al inicio) y entre 7 y 15 dígitos. */
export function telefonoValido(telefono: string): boolean {
  const digitos = telefono.replace(/\D/g, '').length;
  return TELEFONO_VALIDO.test(telefono) && digitos >= 7 && digitos <= 15;
}

/**
 * Reglas de negocio del PUT de la ficha (§6 E3 del contrato, docs/contrato-profesionales.md). Espera la ficha ya pasada por `normalizarFicha`. Devuelve
 * `clave → mensaje` con las claves de `detalles` del contrato (`servicios.1.precio`, `disponibilidad.horaFin`…); `{}` = válida.
 * No consulta la base: que los municipios existan y que los ids de servicio no sean ajenos lo comprueba el servicio.
 */
export function validarFicha(f: FichaEntrada): Record<string, string> {
  const e: Record<string, string> = {};
  const sinNul = (clave: string, texto: string): void => {
    if (texto.includes(NUL)) e[clave] = 'Contiene caracteres no válidos';
  };

  if (!f.titulo) e['titulo'] = 'Obligatorio';
  else if (f.titulo.length < TITULO_MIN) e['titulo'] = `Mínimo ${TITULO_MIN} caracteres`;
  else if (f.titulo.length > TITULO_MAX) e['titulo'] = `Máximo ${TITULO_MAX} caracteres`;

  if (!(ESPECIALIDADES as readonly string[]).includes(f.especialidad)) e['especialidad'] = 'Elige una especialidad';

  // La foto es opcional: solo se valida si llegó y no está vacía (la ficha completa NO la exige).
  if (f.foto && !esUrlWeb(f.foto, FOTO_MAX)) e['foto'] = MENSAJE_FOTO;

  if (f.enfoques.length > ENFOQUES_MAX) e['enfoques'] = `Máximo ${ENFOQUES_MAX} áreas`;
  f.enfoques.forEach((enfoque, i) => {
    if (enfoque.length < ENFOQUE_MIN || enfoque.length > ENFOQUE_MAX) {
      e[`enfoques.${i}`] = `Entre ${ENFOQUE_MIN} y ${ENFOQUE_MAX} caracteres`;
    }
  });

  if (f.descripcion.length < DESCRIPCION_MIN) e['descripcion'] = `Escribe al menos ${DESCRIPCION_MIN} caracteres`;
  else if (f.descripcion.length > DESCRIPCION_MAX) e['descripcion'] = `Máximo ${DESCRIPCION_MAX} caracteres`;

  if (!esEnteroEnRango(f.experienciaAnios, 0, EXPERIENCIA_MAX)) {
    e['experienciaAnios'] = `Debe ser un número entero entre 0 y ${EXPERIENCIA_MAX}`;
  }

  if (!esUuid(f.municipioId)) e['municipioId'] = 'Elige un municipio';
  if (f.municipiosAtencionIds.length > MUNICIPIOS_ATENCION_MAX) {
    e['municipiosAtencionIds'] = `Máximo ${MUNICIPIOS_ATENCION_MAX} municipios`;
  }
  f.municipiosAtencionIds.forEach((id, i) => {
    if (!esUuid(id)) e[`municipiosAtencionIds.${i}`] = 'Ese municipio no existe';
  });

  if (!esEnteroEnRango(f.tarifaConsulta, 0, TARIFA_MAX)) {
    e['tarifaConsulta'] = `Debe ser un valor en pesos entre 0 y ${formatoPesos(TARIFA_MAX)}`;
  }

  if (!telefonoValido(f.telefono)) e['telefono'] = 'Escribe un teléfono válido, por ejemplo +57 315 555 0401';

  if (f.servicios.length > SERVICIOS_MAX) e['servicios'] = `Máximo ${SERVICIOS_MAX} servicios`;
  const idsVistos = new Set<string>();
  f.servicios.forEach((s, i) => {
    if (s.id !== undefined) {
      if (!esUuid(s.id) || idsVistos.has(s.id)) e[`servicios.${i}.id`] = 'Identificador no válido';
      idsVistos.add(s.id);
    }
    if (s.nombre.length < SERVICIO_NOMBRE_MIN || s.nombre.length > SERVICIO_NOMBRE_MAX) {
      e[`servicios.${i}.nombre`] = `Entre ${SERVICIO_NOMBRE_MIN} y ${SERVICIO_NOMBRE_MAX} caracteres`;
    }
    if (s.descripcion.length > SERVICIO_DESCRIPCION_MAX) {
      e[`servicios.${i}.descripcion`] = `Máximo ${SERVICIO_DESCRIPCION_MAX} caracteres`;
    }
    if (!esEnteroEnRango(s.precio, 0, PRECIO_SERVICIO_MAX)) {
      e[`servicios.${i}.precio`] = `Debe ser un valor en pesos entre 0 y ${formatoPesos(PRECIO_SERVICIO_MAX)}`;
    }
    if (!(UNIDADES_SERVICIO as readonly string[]).includes(s.unidad)) e[`servicios.${i}.unidad`] = 'Valor no permitido';
  });

  // Un byte NUL (U+0000) en un texto libre lo rechaza PostgreSQL: se responde 400 por campo y no un 500.
  sinNul('titulo', f.titulo);
  sinNul('descripcion', f.descripcion);
  f.enfoques.forEach((enfoque, i) => sinNul(`enfoques.${i}`, enfoque));
  f.servicios.forEach((s, i) => {
    sinNul(`servicios.${i}.nombre`, s.nombre);
    sinNul(`servicios.${i}.descripcion`, s.descripcion);
  });

  const d = f.disponibilidad;
  if (d.dias.length === 0) e['disponibilidad.dias'] = 'Elige al menos un día';
  else if (d.dias.some((dia) => !(DIAS_SEMANA as readonly string[]).includes(dia))) {
    e['disponibilidad.dias'] = 'Valor no permitido';
  }
  const inicioOk = HORA_VALIDA.test(d.horaInicio);
  const finOk = HORA_VALIDA.test(d.horaFin);
  if (!inicioOk) e['disponibilidad.horaInicio'] = 'Usa el formato HH:MM';
  if (!finOk) e['disponibilidad.horaFin'] = 'Usa el formato HH:MM';
  else if (inicioOk && d.horaFin <= d.horaInicio)
    e['disponibilidad.horaFin'] = 'Debe ser posterior a la hora de inicio';
  if (d.modalidades.length === 0) e['disponibilidad.modalidades'] = 'Elige al menos una modalidad';
  else if (d.modalidades.some((m) => !(MODALIDADES_ATENCION as readonly string[]).includes(m))) {
    e['disponibilidad.modalidades'] = 'Valor no permitido';
  }

  return e;
}

/** Asigna a cada servicio su id definitivo: el que mandó el cliente o uno nuevo (`generarId`, por defecto UUID v4). */
export const conIdsDeServicio = (
  servicios: readonly ServicioEntrada[],
  generarId: () => string = randomUUID,
): ServicioParaGuardar[] => servicios.map((s) => ({ ...s, id: s.id ?? generarId() }));

/** Lo mínimo de una ficha leída de la base para decidir si está completa. */
export interface DatosDeCompletitud {
  titulo: string;
  especialidad: string | null;
  descripcion: string;
  telefono: string;
  dias: readonly string[];
  modalidades: readonly string[];
  horaInicio: string;
  horaFin: string;
}

/**
 * Qué le falta a la ficha para estar completa (invariante I2: la misma condición que impone el trigger
 * `profesionales_invariantes`). `{}` = completa. Claves de `detalles` del 409 FICHA_INCOMPLETA.
 */
export function faltantesDeFicha(f: DatosDeCompletitud): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.titulo.trim()) e['titulo'] = 'Falta el título';
  if (!f.especialidad) e['especialidad'] = 'Falta la especialidad';
  if (!f.descripcion.trim()) e['descripcion'] = 'Falta la descripción';
  if (!f.telefono.trim()) e['telefono'] = 'Falta el teléfono';
  if (f.dias.length === 0) e['disponibilidad.dias'] = 'Falta elegir los días';
  if (f.modalidades.length === 0) e['disponibilidad.modalidades'] = 'Falta elegir la modalidad';
  if (!(f.horaFin > f.horaInicio))
    e['disponibilidad.horaFin'] = 'La hora de cierre debe ser posterior a la de apertura';
  return e;
}

/** Estado derivado de la ficha. El mismo CASE está en `SQL_ESTADO_FICHA` (profesionales.sql.ts). */
export function estadoDeFicha(f: {
  activo: boolean;
  verificado: boolean;
  fichaCompleta: boolean;
}): EstadoFichaProfesional {
  if (!f.activo) return 'desactivada';
  if (f.verificado) return 'publicada';
  return f.fichaCompleta ? 'en_revision' : 'incompleta';
}
