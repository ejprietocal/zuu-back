/**
 * Membresías por SQL para las e2e de efectos (visibilidad, prioridad, destacado y límites). El módulo `membresias` tiene sus
 * propias pruebas de la API; aquí solo se prepara el escenario. La base desechable arranca con `exigir_membresia = false`:
 * llama a `exigirMembresia(pool, true)` en el escenario que la necesite.
 */
import type { Sql } from './profesionales.js';
import { consultar } from './profesionales.js';

export interface DatosPlan {
  codigo: string;
  nombre?: string;
  precio?: number;
  roles?: string[];
  prioridad?: number;
  destacado?: boolean;
  /** `null` = sin límite. */
  limitePublicaciones?: number | null;
  limiteFotos?: number | null;
  permiteVideo?: boolean;
}

/** Crea (o reutiliza por `codigo`) un plan y devuelve su id. */
export async function crearPlan(pool: Sql, d: DatosPlan): Promise<string> {
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO membresia_planes (codigo, nombre, precio_mensual, roles, prioridad, destacado, limite_publicaciones,
                                   limite_fotos, permite_video)
     VALUES ($1, $2, $3, $4::text[], $5, $6, $7, $8, $9)
     ON CONFLICT (codigo) DO UPDATE SET nombre = EXCLUDED.nombre
     RETURNING id`,
    [
      d.codigo,
      d.nombre ?? d.codigo,
      d.precio ?? 29_900,
      d.roles ?? ['vendedor', 'anfitrion', 'profesional', 'transportador'],
      d.prioridad ?? 0,
      d.destacado ?? false,
      d.limitePublicaciones === undefined ? null : d.limitePublicaciones,
      d.limiteFotos === undefined ? null : d.limiteFotos,
      d.permiteVideo ?? true,
    ],
  );
  return id;
}

export interface DatosMembresia {
  /** Días desde hoy hasta que vence (negativo = ya venció). Por defecto 30. */
  venceEnDias?: number;
  estado?: 'activa' | 'solicitada' | 'rechazada' | 'cancelada';
}

/** Da una membresía `activa` (por defecto vigente 30 días) al usuario con el plan `planId`. */
export async function darMembresia(
  pool: Sql,
  usuarioId: string,
  planId: string,
  d: DatosMembresia = {},
): Promise<string> {
  const estado = d.estado ?? 'activa';
  const vence = d.venceEnDias ?? 30;
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO membresias (usuario_id, plan_id, estado, precio_mensual, inicio_en, vence_en)
     SELECT $1::uuid, p.id, $3, CASE WHEN $3 = 'activa' THEN p.precio_mensual END,
            CASE WHEN $3 = 'activa' THEN (current_date + $2::int - 30) END,
            CASE WHEN $3 = 'activa' THEN (current_date + $2::int) END
       FROM membresia_planes p WHERE p.id = $4::uuid
     RETURNING id`,
    [usuarioId, vence, estado, planId],
  );
  return id;
}

export async function exigirMembresia(pool: Sql, exigir: boolean): Promise<void> {
  await consultar(pool, 'UPDATE membresia_config SET exigir_membresia = $1 WHERE id = 1', [exigir]);
}
