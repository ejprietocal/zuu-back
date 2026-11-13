/**
 * Datos de prueba de profesionales para las e2e. El juego sembrado (`sembrar(pool, 4)`) trae a camila@ con el rol
 * `profesional` pero SIN ficha, así que cada prueba inserta lo que necesita con `base.pool`. Cada archivo e2e tiene su
 * propia base desechable, de modo que agregar usuarios aquí no afecta los conteos fijos de `admin.e2e-spec.ts`.
 */
export interface Sql {
  query(texto: string, parametros?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface DatosFicha {
  titulo?: string;
  especialidadCodigo?: string | null;
  enfoques?: string[];
  descripcion?: string;
  experienciaAnios?: number;
  /** Nombre del municipio base (del juego pequeño: Medellín, Rionegro, Bucaramanga…). */
  municipio?: string;
  /** Nombres de los municipios de atención. */
  atencion?: string[];
  tarifaConsulta?: number;
  telefono?: string;
  dias?: string[];
  horaInicio?: string;
  horaFin?: string;
  recibeConsultas?: boolean;
  modalidades?: string[];
  calificacion?: number;
  numCalificaciones?: number;
  activo?: boolean;
  verificado?: boolean;
  fichaCompleta?: boolean;
  servicios?: { nombre: string; precio?: number; unidad?: string; activo?: boolean; orden?: number }[];
}

export const consultar = async <T = Record<string, unknown>>(
  pool: Sql,
  texto: string,
  parametros: unknown[] = [],
): Promise<T[]> => (await pool.query(texto, parametros)).rows as T[];

export async function idDeUsuario(pool: Sql, email: string): Promise<string> {
  return (await consultar<{ id: string }>(pool, 'SELECT id FROM usuarios WHERE email = $1', [email]))[0].id;
}

export async function idDeMunicipio(pool: Sql, nombre: string): Promise<string> {
  return (await consultar<{ id: string }>(pool, 'SELECT id FROM municipios WHERE nombre = $1', [nombre]))[0].id;
}

/** Crea un usuario que inicia sesión con `demo1234` (copia el hash de admin@) y un único rol. */
export async function crearUsuario(
  pool: Sql,
  d: { nombre: string; email: string; rol: string; activo?: boolean; municipio?: string; telefono?: string },
): Promise<string> {
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id, activo)
     SELECT $1, $2, $3, a.password_hash, m.id, $4
       FROM usuarios a, municipios m WHERE a.email = 'admin@demo.zuagroo.test' AND m.nombre = $5
     RETURNING id`,
    [d.nombre, d.email, d.telefono ?? '+57 300 555 0100', d.activo ?? true, d.municipio ?? 'Rionegro'],
  );
  await cambiarRol(pool, id, d.rol);
  return id;
}

/** Deja al usuario con ese único rol (lo mismo que hace el administrador). */
export async function cambiarRol(pool: Sql, usuarioId: string, rol: string): Promise<void> {
  await pool.query('DELETE FROM usuarios_roles WHERE usuario_id = $1', [usuarioId]);
  await pool.query('INSERT INTO usuarios_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE codigo = $2', [
    usuarioId,
    rol,
  ]);
}

/** Inserta la ficha del usuario. Por defecto COMPLETA, verificada y activa (lo que sale en el directorio). */
export async function crearFicha(pool: Sql, usuarioId: string, d: DatosFicha = {}): Promise<string> {
  const completa = d.fichaCompleta ?? true;
  const verificado = d.verificado ?? completa;
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO profesionales (usuario_id, especialidad, descripcion, municipio_id, verificado, titulo, especialidad_codigo,
                                enfoques, experiencia_anios, tarifa_consulta, telefono, dias_atencion, hora_inicio, hora_fin,
                                recibe_consultas, modalidades, calificacion, num_calificaciones, activo, verificado_en, ficha_completa)
     SELECT $1, '', $2, m.id, $3, $4, $5, $6::text[], $7, $8, $9, $10::text[], $11::time, $12::time, $13, $14::text[], $15, $16, $17,
            CASE WHEN $3::boolean THEN now() END, $18
       FROM municipios m WHERE m.nombre = $19
     RETURNING id`,
    [
      usuarioId,
      d.descripcion ?? 'Ayudo a granjas a mejorar su producción con acompañamiento técnico en campo.',
      verificado,
      d.titulo ?? 'Zootecnista',
      d.especialidadCodigo === undefined ? 'zootecnia' : d.especialidadCodigo,
      d.enfoques ?? ['Nutrición animal'],
      d.experienciaAnios ?? 5,
      d.tarifaConsulta ?? 90_000,
      d.telefono ?? '+57 315 555 0401',
      d.dias ?? ['lun', 'mar', 'mie', 'jue', 'vie'],
      d.horaInicio ?? '08:00',
      d.horaFin ?? '17:00',
      d.recibeConsultas ?? true,
      d.modalidades ?? ['visita', 'virtual'],
      d.calificacion ?? 0,
      d.numCalificaciones ?? 0,
      d.activo ?? true,
      completa,
      d.municipio ?? 'Rionegro',
    ],
  );
  for (const m of d.atencion ?? []) {
    await pool.query(
      'INSERT INTO profesional_municipios (profesional_id, municipio_id) SELECT $1, id FROM municipios WHERE nombre = $2',
      [id, m],
    );
  }
  let orden = 0;
  for (const s of d.servicios ?? []) {
    await pool.query(
      `INSERT INTO servicios (profesional_id, nombre, descripcion, precio, unidad, orden, activo)
       VALUES ($1, $2, 'Descripción del servicio.', $3, $4, $5, $6)`,
      [id, s.nombre, s.precio ?? 100_000, s.unidad ?? 'consulta', s.orden ?? orden++, s.activo ?? true],
    );
  }
  return id;
}

/** Evento de contacto con fecha explícita (días atrás). */
export async function crearContacto(
  pool: Sql,
  d: { profesionalId: string; usuarioId: string; canal: string; diasAtras: number },
): Promise<void> {
  await pool.query(
    `INSERT INTO profesional_contactos (profesional_id, usuario_id, canal, created_at)
     VALUES ($1, $2, $3, now() - make_interval(days => $4::int))`,
    [d.profesionalId, d.usuarioId, d.canal, d.diasAtras],
  );
}
