import type { EstadoMembresia, MetodoPago, RolConMembresia } from '../domain/vocabularios.js';

/*
 * Respuestas de Membresías. Forma definida por el contrato (docs/contrato-membresias.md); el front las espeja en
 * `core/models/membresias.ts`. Claves en camelCase. Son clases planas sin decoradores: el plugin de Swagger (nest-cli.json)
 * las documenta con su JSDoc. NO usar `sinNulos()` con ellas: las claves nulas viajan siempre con `null`.
 */

/** Nivel de membresía tal como lo ve el público y quien lo solicita. */
export class PlanMembresiaDto {
  id: string;
  /** Estable: se genera del nombre y no cambia. */
  codigo: string;
  nombre: string;
  descripcion: string;
  /** COP por mes, dentro del rango de la configuración. */
  precioMensual: number;
  /** Roles que pueden solicitarlo (al menos uno). */
  roles: RolConMembresia[];
  /** 0–100. Mayor = sale antes en los listados. */
  prioridad: number;
  /** Muestra la insignia «Destacado» y entra a las zonas destacadas. */
  destacado: boolean;
  /** Publicaciones activas a la vez (productos, experiencias o servicios); `null` = sin límite. */
  limitePublicaciones: number | null;
  /** Fotos de galería (establecimiento y experiencia); `null` = sin límite propio. */
  limiteFotos: number | null;
  permiteVideo: boolean;
  orden: number;
}

export class PlanMembresiaAdminDto extends PlanMembresiaDto {
  /** Un plan inactivo no se puede solicitar, pero las membresías que ya lo tienen siguen vigentes. */
  activo: boolean;
  /** Membresías vigentes (activas y no vencidas) con este plan. */
  membresiasActivas: number;
  creadoEn: string;
}

/** Parámetros generales (una sola fila). */
export class ConfigMembresiasDto {
  precioMinimo: number;
  precioMaximo: number;
  /**
   * `true`: sin membresía activa la tienda, el establecimiento o la ficha no sale en los listados públicos, y se aplican
   * prioridad, insignia y límites. `false`: nada de eso (todo visible, sin límites).
   */
  exigirMembresia: boolean;
}

export class MembresiaDto {
  id: string;
  planId: string;
  /** El plan tal como es hoy (el precio cobrado está en `precioMensual`). */
  plan: PlanMembresiaDto;
  /** Ya resuelto: una `activa` cuya vigencia terminó es `vencida`. */
  estado: EstadoMembresia;
  mensajeSolicitud: string;
  /** Precio acordado al aprobar; `null` mientras sea solo una solicitud. */
  precioMensual: number | null;
  solicitadaEn: string;
  /** `AAAA-MM-DD`. */
  inicioEn: string | null;
  /** Último día vigente (inclusive), `AAAA-MM-DD`. */
  venceEn: string | null;
  /** Días hasta `venceEn` (negativo si ya venció); `null` si no tiene vigencia. */
  diasRestantes: number | null;
  aprobadaEn: string | null;
  /** Motivo del rechazo o de la cancelación. */
  motivo: string | null;
}

export class PagoMembresiaDto {
  id: string;
  membresiaId: string;
  monto: number;
  meses: number;
  metodo: MetodoPago;
  referencia: string;
  /** `AAAA-MM-DD`. */
  pagadoEn: string;
  periodoDesde: string;
  periodoHasta: string;
  /** Nombre del administrador que lo registró (vacío si ya no existe). */
  registradoPor: string;
  creadoEn: string;
}

export class UsoPublicacionesDto {
  usadas: number;
  /** `null` = sin límite. */
  limite: number | null;
}

export class UsoFotosDto {
  /** `null` = sin límite propio. */
  limite: number | null;
}

export class UsoMembresiaDto {
  publicaciones: UsoPublicacionesDto;
  fotos: UsoFotosDto;
  video: boolean;
}

/** Lo que ve cada usuario con oferta en «Mi membresía». */
export class MiMembresiaDto {
  rol: RolConMembresia;
  /** Copia de `ConfigMembresias.exigirMembresia`. */
  exigirMembresia: boolean;
  /** Su tienda, establecimiento o ficha aparece hoy en los listados públicos. */
  visible: boolean;
  /** Última membresía aprobada (`activa` o `vencida`); `null` si no tiene. */
  vigente: MembresiaDto | null;
  /** Solicitud abierta (`solicitada`), si la hay. */
  solicitud: MembresiaDto | null;
  /** Historial de pagos de todas sus membresías, el más reciente primero. */
  pagos: PagoMembresiaDto[];
  uso: UsoMembresiaDto;
}

export class UsuarioMembresiaDto {
  id: string;
  nombre: string;
  email: string;
  rol: RolConMembresia;
}

/** Fila de la lista del admin. */
export class MembresiaAdminDto extends MembresiaDto {
  usuario: UsuarioMembresiaDto;
  /** Nombre de su tienda, establecimiento o ficha; `null` si todavía no tiene. */
  entidad: string | null;
  notaAdmin: string;
}

export class FilaMembresiasPlanDto {
  planId: string;
  nombre: string;
  activas: number;
  /** Ingreso mensual recurrente: suma de `precioMensual` de las activas. */
  mrr: number;
}

export class FilaMembresiasRolDto {
  rol: RolConMembresia;
  activas: number;
  mrr: number;
}

export class SerieIngresosDto {
  /** `AAAA-MM`. */
  periodo: string;
  ingresos: number;
}

export class ResumenMembresiasDto {
  generadoEn: string;
  /** Vigentes (activas y no vencidas). */
  activas: number;
  /** Activas que vencen en los próximos 30 días. */
  porVencer: number;
  vencidas: number;
  /** Solicitudes abiertas. */
  solicitudes: number;
  /** Suma de los pagos registrados en el mes en curso. */
  ingresosMes: number;
  mrr: number;
  porPlan: FilaMembresiasPlanDto[];
  porRol: FilaMembresiasRolDto[];
  /** Los últimos 12 meses, del más antiguo al actual. */
  serie: SerieIngresosDto[];
}

export class IngresosMesDto {
  periodo: string;
  ingresos: number;
  pagos: number;
}

export class IngresosPlanDto {
  planId: string;
  nombre: string;
  ingresos: number;
  pagos: number;
}

export class IngresosRolDto {
  rol: RolConMembresia;
  ingresos: number;
  pagos: number;
}

/** `GET /admin/reportes/membresias` */
export class ReporteMembresiasDto {
  /** Mes inicial `AAAA-MM`. */
  desde: string;
  /** Mes final `AAAA-MM`. */
  hasta: string;
  total: number;
  pagos: number;
  porMes: IngresosMesDto[];
  porPlan: IngresosPlanDto[];
  porRol: IngresosRolDto[];
}

/** Bloque de membresías del panel general (`GET /admin/resumen`). */
export class ResumenAdminMembresiasDto {
  activas: number;
  /** Activas que vencen en los próximos 30 días. */
  porVencer: number;
  /** Solicitudes abiertas esperando aprobación. */
  solicitudes: number;
  /** Pagos registrados en el mes en curso. */
  ingresosMes: number;
  /** Ingreso mensual recurrente: suma del precio de las membresías activas. */
  mrr: number;
}
