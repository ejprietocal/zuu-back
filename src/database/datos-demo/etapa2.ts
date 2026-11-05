/** Siembra de las tablas de la Etapa 2 (transportadores, profesionales, servicios), que el `seed-runner` no cubre. */
import type { Pool } from 'pg';
import type { ConjuntoDatos } from './tipos.js';

export async function sembrarEtapa2(
  pool: Pool,
  datos: Pick<ConjuntoDatos, 'transportadores' | 'profesionales' | 'servicios'>,
): Promise<void> {
  for (const t of datos.transportadores) {
    await pool.query(
      `INSERT INTO transportadores (id, usuario_id, nombre_comercial, tipo_vehiculo, capacidad_kg, placa, municipio_base_id, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
      [t.id, t.usuarioId, t.nombreComercial, t.tipoVehiculo, t.capacidadKg, t.placa, t.municipioBaseId, t.activo],
    );
  }
  for (const p of datos.profesionales) {
    await pool.query(
      `INSERT INTO profesionales (id, usuario_id, especialidad, descripcion, municipio_id, verificado)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
      [p.id, p.usuarioId, p.especialidad, p.descripcion, p.municipioId, p.verificado],
    );
  }
  for (const s of datos.servicios) {
    await pool.query(
      `INSERT INTO servicios (id, profesional_id, nombre, descripcion, modalidad, precio, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [s.id, s.profesionalId, s.nombre, s.descripcion, s.modalidad, s.precio, s.activo],
    );
  }
}

/** Fechas de auditoría de aprobación (columnas de la migración 0002), si el esquema las tiene. */
export async function completarAuditoriaAliados(pool: Pool, aliados: ConjuntoDatos['aliados']): Promise<boolean> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'aliados' AND column_name IN ('aprobado_en', 'suspendido_en', 'motivo_suspension')`,
  );
  if ((rows[0]?.n ?? 0) < 3) return false;
  const aprobado = aliados.map((a) => a.aprobadoEn ?? (a.estado === 'pendiente' ? null : sumarDias(a.creadoEn, 2)));
  await pool.query('ALTER TABLE aliados DISABLE TRIGGER USER');
  await pool.query(
    `UPDATE aliados a SET aprobado_en = v.aprobado, suspendido_en = v.suspendido, motivo_suspension = v.motivo
       FROM (SELECT unnest($1::uuid[]) AS id, unnest($2::timestamptz[]) AS aprobado,
                    unnest($3::timestamptz[]) AS suspendido, unnest($4::text[]) AS motivo) v
      WHERE a.id = v.id`,
    [
      aliados.map((a) => a.id),
      aprobado,
      aliados.map((a) => a.suspendidoEn ?? null),
      aliados.map((a) => a.motivoSuspension ?? null),
    ],
  );
  await pool.query('ALTER TABLE aliados ENABLE TRIGGER USER');
  return true;
}

function sumarDias(iso: string, dias: number): string {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString();
}
