import type { DiaSemana } from '../../../common/types/dominio.js';
import type {
  CategoriaExperiencia,
  EstadoEstablecimiento,
  EstadoSolicitud,
  TipoEstablecimiento,
  UnidadPrecioExperiencia,
} from '../domain/vocabularios.js';

/*
 * Respuestas de Experiencias. Forma definida por el contrato (docs/contrato-experiencias.md); el front las espeja en
 * `core/models/experiencias.ts`. Claves en camelCase. Son clases planas sin decoradores: el plugin de Swagger
 * (nest-cli.json) las documenta con su JSDoc. NO usar `sinNulos()` con ellas: las claves nulas viajan siempre con `null`.
 */

/** Tarjeta del catálogo (`GET /experiencias/establecimientos`). */
export class EstablecimientoResumenDto {
  id: string;
  /** Estable: no cambia si se renombra el establecimiento. */
  slug: string;
  nombre: string;
  tipo: TipoEstablecimiento;
  /** Frase corta para la tarjeta (máx. 160 caracteres). */
  resumen: string;
  imagen: string | null;
  municipioId: string;
  municipio: string;
  departamentoId: string;
  departamento: string;
  /** Categorías distintas de sus experiencias activas, en el orden del vocabulario. */
  categorias: CategoriaExperiencia[];
  /** Precio de referencia más bajo entre sus experiencias activas con precio; `null` si ninguna lo informa. */
  precioDesde: number | null;
  unidadPrecioDesde: UnidadPrecioExperiencia | null;
  numExperiencias: number;
  /** Alguna experiencia activa tiene una promoción vigente. */
  conPromocion: boolean;
  /** Insignia «Destacado»: se deriva de la membresía vigente del dueño (plan con `destacado`); no se edita a mano. */
  destacado: boolean;
  /** Información validada por Zu-Agroo. NO es una certificación oficial. */
  verificado: boolean;
}

/** Tienda del marketplace vinculada al establecimiento. */
export class AliadoVinculadoDto {
  id: string;
  slug: string;
  nombre: string;
  logo: string;
}

export class ExperienciaDto {
  id: string;
  establecimientoId: string;
  titulo: string;
  categoria: CategoriaExperiencia;
  resumen: string;
  descripcion: string;
  /** Precio de referencia en COP por `unidadPrecio`; `null` = consultar. */
  precio: number | null;
  unidadPrecio: UnidadPrecioExperiencia;
  duracionMinutos: number | null;
  capacidadMaxima: number;
  edadMinima: number | null;
  /** En orden canónico (lun…dom), sin repetidos. */
  dias: DiaSemana[];
  /** `HH:MM`, 24 horas. */
  horaInicio: string | null;
  horaFin: string | null;
  incluye: string[];
  noIncluye: string[];
  recomendaciones: string;
  imagen: string | null;
  galeria: string[];
  videoUrl: string | null;
  /** En respuestas públicas es `null` si la promoción ya venció. */
  promocion: string | null;
  /** Último día de la promoción (`AAAA-MM-DD`); `null` = sin vencimiento. */
  promocionHasta: string | null;
  activa: boolean;
  orden: number;
  creadaEn: string;
  actualizadaEn: string;
}

/** Perfil público (`GET /experiencias/establecimientos/:slug`), con sus experiencias activas. */
export class EstablecimientoDto extends EstablecimientoResumenDto {
  descripcion: string;
  direccion: string;
  lat: number | null;
  lng: number | null;
  telefono: string | null;
  /** Solo dígitos con indicativo, p. ej. `573001234567`. */
  whatsapp: string | null;
  sitioWeb: string | null;
  instagram: string | null;
  horarioAtencion: string;
  servicios: string[];
  galeria: string[];
  condiciones: string;
  bioseguridad: string;
  aliado: AliadoVinculadoDto | null;
  verificadoEn: string | null;
  creadoEn: string;
  experiencias: ExperienciaDto[];
}

export class CompletitudDto {
  /** `true` si ya cumple todo lo necesario para publicarse. */
  completo: boolean;
  /** Claves de lo que falta (`resumen`, `descripcion`, `telefono_o_whatsapp`, `condiciones`, `bioseguridad`, `experiencias`). */
  faltantes: string[];
}

export class PropietarioDto {
  id: string;
  nombre: string;
  email: string;
}

/** Vista completa para quien lo administra (dueño o admin): incluye lo no público y todas las experiencias. */
export class EstablecimientoGestionDto extends EstablecimientoResumenDto {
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
  aliado: AliadoVinculadoDto | null;
  verificadoEn: string | null;
  creadoEn: string;
  estado: EstadoEstablecimiento;
  motivoSuspension: string | null;
  /** Correo donde el dueño recibe avisos; no se publica. */
  emailContacto: string | null;
  /** Dueño; `null` si lo creó el admin y aún no tiene. */
  propietario: PropietarioDto | null;
  completitud: CompletitudDto;
  /** Todas, activas o no. */
  experiencias: ExperienciaDto[];
}

/** Fila de la lista del admin. */
export class EstablecimientoAdminDto extends EstablecimientoResumenDto {
  estado: EstadoEstablecimiento;
  motivoSuspension: string | null;
  propietario: PropietarioDto | null;
  /** Nombre del plan de la membresía vigente del dueño; `null` si no tiene (o si no tiene dueño). */
  planVigente: string | null;
  solicitudesNuevas: number;
  creadoEn: string;
}

export class SolicitudDto {
  id: string;
  establecimientoId: string;
  /** Nombre del establecimiento (útil en la bandeja del admin). */
  establecimiento: string;
  experienciaId: string | null;
  /** Título de la experiencia consultada; `null` si fue una consulta general o ya no existe. */
  experiencia: string | null;
  nombre: string;
  telefono: string;
  email: string | null;
  fechaTentativa: string | null;
  numPersonas: number;
  mensaje: string;
  estado: EstadoSolicitud;
  /** Apuntes internos; el visitante nunca los ve. */
  notaInterna: string;
  creadaEn: string;
  atendidaEn: string | null;
}

/** Cifras del panel del dueño (últimos 30 días corridos, salvo `solicitudesNuevas`). */
export class ResumenAnfitrionDto {
  estado: EstadoEstablecimiento;
  motivoSuspension: string | null;
  vistas30d: number;
  whatsapp30d: number;
  telefono30d: number;
  solicitudes30d: number;
  /** Sin importar la fecha: las que siguen en estado `nueva`. */
  solicitudesNuevas: number;
  experienciasActivas: number;
  completitud: CompletitudDto;
}
