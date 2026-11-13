import { esEnteroEnRango, formatoCop, limpiar } from './campos.js';
import { ROLES_CON_MEMBRESIA, type RolConMembresia } from './vocabularios.js';

/*
 * Reglas de los planes (niveles) de membresía. Puras, con prueba unitaria. Contrato: docs/contrato-membresias.md §2 R1.
 */

export const NOMBRE_PLAN_MIN = 2;
export const NOMBRE_PLAN_MAX = 40;
export const DESCRIPCION_PLAN_MAX = 300;
export const PRIORIDAD_MAX = 100;
export const LIMITE_PUBLICACIONES_MAX = 100_000;
export const LIMITE_FOTOS_MAX = 50;
export const ORDEN_MAX = 1000;

/** Rango de precios vigente (`membresia_config`). */
export interface RangoPrecios {
  precioMinimo: number;
  precioMaximo: number;
}

/** Cuerpo de `POST`/`PUT /admin/membresias/planes` ya parseado (`CambiosPlanDto` lo cumple estructuralmente). */
export interface PlanEntrada {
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

export function normalizarPlan(p: PlanEntrada): PlanEntrada {
  const recibidos = Array.isArray(p.roles) ? [...new Set(p.roles.map((r) => limpiar(r)))] : [];
  // Los válidos en el orden del vocabulario (dos planes iguales se ven iguales); los inválidos al final, para rechazarlos.
  const validos: string[] = ROLES_CON_MEMBRESIA.filter((r) => recibidos.includes(r));
  const invalidos = recibidos.filter((r) => !validos.includes(r));
  return {
    nombre: limpiar(p.nombre),
    descripcion: limpiar(p.descripcion),
    precioMensual: p.precioMensual,
    roles: [...validos, ...invalidos],
    prioridad: p.prioridad,
    destacado: p.destacado === true,
    limitePublicaciones: p.limitePublicaciones ?? null,
    limiteFotos: p.limiteFotos ?? null,
    permiteVideo: p.permiteVideo === true,
    orden: p.orden ?? 0,
  };
}

/** ¿El precio es un entero fuera del rango permitido? (Un precio que ni siquiera es entero es otro error.) */
export const precioFueraDeRango = (precio: unknown, rango: RangoPrecios): boolean =>
  typeof precio === 'number' && Number.isInteger(precio) && (precio < rango.precioMinimo || precio > rango.precioMaximo);

export const mensajeDeRango = (rango: RangoPrecios): string =>
  `El precio mensual debe estar entre ${formatoCop(rango.precioMinimo)} y ${formatoCop(rango.precioMaximo)}`;

/** Errores por campo de un plan ya normalizado (vacío = válido). */
export function validarPlan(p: PlanEntrada, rango: RangoPrecios): Record<string, string> {
  const errores: Record<string, string> = {};
  if (p.nombre.length < NOMBRE_PLAN_MIN || p.nombre.length > NOMBRE_PLAN_MAX)
    errores['nombre'] = `El nombre debe tener entre ${NOMBRE_PLAN_MIN} y ${NOMBRE_PLAN_MAX} caracteres`;
  if (p.descripcion.length > DESCRIPCION_PLAN_MAX) errores['descripcion'] = `Máximo ${DESCRIPCION_PLAN_MAX} caracteres`;
  if (!esEnteroEnRango(p.precioMensual, 0, Number.MAX_SAFE_INTEGER))
    errores['precioMensual'] = 'Indica el precio mensual en pesos, como número entero';
  else if (precioFueraDeRango(p.precioMensual, rango)) errores['precioMensual'] = mensajeDeRango(rango);
  if (p.roles.length === 0) errores['roles'] = 'Elige al menos un rol';
  else {
    const invalido = p.roles.findIndex((r) => !(ROLES_CON_MEMBRESIA as readonly string[]).includes(r));
    if (invalido !== -1) errores[`roles.${invalido}`] = 'Rol no válido';
  }
  if (!esEnteroEnRango(p.prioridad, 0, PRIORIDAD_MAX)) errores['prioridad'] = `La prioridad va de 0 a ${PRIORIDAD_MAX}`;
  if (p.limitePublicaciones !== null && !esEnteroEnRango(p.limitePublicaciones, 1, LIMITE_PUBLICACIONES_MAX))
    errores['limitePublicaciones'] = `Indica entre 1 y ${LIMITE_PUBLICACIONES_MAX} publicaciones, o déjalo vacío si no hay límite`;
  if (p.limiteFotos !== null && !esEnteroEnRango(p.limiteFotos, 1, LIMITE_FOTOS_MAX))
    errores['limiteFotos'] = `Indica entre 1 y ${LIMITE_FOTOS_MAX} fotos, o déjalo vacío si no hay límite`;
  if (!esEnteroEnRango(p.orden, 0, ORDEN_MAX)) errores['orden'] = `El orden va de 0 a ${ORDEN_MAX}`;
  return errores;
}

/** Roles del plan ya validados, tipados. */
export const rolesDePlan = (p: PlanEntrada): RolConMembresia[] => p.roles as RolConMembresia[];

/** Código estable de un plan (kebab sin tildes). Si choca con uno existente se agrega `-2`, `-3`… */
export function codigoDePlan(nombre: string, existentes: ReadonlySet<string>): string {
  const base =
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40) || 'plan';
  if (!existentes.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = `${base}-${n}`;
    if (!existentes.has(candidato)) return candidato;
  }
}
