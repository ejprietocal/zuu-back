/**
 * Datos de prueba de Experiencias para las e2e. Cada archivo e2e tiene su propia base desechable con el juego sembrado
 * (`sembrar(pool, 4)`): municipios Medellín, Rionegro, Bucaramanga…; usuarios de demostración; seis tiendas aprobadas y
 * una pendiente (campo-verde). Reutiliza los ayudantes de usuarios de `helpers/profesionales.ts`.
 */
import { consultar, type Sql } from './profesionales.js';

export { cambiarRol, consultar, crearUsuario, idDeMunicipio, idDeUsuario, type Sql } from './profesionales.js';

export interface DatosEstablecimiento {
  nombre: string;
  slug?: string;
  tipo?: string;
  estado?: 'pendiente' | 'publicado' | 'suspendido';
  motivo?: string | null;
  plan?: string;
  destacado?: boolean;
  verificado?: boolean;
  /** Nombre del municipio (del juego pequeño). */
  municipio?: string;
  usuarioId?: string | null;
  /** Slug de una tienda de la demostración para vincularla. */
  aliado?: string | null;
  resumen?: string;
  descripcion?: string;
  condiciones?: string;
  bioseguridad?: string;
  telefono?: string | null;
  whatsapp?: string | null;
  diasAtras?: number;
}

/** Inserta un establecimiento. Por defecto COMPLETO (lo que se puede publicar) y en `publicado`. */
export async function crearEstablecimiento(pool: Sql, d: DatosEstablecimiento): Promise<string> {
  const slug =
    d.slug ??
    d.nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  const estado = d.estado ?? 'publicado';
  const verificado = d.verificado ?? false;
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO establecimientos (usuario_id, slug, nombre, tipo, resumen, descripcion, municipio_id, direccion, telefono, whatsapp,
                                   condiciones, bioseguridad, aliado_id, plan, destacado, verificado, verificado_en, estado,
                                   motivo_suspension, created_at)
     SELECT $1::uuid, $2, $3, $4, $5, $6, m.id, 'Vereda La Palma', $7, $8, $9, $10, a.id, $11, $12, $13,
            CASE WHEN $13::boolean THEN now() END, $14, $15, now() - make_interval(days => $16::int)
       FROM municipios m LEFT JOIN aliados a ON a.slug = $17::text
      WHERE m.nombre = $18
     RETURNING id`,
    [
      d.usuarioId ?? null,
      slug,
      d.nombre,
      d.tipo ?? 'finca_productiva',
      d.resumen ?? `Resumen de ${d.nombre}.`,
      d.descripcion ??
        `${d.nombre} es un establecimiento rural con una larga tradición de recibir visitantes en el campo.`,
      d.telefono === undefined ? '607 555 0100' : d.telefono,
      d.whatsapp === undefined ? null : d.whatsapp,
      d.condiciones ?? 'Precios por persona; se cancela con 24 horas de anticipación y no hay reembolso el mismo día.',
      d.bioseguridad ?? 'Solo se ingresa a las zonas señalizadas, con calzado limpio.',
      d.plan ?? 'gratis',
      d.destacado ?? false,
      verificado,
      estado,
      estado === 'suspendido' ? (d.motivo ?? 'Fotos que no corresponden al lugar') : null,
      d.diasAtras ?? 0,
      d.aliado ?? null,
      d.municipio ?? 'Rionegro',
    ],
  );
  return id;
}

export interface DatosExperiencia {
  titulo: string;
  categoria?: string;
  precio?: number | null;
  unidadPrecio?: string;
  activa?: boolean;
  destacada?: boolean;
  orden?: number;
  promocion?: string | null;
  /** `AAAA-MM-DD`. */
  promocionHasta?: string | null;
  capacidadMaxima?: number;
}

export async function crearExperiencia(pool: Sql, establecimientoId: string, d: DatosExperiencia): Promise<string> {
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO experiencias (establecimiento_id, titulo, categoria, resumen, descripcion, precio, unidad_precio, capacidad_maxima,
                               dias, hora_inicio, hora_fin, incluye, promocion, promocion_hasta, activa, destacada, orden)
     VALUES ($1, $2, $3, 'Resumen de la experiencia.', 'Descripción de la experiencia.', $4, $5, $6,
             ARRAY['sab', 'dom'], '08:00', '10:00', ARRAY['Guía'], $7, $8::date, $9, $10, $11)
     RETURNING id`,
    [
      establecimientoId,
      d.titulo,
      d.categoria ?? 'recorrido_finca',
      d.precio === undefined ? 50_000 : d.precio,
      d.unidadPrecio ?? 'persona',
      d.capacidadMaxima ?? 10,
      d.promocion ?? null,
      d.promocionHasta ?? null,
      d.activa ?? true,
      d.destacada ?? false,
      d.orden ?? 0,
    ],
  );
  return id;
}

export async function crearSolicitud(
  pool: Sql,
  d: {
    establecimientoId: string;
    experienciaId?: string | null;
    nombre?: string;
    estado?: 'nueva' | 'atendida' | 'descartada';
    diasAtras?: number;
    mensaje?: string;
  },
): Promise<string> {
  const [{ id }] = await consultar<{ id: string }>(
    pool,
    `INSERT INTO experiencia_solicitudes (establecimiento_id, experiencia_id, nombre, telefono, num_personas, mensaje, acepta_datos,
                                          estado, atendida_en, created_at)
     VALUES ($1, $2, $3, '300 123 4567', 3, $4, true, $5, CASE WHEN $5 <> 'nueva' THEN now() END, now() - make_interval(days => $6::int))
     RETURNING id`,
    [
      d.establecimientoId,
      d.experienciaId ?? null,
      d.nombre ?? 'Visitante',
      d.mensaje ?? '',
      d.estado ?? 'nueva',
      d.diasAtras ?? 0,
    ],
  );
  return id;
}

export async function crearEvento(
  pool: Sql,
  d: { establecimientoId: string; tipo: 'vista' | 'whatsapp' | 'telefono'; diasAtras?: number },
): Promise<void> {
  await pool.query(
    `INSERT INTO establecimiento_eventos (establecimiento_id, tipo, created_at) VALUES ($1, $2, now() - make_interval(days => $3::int))`,
    [d.establecimientoId, d.tipo, d.diasAtras ?? 0],
  );
}

/** Cuerpo válido de `CambiosEstablecimiento` (PUT del dueño; POST/PUT del admin). */
export const cuerpoEstablecimiento = (
  municipioId: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  nombre: 'Finca cafetera La Aurora',
  tipo: 'finca_productiva',
  resumen: 'Café de altura con recorrido guiado.',
  descripcion: 'Una finca cafetera familiar con más de 40 años de tradición en el campo colombiano.',
  municipioId,
  direccion: 'Vereda El Carmen, km 4',
  lat: 6.15,
  lng: -75.37,
  telefono: '607 555 0100',
  whatsapp: '300 123 4567',
  emailContacto: 'aurora@correo.co',
  sitioWeb: 'https://aurora.co',
  instagram: '@finca.aurora',
  horarioAtencion: 'Todos los días, 8:00 a. m. a 5:00 p. m.',
  servicios: ['Parqueadero', 'Baños'],
  imagen: 'https://aurora.co/portada.jpg',
  galeria: ['https://aurora.co/1.jpg'],
  condiciones: 'Precios por persona; se cancela con 24 horas de anticipación.',
  bioseguridad: 'Solo se ingresa a las zonas señalizadas, con calzado desinfectado.',
  ...extra,
});

/** Cuerpo válido de `CambiosExperiencia` (el admin le suma `destacada`). */
export const cuerpoExperiencia = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  titulo: 'Cabalgata por el cañón del río',
  categoria: 'cabalgata',
  resumen: 'Dos horas a caballo entre cafetales.',
  descripcion: 'Recorrido guiado a caballo por senderos veredales, con parada en un mirador.',
  precio: 90_000,
  unidadPrecio: 'persona',
  duracionMinutos: 120,
  capacidadMaxima: 12,
  edadMinima: 8,
  dias: ['sab', 'dom'],
  horaInicio: '08:00',
  horaFin: '10:00',
  incluye: ['Guía', 'Refrigerio'],
  noIncluye: ['Transporte'],
  recomendaciones: 'Usar ropa cómoda y zapatos cerrados.',
  imagen: 'https://aurora.co/cabalgata.jpg',
  galeria: ['https://aurora.co/c1.jpg'],
  videoUrl: 'https://youtu.be/abc123',
  promocion: null,
  promocionHasta: null,
  activa: true,
  ...extra,
});

/** Cuerpo válido de `NuevaSolicitud`. */
export const cuerpoSolicitud = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  nombre: 'Marcela Quintero',
  telefono: '300 123 4567',
  email: 'marcela@correo.co',
  fechaTentativa: null,
  numPersonas: 4,
  mensaje: '¿Tienen disponibilidad para el puente festivo?',
  experienciaId: null,
  aceptaDatos: true,
  ...extra,
});

/** Día `AAAA-MM-DD` desplazado `dias` días respecto de hoy (hora de Colombia). */
export function diaRelativo(dias: number): string {
  const ahora = new Date(Date.now() + dias * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}
