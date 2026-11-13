import { HttpStatus } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { ApiError } from '../exceptions/api-error.js';

/**
 * Ayudante común de membresías (contrato `docs/contrato-membresias.md`, §2 R7). Lo usan el módulo `membresias` (para
 * «Mi membresía») y los módulos que aplican límites (productos, experiencias, profesionales).
 *
 * La visibilidad, la prioridad y la insignia NO se calculan aquí: viven en funciones SQL de la migración 0005
 * (`membresia_expone`, `membresia_prioridad`, `membresia_destacada`) para usarlas dentro de las consultas.
 */

/** Roles que ofrecen algo en la plataforma y por eso pagan membresía. */
export const ROLES_CON_MEMBRESIA = ['vendedor', 'anfitrion', 'profesional', 'transportador'] as const;
export type RolConMembresia = (typeof ROLES_CON_MEMBRESIA)[number];

export const esRolConMembresia = (valor: unknown): valor is RolConMembresia =>
  typeof valor === 'string' && (ROLES_CON_MEMBRESIA as readonly string[]).includes(valor);

/** Límites que de verdad se aplican a un usuario. `null` = sin límite. */
export interface LimitesMembresia {
  /** ¿Está activo el interruptor `exigir_membresia`? Si no, no se aplica nada. */
  exigida: boolean;
  /** ¿Tiene una membresía vigente (activa y no vencida)? */
  vigente: boolean;
  /** Publicaciones activas a la vez (productos, experiencias o servicios). */
  publicaciones: number | null;
  /** Fotos de galería (establecimiento y experiencia). */
  fotos: number | null;
  /** `false` solo cuando el plan vigente no incluye video. */
  video: boolean;
}

/** Sin interruptor o sin membresía vigente no se restringe nada: lo que no tiene membresía ni se muestra al público. */
const SIN_LIMITES = { publicaciones: null, fotos: null, video: true } as const;

interface FilaLimites {
  exigida: boolean;
  vigente: boolean;
  limitePublicaciones: number | null;
  limiteFotos: number | null;
  permiteVideo: boolean | null;
}

export async function limitesDe(db: Consulta, usuarioId: string): Promise<LimitesMembresia> {
  const fila = await db.fila<FilaLimites>(
    `SELECT membresia_exigida() AS exigida,
            v.usuario_id IS NOT NULL AS vigente,
            v.limite_publicaciones, v.limite_fotos, v.permite_video
       FROM (SELECT 1) AS uno
       LEFT JOIN v_membresia_vigente v ON v.usuario_id = $1::uuid`,
    [usuarioId],
  );
  if (!fila?.exigida || !fila.vigente) {
    return { exigida: fila?.exigida ?? false, vigente: fila?.vigente ?? false, ...SIN_LIMITES };
  }
  return {
    exigida: true,
    vigente: true,
    publicaciones: fila.limitePublicaciones,
    fotos: fila.limiteFotos,
    video: fila.permiteVideo ?? false,
  };
}

/** Cuántas publicaciones activas tiene hoy el usuario según su rol (el transportador aún no publica nada). */
export async function publicacionesActivas(db: Consulta, usuarioId: string, rol: RolConMembresia): Promise<number> {
  const sql: Record<RolConMembresia, string | null> = {
    vendedor: `SELECT count(*) AS n FROM productos p JOIN aliados a ON a.id = p.aliado_id WHERE a.usuario_id = $1::uuid AND p.activo`,
    anfitrion: `SELECT count(*) AS n FROM experiencias e JOIN establecimientos s ON s.id = e.establecimiento_id WHERE s.usuario_id = $1::uuid AND e.activa`,
    profesional: `SELECT count(*) AS n FROM servicios sv JOIN profesionales pr ON pr.id = sv.profesional_id WHERE pr.usuario_id = $1::uuid AND sv.activo`,
    transportador: null,
  };
  const texto = sql[rol];
  if (!texto) return 0;
  const fila = await db.fila<{ n: number }>(texto, [usuarioId]);
  return fila?.n ?? 0;
}

/** ¿Agregar `cuantas` publicaciones más pasaría el límite? Sin límite (`null`) nunca. */
export const superaLimite = (usadas: number, limite: number | null, cuantas = 1): boolean =>
  limite !== null && usadas + cuantas > limite;

/** Errores compartidos de membresías (códigos y textos del §3 del contrato). */
export const ErroresMembresia = {
  limitePublicaciones: (limite: number) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'LIMITE_MEMBRESIA',
      `Tu membresía permite ${limite} ${limite === 1 ? 'publicación activa' : 'publicaciones activas'}. Mejora tu nivel para publicar más.`,
    ),
  limiteFotos: (limite: number, campo = 'galeria') =>
    new ApiError(
      HttpStatus.CONFLICT,
      'LIMITE_MEMBRESIA',
      `Tu membresía permite ${limite} ${limite === 1 ? 'foto' : 'fotos'} en la galería. Mejora tu nivel para agregar más.`,
      { [campo]: `Máximo ${limite} ${limite === 1 ? 'foto' : 'fotos'} con tu membresía` },
    ),
  sinVideo: (campo = 'videoUrl') =>
    new ApiError(
      HttpStatus.CONFLICT,
      'LIMITE_MEMBRESIA',
      'Tu membresía no incluye video. Mejora tu nivel para agregarlo.',
      { [campo]: 'Tu membresía no incluye video' },
    ),
  aliadoSinMembresia: (nombre?: string) =>
    new ApiError(
      HttpStatus.CONFLICT,
      'ALIADO_SIN_MEMBRESIA',
      nombre
        ? `${nombre} no está disponible por ahora. Quita sus productos del carrito para continuar.`
        : 'Una de las tiendas del carrito no está disponible por ahora. Quita sus productos para continuar.',
    ),
} as const;
