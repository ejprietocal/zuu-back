import type { CanalContacto, Especialidad, EstadoFichaProfesional } from '../../../common/types/dominio.js';
import type { ProfesionalAdminDto } from '../../admin/dto/admin-respuestas.dto.js';
import type {
  ContactosPorCanalDto,
  DisponibilidadProfesionalDto,
  PerfilProfesionalDto,
  ProfesionalDto,
  ServicioProfesionalDto,
} from '../dto/profesionales-respuestas.dto.js';
import { ordenarDias, ordenarModalidades } from './vocabularios.js';

/**
 * Fila de una lectura de ficha (`COLUMNAS_FICHA` + `p.telefono` y `u.email` según la consulta), con las claves ya en
 * camelCase por `Consulta.camelizar`. `horaInicio`/`horaFin` salen de `to_char(…, 'HH24:MI')`: la columna `time` de pg
 * llegaría como «08:00:00» porque `pool.ts` no registra parser para `time`.
 */
export interface FilaFicha {
  id: string;
  usuarioId: string;
  nombre: string;
  /** Enlace a la foto de perfil; `null` si no tiene. */
  foto: string | null;
  titulo: string;
  especialidad: Especialidad | null;
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  calificacion: number;
  numCalificaciones: number;
  tarifaConsulta: number;
  telefono: string | null;
  email: string | null;
  verificado: boolean;
  activo: boolean;
  fichaCompleta: boolean;
  verificadoEn: string | null;
  usuarioActivo: boolean;
  diasAtencion: string[];
  horaInicio: string;
  horaFin: string;
  recibeConsultas: boolean;
  modalidades: string[];
  creadoEn: string;
  actualizadoEn: string;
  estadoFicha: EstadoFichaProfesional;
  visibleEnDirectorio: boolean;
}

/** Servicios y municipios de atención de una ficha, ya en el orden en que se entregan. */
export interface HijosFicha {
  servicios: ServicioProfesionalDto[];
  municipiosAtencion: string[];
  municipiosAtencionIds: string[];
}

export const SIN_HIJOS: HijosFicha = { servicios: [], municipiosAtencion: [], municipiosAtencionIds: [] };

export const contactosVacios = (): ContactosPorCanalDto => ({ telefono: 0, correo: 0, whatsapp: 0 });

/** Días y modalidades salen siempre en orden canónico y sin repetidos, aunque alguien los haya escrito de otra forma. */
export function armarDisponibilidad(
  f: Pick<FilaFicha, 'diasAtencion' | 'horaInicio' | 'horaFin' | 'recibeConsultas' | 'modalidades'>,
): DisponibilidadProfesionalDto {
  return {
    dias: ordenarDias(f.diasAtencion),
    horaInicio: f.horaInicio,
    horaFin: f.horaFin,
    recibeConsultas: f.recibeConsultas,
    modalidades: ordenarModalidades(f.modalidades),
  };
}

/** Campos que comparten el directorio, la ficha propia y la vista del administrador. */
export function armarBase(f: FilaFicha, h: HijosFicha) {
  return {
    id: f.id,
    nombre: f.nombre,
    foto: f.foto,
    titulo: f.titulo,
    enfoques: f.enfoques,
    descripcion: f.descripcion,
    experienciaAnios: f.experienciaAnios,
    municipioId: f.municipioId,
    municipioNombre: f.municipioNombre,
    departamentoNombre: f.departamentoNombre,
    municipiosAtencion: h.municipiosAtencion,
    municipiosAtencionIds: h.municipiosAtencionIds,
    calificacion: f.calificacion,
    numCalificaciones: f.numCalificaciones,
    tarifaConsulta: f.tarifaConsulta,
    verificado: f.verificado,
    servicios: h.servicios,
    disponibilidad: armarDisponibilidad(f),
  };
}

/** `FilaFicha` de una ficha publicada: `especialidad` nunca es null (la consulta lo exige). */
export type FilaPublicada = FilaFicha & { especialidad: Especialidad; destacado: boolean };

/** Elemento de `GET /profesionales`. `telefono` y `email` ya vienen `null` de SQL cuando no hay sesión. */
export function armarProfesional(f: FilaPublicada, h: HijosFicha): ProfesionalDto {
  return {
    ...armarBase(f, h),
    especialidad: f.especialidad,
    telefono: f.telefono,
    email: f.email,
    destacado: f.destacado,
  };
}

/** `GET`/`PUT /profesionales/mi-perfil`. */
export function armarPerfil(
  f: FilaFicha,
  h: HijosFicha,
  porCanal: Record<CanalContacto, number>,
): PerfilProfesionalDto {
  return {
    ...armarBase(f, h),
    usuarioId: f.usuarioId,
    especialidad: f.especialidad,
    telefono: f.telefono ?? '',
    email: f.email ?? '',
    estadoFicha: f.estadoFicha,
    contactosMes: porCanal.telefono + porCanal.correo + porCanal.whatsapp,
    contactosPorCanal: porCanal,
    actualizadoEn: f.actualizadoEn,
  };
}

/** Vista del administrador (`GET /admin/profesionales`, `PATCH /admin/profesionales/:id`): la ficha completa y su moderación. */
export function armarAdmin(f: FilaFicha & { contactosMes: number }, h: HijosFicha): ProfesionalAdminDto {
  return {
    ...armarBase(f, h),
    usuarioId: f.usuarioId,
    especialidad: f.especialidad,
    telefono: f.telefono ?? '',
    email: f.email ?? '',
    estadoFicha: f.estadoFicha,
    fichaCompleta: f.fichaCompleta,
    activo: f.activo,
    usuarioActivo: f.usuarioActivo,
    visibleEnDirectorio: f.visibleEnDirectorio,
    verificadoEn: f.verificadoEn,
    contactosMes: f.contactosMes,
    creadoEn: f.creadoEn,
    actualizadoEn: f.actualizadoEn,
  };
}
