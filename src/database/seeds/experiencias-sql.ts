/**
 * Genera el SQL de la migración `0102_experiencias_datos_demo` a partir del dataset canónico de Experiencias
 * (`seeds/data/experiencias.json`, copia idéntica del que usa el mock del front). Funciones puras y determinísticas: el mismo
 * JSON y el mismo hash dan el mismo archivo, byte a byte (`datos-experiencias.spec.ts` lo comprueba). La CLI que escribe los
 * archivos es `cli/generar-sql-experiencias.ts` (`npm run db:sql-experiencias`).
 *
 * Qué NO hace: no inserta departamentos ni municipios (ya existen en la base por la 0100; el dataset solo los lista para el
 * mock) ni tiendas (las referencia por su id real). Las fechas relativas del dataset (solicitudes y eventos) se resuelven al
 * aplicar la migración con `now()` y `current_date`, así que el SQL no cambia aunque pase el tiempo.
 */

export interface UsuarioDemo {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  roles: string[];
  municipioId: string;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso: string | null;
}

export interface EstablecimientoDemo {
  id: string;
  slug: string;
  usuarioId: string | null;
  nombre: string;
  tipo: string;
  resumen: string;
  descripcion: string;
  municipioId: string;
  direccion: string;
  lat: number | null;
  lng: number | null;
  telefono: string | null;
  whatsapp: string | null;
  emailContacto: string | null;
  sitioWeb: string | null;
  instagram: string | null;
  horarioAtencion: string;
  servicios: string[];
  imagen: string | null;
  galeria: string[];
  condiciones: string;
  bioseguridad: string;
  aliadoId: string | null;
  plan: string;
  destacado: boolean;
  verificado: boolean;
  verificadoEn: string | null;
  estado: string;
  motivoSuspension: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export interface ExperienciaDemo {
  id: string;
  establecimientoId: string;
  titulo: string;
  categoria: string;
  resumen: string;
  descripcion: string;
  precio: number | null;
  unidadPrecio: string;
  duracionMinutos: number | null;
  capacidadMaxima: number;
  edadMinima: number | null;
  dias: string[];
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
  destacada: boolean;
  orden: number;
  creadaEn: string;
  actualizadaEn: string;
}

export interface SolicitudDemo {
  id: string;
  establecimientoId: string;
  experienciaId: string | null;
  nombre: string;
  telefono: string;
  email: string | null;
  /** Días desde hoy (negativo = en el pasado); `null` = sin fecha. */
  fechaTentativaEnDias: number | null;
  numPersonas: number;
  mensaje: string;
  estado: string;
  notaInterna: string;
  creadaHaceHoras: number;
  atendidaHaceHoras: number | null;
}

export interface EventosDemo {
  establecimientoId: string;
  vista: number;
  whatsapp: number;
  telefono: number;
}

export interface DatosExperiencias {
  usuarios: UsuarioDemo[];
  establecimientos: EstablecimientoDemo[];
  experiencias: ExperienciaDemo[];
  solicitudes: SolicitudDemo[];
  eventos: EventosDemo[];
}

// ───────────── literales SQL ─────────────

const q = (valor: string | null): string => (valor === null ? 'NULL' : `'${valor.replaceAll("'", "''")}'`);
const n = (valor: number | null): string => (valor === null ? 'NULL' : String(valor));
const b = (valor: boolean): string => (valor ? 'true' : 'false');
const uuid = (valor: string | null): string => (valor === null ? 'NULL::uuid' : `'${valor}'::uuid`);
const ts = (valor: string | null): string => (valor === null ? 'NULL::timestamptz' : `'${valor}'::timestamptz`);
const dia = (valor: string | null): string => (valor === null ? 'NULL::date' : `'${valor}'::date`);
const hora = (valor: string | null): string => (valor === null ? 'NULL::time' : `'${valor}'::time`);
const lista = (valores: readonly string[]): string =>
  valores.length ? `ARRAY[${valores.map(q).join(', ')}]::text[]` : `'{}'::text[]`;
const filas = (items: readonly string[]): string => items.map((f) => `  (${f})`).join(',\n');

/** El primer hash bcrypt que aparece en el SQL de la 0100: el mismo para todos sus usuarios (clave `demo1234`). */
export function hashDeLaDemo(sql0100: string): string {
  const m = /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/.exec(sql0100);
  if (!m) throw new Error('No se encontró el hash bcrypt de la demostración en la migración 0100.');
  return m[0];
}

const ENCABEZADO = (
  resumen: string,
): string => `-- =============================================================================
-- Zu-Agroo · Migración 0102 · Datos de demostración de Experiencias (agroturismo)
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-experiencias»
-- (src/database/seeds/experiencias-sql.ts) a partir de src/database/seeds/data/experiencias.json, el dataset canónico que
-- el mock del front usa con una copia idéntica. Mismo JSON + mismo hash = mismo archivo, byte a byte.
--
-- El nombre termina en «_datos_demo» A PROPÓSITO: el migrador (esMigracionDeDatosDemo, /_datos_demo\\./) la omite con
-- INCLUIR_DATOS_DEMO=false, igual que la 0100 y la 0101. Corre DESPUÉS de la 0100 (necesita sus municipios y tiendas).
--
${resumen}
--
-- Todo es ficticio (negocios, personas, teléfonos 555 y correos @…demo.zuagroo.test). Contraseña de los anfitriones:
-- demo1234 (el mismo hash bcrypt de la 0100). Las fechas de solicitudes y eventos son relativas al momento de aplicarla
-- (now() y current_date). Es idempotente por id: volver a correrla no duplica filas (los eventos solo se cargan si el
-- establecimiento aún no tiene).
-- =============================================================================
`;

/** `up` y `down` de la migración 0102. `hashBcrypt` es el de la clave `demo1234` (ver `hashDeLaDemo`). */
export function construirSqlExperiencias(d: DatosExperiencias, hashBcrypt: string): { up: string; down: string } {
  const nombreDeEstablecimiento = new Map(d.establecimientos.map((e) => [e.usuarioId, e.nombre]));
  const publicados = d.establecimientos.filter((e) => e.estado === 'publicado').length;
  const pendientes = d.establecimientos.filter((e) => e.estado === 'pendiente').length;
  const suspendidos = d.establecimientos.filter((e) => e.estado === 'suspendido').length;

  const resumen = [
    '-- Contenido',
    `--   * ${d.usuarios.length} usuarios con rol «anfitrion» (dueños de ${d.establecimientos.filter((e) => e.usuarioId).length} establecimientos).`,
    `--   * ${d.establecimientos.length} establecimientos: ${publicados} publicados, ${pendientes} pendientes y ${suspendidos} suspendido${suspendidos === 1 ? '' : 's'}, repartidos por varios departamentos.`,
    `--   * ${d.experiencias.length} experiencias de las 10 categorías, con precios de referencia, horarios, capacidad y promociones.`,
    `--   * ${d.solicitudes.length} solicitudes de visitantes (nuevas, atendidas y descartadas) y eventos de los últimos 29 días.`,
  ].join('\n');

  const usuarios = filas(
    d.usuarios.map((u) =>
      [
        uuid(u.id),
        q(u.nombre),
        q(u.email),
        q(u.telefono),
        q(hashBcrypt),
        uuid(u.municipioId),
        q(nombreDeEstablecimiento.get(u.id) ?? null),
        b(u.activo),
        ts(u.ultimoAcceso),
        ts(u.creadoEn),
        ts(u.creadoEn),
      ].join(', '),
    ),
  );

  const roles = filas(d.usuarios.map((u) => uuid(u.id)));

  const establecimientos = filas(
    d.establecimientos.map((e) =>
      [
        uuid(e.id),
        uuid(e.usuarioId),
        q(e.slug),
        q(e.nombre),
        q(e.tipo),
        q(e.resumen),
        q(e.descripcion),
        uuid(e.municipioId),
        q(e.direccion),
        n(e.lat),
        n(e.lng),
        q(e.telefono),
        q(e.whatsapp),
        q(e.emailContacto),
        q(e.sitioWeb),
        q(e.instagram),
        q(e.horarioAtencion),
        lista(e.servicios),
        q(e.imagen),
        lista(e.galeria),
        q(e.condiciones),
        q(e.bioseguridad),
        uuid(e.aliadoId),
        q(e.plan),
        b(e.destacado),
        b(e.verificado),
        ts(e.verificadoEn),
        q(e.estado),
        q(e.motivoSuspension),
        ts(e.creadoEn),
        ts(e.actualizadoEn),
      ].join(', '),
    ),
  );

  const experiencias = filas(
    d.experiencias.map((x) =>
      [
        uuid(x.id),
        uuid(x.establecimientoId),
        q(x.titulo),
        q(x.categoria),
        q(x.resumen),
        q(x.descripcion),
        n(x.precio),
        q(x.unidadPrecio),
        n(x.duracionMinutos),
        n(x.capacidadMaxima),
        n(x.edadMinima),
        lista(x.dias),
        hora(x.horaInicio),
        hora(x.horaFin),
        lista(x.incluye),
        lista(x.noIncluye),
        q(x.recomendaciones),
        q(x.imagen),
        lista(x.galeria),
        q(x.videoUrl),
        q(x.promocion),
        dia(x.promocionHasta),
        b(x.activa),
        b(x.destacada),
        n(x.orden),
        ts(x.creadaEn),
        ts(x.actualizadaEn),
      ].join(', '),
    ),
  );

  const horas = (h: number): string => `now() - make_interval(hours => ${h})`;
  const solicitudes = filas(
    d.solicitudes.map((s) => {
      const creada = horas(s.creadaHaceHoras);
      const atendida = s.atendidaHaceHoras === null ? 'NULL::timestamptz' : horas(s.atendidaHaceHoras);
      return [
        uuid(s.id),
        uuid(s.establecimientoId),
        uuid(s.experienciaId),
        q(s.nombre),
        q(s.telefono),
        q(s.email),
        s.fechaTentativaEnDias === null ? 'NULL::date' : `current_date + ${s.fechaTentativaEnDias}`,
        n(s.numPersonas),
        q(s.mensaje),
        'true',
        q(s.estado),
        q(s.notaInterna),
        atendida,
        creada,
        s.atendidaHaceHoras === null ? creada : atendida,
      ].join(', ');
    }),
  );

  const eventos = filas(
    d.eventos.flatMap((e) =>
      (['vista', 'whatsapp', 'telefono'] as const)
        .filter((tipo) => e[tipo] > 0)
        .map((tipo) => `${uuid(e.establecimientoId)}, ${q(tipo)}, ${e[tipo]}`),
    ),
  );

  const up = `${ENCABEZADO(resumen)}
-- -----------------------------------------------------------------------------
-- 1. Anfitriones de demostración
-- -----------------------------------------------------------------------------

INSERT INTO usuarios (id, nombre, email, telefono, password_hash, municipio_id, finca, activo, ultimo_acceso, created_at, updated_at) VALUES
${usuarios}
ON CONFLICT (id) DO NOTHING;

INSERT INTO usuarios_roles (usuario_id, rol_id)
SELECT v.usuario_id, r.id
  FROM (VALUES
${roles.replaceAll('  (', '    (')}
       ) AS v(usuario_id)
  JOIN roles r ON r.codigo = 'anfitrion'
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Establecimientos
-- -----------------------------------------------------------------------------

INSERT INTO establecimientos (id, usuario_id, slug, nombre, tipo, resumen, descripcion, municipio_id, direccion, lat, lng, telefono,
                              whatsapp, email_contacto, sitio_web, instagram, horario_atencion, servicios, imagen, galeria,
                              condiciones, bioseguridad, aliado_id, plan, destacado, verificado, verificado_en, estado,
                              motivo_suspension, created_at, updated_at) VALUES
${establecimientos}
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Experiencias
-- -----------------------------------------------------------------------------

INSERT INTO experiencias (id, establecimiento_id, titulo, categoria, resumen, descripcion, precio, unidad_precio, duracion_minutos,
                          capacidad_maxima, edad_minima, dias, hora_inicio, hora_fin, incluye, no_incluye, recomendaciones,
                          imagen, galeria, video_url, promocion, promocion_hasta, activa, destacada, orden, created_at,
                          updated_at) VALUES
${experiencias}
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Solicitudes de visitantes (fechas relativas a este momento)
-- -----------------------------------------------------------------------------

INSERT INTO experiencia_solicitudes (id, establecimiento_id, experiencia_id, nombre, telefono, email, fecha_tentativa, num_personas,
                                     mensaje, acepta_datos, estado, nota_interna, atendida_en, created_at, updated_at) VALUES
${solicitudes}
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Eventos de los últimos 29 días: el k-ésimo de n cae a floor(k * 29 / n) días atrás, a la hora (k * 7) % 24
--    (sin pasar de «hace un minuto»). Solo se cargan para establecimientos que todavía no tienen eventos.
-- -----------------------------------------------------------------------------

INSERT INTO establecimiento_eventos (establecimiento_id, tipo, created_at)
SELECT v.establecimiento_id, v.tipo,
       LEAST(date_trunc('day', now()) - make_interval(days => floor(k * 29.0 / v.n)::int) + make_interval(hours => (k * 7) % 24),
             now() - interval '1 minute')
  FROM (VALUES
${eventos.replaceAll('  (', '    (')}
       ) AS v(establecimiento_id, tipo, n)
 CROSS JOIN LATERAL generate_series(0, v.n - 1) AS k
 WHERE NOT EXISTS (SELECT 1 FROM establecimiento_eventos ev WHERE ev.establecimiento_id = v.establecimiento_id);
`;

  const idsEst = d.establecimientos.map((e) => `  ${q(e.id)}`).join(',\n');
  const idsUsu = d.usuarios.map((u) => `  ${q(u.id)}`).join(',\n');
  const down = `-- =============================================================================
-- Zu-Agroo · Reversión de la migración 0102 · Datos de demostración de Experiencias
-- =============================================================================
-- ARCHIVO GENERADO por «npm run db:sql-experiencias». Borra SOLO lo que insertó la 0102, por id: los ${d.establecimientos.length} establecimientos de
-- demostración (con sus experiencias, solicitudes y eventos, por ON DELETE CASCADE) y los ${d.usuarios.length} anfitriones de
-- demostración. Los establecimientos y usuarios reales no se tocan.
-- =============================================================================

DELETE FROM establecimientos WHERE id IN (
${idsEst}
);

DELETE FROM usuarios_roles WHERE usuario_id IN (
${idsUsu}
);

DELETE FROM usuarios WHERE id IN (
${idsUsu}
);
`;
  return { up, down };
}
