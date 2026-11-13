import type { DiaSemana } from '../../../common/types/dominio.js';
import type {
  AliadoVinculadoDto,
  CompletitudDto,
  EstablecimientoAdminDto,
  EstablecimientoDto,
  EstablecimientoGestionDto,
  EstablecimientoResumenDto,
  ExperienciaDto,
  PropietarioDto,
  SolicitudDto,
} from '../dto/experiencias-respuestas.dto.js';
import { promocionVencida } from './fechas.js';
import {
  ordenarCategorias,
  type EstadoEstablecimiento,
  type EstadoSolicitud,
  type TipoEstablecimiento,
  type UnidadPrecioExperiencia,
  type CategoriaExperiencia,
} from './vocabularios.js';

/*
 * De filas de SQL (camelizadas por el pool) a los DTO del contrato. Funciones puras con prueba unitaria. Las claves nulas
 * viajan siempre con `null` (no se usa `sinNulos`).
 */

export interface FilaResumen {
  id: string;
  slug: string;
  nombre: string;
  tipo: TipoEstablecimiento;
  resumen: string;
  imagen: string | null;
  municipioId: string;
  municipio: string;
  departamentoId: string;
  departamento: string;
  categorias: string[];
  precioDesde: number | null;
  unidadPrecioDesde: UnidadPrecioExperiencia | null;
  numExperiencias: number;
  conPromocion: boolean;
  /** Derivado de la membresía vigente del dueño (`membresia_destacada`). */
  destacado: boolean;
  verificado: boolean;
}

export interface FilaDetalle extends FilaResumen {
  descripcion: string;
  direccion: string;
  lat: number | null;
  lng: number | null;
  telefono: string | null;
  whatsapp: string | null;
  sitioWeb: string | null;
  instagram: string | null;
  horarioAtencion: string;
  servicios: string[];
  galeria: string[];
  condiciones: string;
  bioseguridad: string;
  verificadoEn: string | null;
  creadoEn: string;
  aliadoId: string | null;
  aliadoSlug: string | null;
  aliadoNombre: string | null;
  aliadoLogo: string | null;
}

export interface FilaGestion extends FilaDetalle {
  estado: EstadoEstablecimiento;
  motivoSuspension: string | null;
  emailContacto: string | null;
  usuarioId: string | null;
  propietarioId: string | null;
  propietarioNombre: string | null;
  propietarioEmail: string | null;
}

export interface FilaAdmin extends FilaResumen {
  estado: EstadoEstablecimiento;
  motivoSuspension: string | null;
  propietarioId: string | null;
  propietarioNombre: string | null;
  propietarioEmail: string | null;
  /** Nombre del plan de la membresía vigente del dueño; `null` si no tiene (o no tiene dueño). */
  planVigente: string | null;
  solicitudesNuevas: number;
  creadoEn: string;
}

export interface FilaExperiencia {
  id: string;
  establecimientoId: string;
  titulo: string;
  categoria: CategoriaExperiencia;
  resumen: string;
  descripcion: string;
  precio: number | null;
  unidadPrecio: UnidadPrecioExperiencia;
  duracionMinutos: number | null;
  capacidadMaxima: number;
  edadMinima: number | null;
  dias: DiaSemana[];
  horaInicio: string | null;
  horaFin: string | null;
  incluye: string[];
  noIncluye: string[];
  recomendaciones: string;
  imagen: string | null;
  galeria: string[];
  videoUrl: string | null;
  promocion: string | null;
  promocionHasta: string | null;
  activa: boolean;
  orden: number;
  creadaEn: string;
  actualizadaEn: string;
}

export interface FilaSolicitud {
  id: string;
  establecimientoId: string;
  establecimiento: string;
  experienciaId: string | null;
  experiencia: string | null;
  nombre: string;
  telefono: string;
  email: string | null;
  fechaTentativa: string | null;
  numPersonas: number;
  mensaje: string;
  estado: EstadoSolicitud;
  notaInterna: string;
  creadaEn: string;
  atendidaEn: string | null;
}

/** El resumen como objeto plano (no como instancia de clase), para poder extenderlo con `...`. */
export type ResumenPlano = { [K in keyof EstablecimientoResumenDto]: EstablecimientoResumenDto[K] };

export function armarResumen(f: FilaResumen): ResumenPlano {
  return {
    id: f.id,
    slug: f.slug,
    nombre: f.nombre,
    tipo: f.tipo,
    resumen: f.resumen,
    imagen: f.imagen,
    municipioId: f.municipioId,
    municipio: f.municipio,
    departamentoId: f.departamentoId,
    departamento: f.departamento,
    categorias: ordenarCategorias(f.categorias),
    precioDesde: f.precioDesde,
    unidadPrecioDesde: f.precioDesde === null ? null : f.unidadPrecioDesde,
    numExperiencias: f.numExperiencias,
    conPromocion: f.conPromocion,
    destacado: f.destacado,
    verificado: f.verificado,
  };
}

const armarAliado = (f: FilaDetalle): AliadoVinculadoDto | null =>
  f.aliadoId && f.aliadoSlug && f.aliadoNombre !== null && f.aliadoLogo !== null
    ? { id: f.aliadoId, slug: f.aliadoSlug, nombre: f.aliadoNombre, logo: f.aliadoLogo }
    : null;

/**
 * Una experiencia. En respuestas públicas (`hoy` definido) una promoción vencida (su último día ya pasó) sale como
 * `promocion: null, promocionHasta: null`; en las de gestión (`hoy` omitido) llega tal cual.
 */
export function armarExperiencia(f: FilaExperiencia, hoy?: string): ExperienciaDto {
  const vencida = hoy !== undefined && promocionVencida(f.promocionHasta, hoy);
  return {
    id: f.id,
    establecimientoId: f.establecimientoId,
    titulo: f.titulo,
    categoria: f.categoria,
    resumen: f.resumen,
    descripcion: f.descripcion,
    precio: f.precio,
    unidadPrecio: f.unidadPrecio,
    duracionMinutos: f.duracionMinutos,
    capacidadMaxima: f.capacidadMaxima,
    edadMinima: f.edadMinima,
    dias: f.dias,
    horaInicio: f.horaInicio,
    horaFin: f.horaFin,
    incluye: f.incluye,
    noIncluye: f.noIncluye,
    recomendaciones: f.recomendaciones,
    imagen: f.imagen,
    galeria: f.galeria,
    videoUrl: f.videoUrl,
    promocion: vencida ? null : f.promocion,
    promocionHasta: vencida ? null : f.promocionHasta,
    activa: f.activa,
    orden: f.orden,
    creadaEn: f.creadaEn,
    actualizadaEn: f.actualizadaEn,
  };
}

const camposDetalle = (f: FilaDetalle) => ({
  descripcion: f.descripcion,
  direccion: f.direccion,
  lat: f.lat,
  lng: f.lng,
  telefono: f.telefono,
  whatsapp: f.whatsapp,
  sitioWeb: f.sitioWeb,
  instagram: f.instagram,
  horarioAtencion: f.horarioAtencion,
  servicios: f.servicios,
  galeria: f.galeria,
  condiciones: f.condiciones,
  bioseguridad: f.bioseguridad,
  aliado: armarAliado(f),
  verificadoEn: f.verificadoEn,
  creadoEn: f.creadoEn,
});

/** Perfil público: las experiencias ya vienen filtradas (solo activas) y con la promoción vencida limpiada. */
export function armarPublico(f: FilaDetalle, experiencias: ExperienciaDto[]): EstablecimientoDto {
  return { ...armarResumen(f), ...camposDetalle(f), experiencias };
}

export const armarPropietario = (
  id: string | null,
  nombre: string | null,
  email: string | null,
): PropietarioDto | null => (id && nombre !== null && email !== null ? { id, nombre, email } : null);

export function armarGestion(
  f: FilaGestion,
  experiencias: ExperienciaDto[],
  completitud: CompletitudDto,
): EstablecimientoGestionDto {
  return {
    ...armarResumen(f),
    ...camposDetalle(f),
    estado: f.estado,
    motivoSuspension: f.motivoSuspension,
    emailContacto: f.emailContacto,
    propietario: armarPropietario(f.propietarioId, f.propietarioNombre, f.propietarioEmail),
    completitud,
    experiencias,
  };
}

export function armarAdmin(f: FilaAdmin): EstablecimientoAdminDto {
  return {
    ...armarResumen(f),
    estado: f.estado,
    motivoSuspension: f.motivoSuspension,
    propietario: armarPropietario(f.propietarioId, f.propietarioNombre, f.propietarioEmail),
    planVigente: f.planVigente,
    solicitudesNuevas: f.solicitudesNuevas,
    creadoEn: f.creadoEn,
  };
}

export function armarSolicitud(f: FilaSolicitud): SolicitudDto {
  return {
    id: f.id,
    establecimientoId: f.establecimientoId,
    establecimiento: f.establecimiento,
    experienciaId: f.experienciaId,
    experiencia: f.experiencia,
    nombre: f.nombre,
    telefono: f.telefono,
    email: f.email,
    fechaTentativa: f.fechaTentativa,
    numPersonas: f.numPersonas,
    mensaje: f.mensaje,
    estado: f.estado,
    notaInterna: f.notaInterna,
    creadaEn: f.creadaEn,
    atendidaEn: f.atendidaEn,
  };
}
