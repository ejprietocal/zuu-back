import type {
  MembresiaAdminDto,
  MembresiaDto,
  PagoMembresiaDto,
  PlanMembresiaAdminDto,
  PlanMembresiaDto,
} from '../dto/membresias-respuestas.dto.js';
import { diasRestantes, estadoEfectivo } from './vigencia.js';
import {
  ROLES_CON_MEMBRESIA,
  type EstadoAlmacenado,
  type MetodoPago,
  type RolConMembresia,
} from './vocabularios.js';

/*
 * Filas de la base → DTO del contrato. Puro: la fecha de «hoy» llega como argumento.
 */

export interface FilaPlan {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string;
  precioMensual: number;
  roles: string[];
  prioridad: number;
  destacado: boolean;
  limitePublicaciones: number | null;
  limiteFotos: number | null;
  permiteVideo: boolean;
  orden: number;
}

export interface FilaPlanAdmin extends FilaPlan {
  activo: boolean;
  membresiasActivas: number;
  creadoEn: string;
}

/** Membresía con su plan embebido (columnas `plan_*`). */
export interface FilaMembresia {
  id: string;
  usuarioId: string;
  planId: string;
  estado: EstadoAlmacenado;
  mensajeSolicitud: string;
  precioMensual: number | null;
  solicitadaEn: string;
  inicioEn: string | null;
  venceEn: string | null;
  aprobadaEn: string | null;
  motivo: string | null;
  notaAdmin: string;
  planCodigo: string;
  planNombre: string;
  planDescripcion: string;
  planPrecioMensual: number;
  planRoles: string[];
  planPrioridad: number;
  planDestacado: boolean;
  planLimitePublicaciones: number | null;
  planLimiteFotos: number | null;
  planPermiteVideo: boolean;
  planOrden: number;
}

export interface FilaMembresiaAdmin extends FilaMembresia {
  usuarioNombre: string;
  usuarioEmail: string;
  /** Rol actual del usuario si es uno de los 4 con oferta. */
  usuarioRol: string | null;
  entidad: string | null;
}

export interface FilaPago {
  id: string;
  membresiaId: string;
  monto: number;
  meses: number;
  metodo: MetodoPago;
  referencia: string;
  pagadoEn: string;
  periodoDesde: string;
  periodoHasta: string;
  registradoPor: string | null;
  creadoEn: string;
}

/** Roles del plan que el contrato reconoce (descarta cualquier valor ajeno que hubiera en la base). */
const rolesDe = (roles: readonly string[]): RolConMembresia[] =>
  ROLES_CON_MEMBRESIA.filter((r) => roles.includes(r));

export function aPlan(f: FilaPlan): PlanMembresiaDto {
  return {
    id: f.id,
    codigo: f.codigo,
    nombre: f.nombre,
    descripcion: f.descripcion,
    precioMensual: f.precioMensual,
    roles: rolesDe(f.roles),
    prioridad: f.prioridad,
    destacado: f.destacado,
    limitePublicaciones: f.limitePublicaciones,
    limiteFotos: f.limiteFotos,
    permiteVideo: f.permiteVideo,
    orden: f.orden,
  };
}

export function aPlanAdmin(f: FilaPlanAdmin): PlanMembresiaAdminDto {
  return Object.assign(aPlan(f), { activo: f.activo, membresiasActivas: f.membresiasActivas, creadoEn: f.creadoEn });
}

export function aMembresia(f: FilaMembresia, hoy: string): MembresiaDto {
  const estado = estadoEfectivo(f.estado, f.venceEn, hoy);
  return {
    id: f.id,
    planId: f.planId,
    plan: aPlan({
      id: f.planId,
      codigo: f.planCodigo,
      nombre: f.planNombre,
      descripcion: f.planDescripcion,
      precioMensual: f.planPrecioMensual,
      roles: f.planRoles,
      prioridad: f.planPrioridad,
      destacado: f.planDestacado,
      limitePublicaciones: f.planLimitePublicaciones,
      limiteFotos: f.planLimiteFotos,
      permiteVideo: f.planPermiteVideo,
      orden: f.planOrden,
    }),
    estado,
    mensajeSolicitud: f.mensajeSolicitud,
    precioMensual: f.precioMensual,
    solicitadaEn: f.solicitadaEn,
    inicioEn: f.inicioEn,
    venceEn: f.venceEn,
    diasRestantes: diasRestantes(estado, f.venceEn, hoy),
    aprobadaEn: f.aprobadaEn,
    motivo: f.motivo,
  };
}

export function aMembresiaAdmin(f: FilaMembresiaAdmin, hoy: string): MembresiaAdminDto {
  const base = aMembresia(f, hoy);
  const actual = ROLES_CON_MEMBRESIA.find((r) => r === f.usuarioRol);
  return Object.assign(base, {
    usuario: {
      id: f.usuarioId,
      nombre: f.usuarioNombre,
      email: f.usuarioEmail,
      // Si el usuario ya no tiene un rol con oferta (el admin se lo cambió), se muestra el primero que incluye su plan.
      rol: actual ?? base.plan.roles[0] ?? 'vendedor',
    },
    entidad: f.entidad,
    notaAdmin: f.notaAdmin,
  });
}

export function aPago(f: FilaPago & { registradoPorNombre?: string | null }): PagoMembresiaDto {
  return {
    id: f.id,
    membresiaId: f.membresiaId,
    monto: f.monto,
    meses: f.meses,
    metodo: f.metodo,
    referencia: f.referencia,
    pagadoEn: f.pagadoEn,
    periodoDesde: f.periodoDesde,
    periodoHasta: f.periodoHasta,
    registradoPor: f.registradoPorNombre ?? '',
    creadoEn: f.creadoEn,
  };
}
