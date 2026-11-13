import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { BooleanoQuery } from '../../../common/decorators/booleano-query.decorator.js';
import { PorPaginaMax } from '../../../common/decorators/por-pagina-max.decorator.js';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import { DIAS_SEMANA, type DiaSemana } from '../../../common/types/dominio.js';
import {
  CATEGORIAS_EXPERIENCIA,
  ESTADOS_DESTINO_ADMIN,
  ESTADOS_ESTABLECIMIENTO,
  ESTADOS_SOLICITUD,
  EVENTOS_ESTABLECIMIENTO,
  ORDENES_CATALOGO,
  PLANES_ESTABLECIMIENTO,
  TIPOS_ESTABLECIMIENTO,
  UNIDADES_PRECIO_EXPERIENCIA,
  type CategoriaExperiencia,
  type EstadoDestinoAdmin,
  type EstadoEstablecimiento,
  type EstadoSolicitud,
  type EventoEstablecimiento,
  type OrdenCatalogo,
  type PlanEstablecimiento,
  type TipoEstablecimiento,
  type UnidadPrecioExperiencia,
} from '../domain/vocabularios.js';

/*
 * DTO de entrada de Experiencias. Formas definidas por el contrato (docs/contrato-experiencias.md); el front las espeja en
 * `core/models/experiencias.ts`. Aquí solo se garantiza la FORMA (tipos, vocabularios y topes de tamaño que protegen al
 * servidor); las reglas de negocio con sus mensajes exactos las validan `domain/establecimiento.ts`, `domain/experiencia.ts`
 * y `domain/solicitud.ts`. Con `whitelist: true` TODO campo debe llevar al menos un decorador de class-validator o se
 * descarta en silencio: así se ignoran `estado`, `plan`, `verificado`, `destacado`, `usuarioId`… aunque un dueño los envíe.
 */

const vacioEsAusente = ({ value }: { value: unknown }): unknown => (value === '' ? undefined : value);
/** Quita los bytes NUL (U+0000), que PostgreSQL no acepta en un texto, y recorta los espacios. */
const recortarSinNul = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replaceAll('\u0000', '').trim() : value;

// ───────────── filtros (query) ─────────────

/** Query de `GET /experiencias/establecimientos`. Todos opcionales; los vacíos se ignoran. */
export class FiltroCatalogoDto extends PaginacionDto {
  @PorPaginaMax(50, 12)
  override perPage?: number = undefined;

  @ApiPropertyOptional({
    maxLength: 80,
    description:
      'Busca (sin tildes ni mayúsculas) en nombre, resumen, municipio, departamento y títulos de experiencias.',
  })
  @IsOptional()
  @Transform(recortarSinNul)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  q?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Departamento del catálogo (`GET /departamentos`).' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  departamentoId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Municipio del catálogo (`GET /municipios`).' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  municipioId?: string;

  @ApiPropertyOptional({ enum: TIPOS_ESTABLECIMIENTO })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(TIPOS_ESTABLECIMIENTO, { message: 'Valor no permitido' })
  tipo?: TipoEstablecimiento;

  @ApiPropertyOptional({
    enum: CATEGORIAS_EXPERIENCIA,
    description: 'Establecimientos con al menos una experiencia activa de esta categoría.',
  })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(CATEGORIAS_EXPERIENCIA, { message: 'Valor no permitido' })
  categoria?: CategoriaExperiencia;

  @ApiPropertyOptional({ description: 'Solo destacados (`true`).' })
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  destacado?: boolean;

  @ApiPropertyOptional({ enum: ORDENES_CATALOGO, default: 'relevancia' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ORDENES_CATALOGO, { message: 'Valor no permitido' })
  orden?: OrdenCatalogo;
}

/** Query de `GET /admin/experiencias/establecimientos`. */
export class FiltroEstablecimientosAdminDto extends PaginacionDto {
  @ApiPropertyOptional({ description: 'Busca en nombre, municipio, departamento, dueño (nombre y correo) y teléfono.' })
  @IsOptional()
  @Transform(recortarSinNul)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;

  @ApiPropertyOptional({ enum: ESTADOS_ESTABLECIMIENTO })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ESTADOS_ESTABLECIMIENTO, { message: 'Valor no permitido' })
  estado?: EstadoEstablecimiento;

  @ApiPropertyOptional({ enum: TIPOS_ESTABLECIMIENTO })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(TIPOS_ESTABLECIMIENTO, { message: 'Valor no permitido' })
  tipo?: TipoEstablecimiento;

  @ApiPropertyOptional({ enum: PLANES_ESTABLECIMIENTO })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(PLANES_ESTABLECIMIENTO, { message: 'Valor no permitido' })
  plan?: PlanEstablecimiento;

  @ApiPropertyOptional()
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  verificado?: boolean;

  @ApiPropertyOptional()
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  destacado?: boolean;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  departamentoId?: string;

  @ApiPropertyOptional({ description: 'Solo los que aún no tienen dueño (`true`).' })
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  sinPropietario?: boolean;
}

/** Query de `GET /anfitrion/solicitudes`. */
export class FiltroSolicitudesDto extends PaginacionDto {
  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ESTADOS_SOLICITUD, { message: 'Valor no permitido' })
  estado?: EstadoSolicitud;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  experienciaId?: string;
}

/** Query de `GET /admin/experiencias/solicitudes`: suma el establecimiento. */
export class FiltroSolicitudesAdminDto extends FiltroSolicitudesDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  establecimientoId?: string;
}

// ───────────── cuerpos ─────────────

/** Cuerpo de `PUT /anfitrion/establecimiento` y de `POST`/`PUT /admin/experiencias/establecimientos`: reemplazo total (`CambiosEstablecimiento`). */
export class CambiosEstablecimientoDto {
  @ApiProperty({ minLength: 3, maxLength: 80, example: 'Finca cafetera La Aurora' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(400, { message: 'Máximo 80 caracteres' })
  nombre: string;

  @ApiProperty({ enum: TIPOS_ESTABLECIMIENTO })
  @IsIn(TIPOS_ESTABLECIMIENTO, { message: 'Elige un tipo de establecimiento' })
  tipo: TipoEstablecimiento;

  @ApiProperty({ maxLength: 160, description: 'Frase corta para la tarjeta del catálogo (obligatoria para publicar).' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 160 caracteres' })
  resumen: string;

  @ApiProperty({ maxLength: 2000, description: 'Al menos 40 caracteres para publicar.' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10000, { message: 'Máximo 2000 caracteres' })
  descripcion: string;

  @ApiProperty({ format: 'uuid', description: 'Municipio del catálogo (`GET /municipios`).' })
  @IsString({ message: 'Elige un municipio' })
  @MaxLength(40, { message: 'Elige un municipio' })
  municipioId: string;

  @ApiProperty({ maxLength: 160, description: 'Vereda, finca o punto de referencia.' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 160 caracteres' })
  direccion: string;

  @ApiPropertyOptional({ nullable: true, description: 'De -90 a 90; va junto con `lng`.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  lat: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'De -180 a 180; va junto con `lat`.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  lng: number | null;

  @ApiPropertyOptional({ nullable: true, example: '607 555 0100' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Escribe un teléfono válido' })
  telefono: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: '573001234567',
    description: 'Celular colombiano; se guarda solo con dígitos (`573…`).',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Escribe un celular válido' })
  whatsapp: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Donde el dueño recibe avisos; no se publica.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(400, { message: 'Máximo 120 caracteres' })
  emailContacto: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 200 caracteres' })
  sitioWeb: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Usuario, con o sin @.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Máximo 30 caracteres' })
  instagram: string | null;

  @ApiProperty({ maxLength: 120 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 120 caracteres' })
  horarioAtencion: string;

  @ApiProperty({ type: [String], description: 'Hasta 12 comodidades de 2 a 40 caracteres.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 12 servicios' })
  @IsString({ each: true, message: 'Debe ser texto' })
  servicios: string[];

  @ApiPropertyOptional({ nullable: true, description: 'URL de la foto principal (http o https).' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 500 caracteres' })
  imagen: string | null;

  @ApiProperty({ type: [String], description: 'Hasta 12 URLs de fotos.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 12 fotos' })
  @IsString({ each: true, message: 'Debe ser texto' })
  galeria: string[];

  @ApiProperty({
    maxLength: 2000,
    description: 'Precios, condiciones, restricciones y responsabilidades (mínimo 20 caracteres para publicar).',
  })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10000, { message: 'Máximo 2000 caracteres' })
  condiciones: string;

  @ApiProperty({
    maxLength: 1000,
    description: 'Zonas autorizadas y protocolos de bioseguridad (obligatorio en fincas productivas).',
  })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 1000 caracteres' })
  bioseguridad: string;
}

/** Cuerpo de `POST`/`PUT /anfitrion/experiencias`: reemplazo total (`CambiosExperiencia`). */
export class CambiosExperienciaDto {
  @ApiProperty({ minLength: 3, maxLength: 100, example: 'Cabalgata por el cañón del río' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 100 caracteres' })
  titulo: string;

  @ApiProperty({ enum: CATEGORIAS_EXPERIENCIA })
  @IsIn(CATEGORIAS_EXPERIENCIA, { message: 'Elige un tipo de experiencia' })
  categoria: CategoriaExperiencia;

  @ApiProperty({ maxLength: 200 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 200 caracteres' })
  resumen: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10000, { message: 'Máximo 2000 caracteres' })
  descripcion: string;

  @ApiPropertyOptional({
    nullable: true,
    example: 90000,
    description: 'COP enteros, de 0 a 50.000.000; `null` = consultar.',
  })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número entero' })
  precio: number | null;

  @ApiProperty({ enum: UNIDADES_PRECIO_EXPERIENCIA })
  @IsIn(UNIDADES_PRECIO_EXPERIENCIA, { message: 'Valor no permitido' })
  unidadPrecio: UnidadPrecioExperiencia;

  @ApiPropertyOptional({ nullable: true, example: 120, description: 'Minutos, de 15 a 2880.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número entero' })
  duracionMinutos: number | null;

  @ApiProperty({ example: 12, description: 'De 1 a 500 personas.' })
  @IsNumber({}, { message: 'Debe ser un número entero' })
  capacidadMaxima: number;

  @ApiPropertyOptional({ nullable: true, description: 'De 0 a 99 años.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número entero' })
  edadMinima: number | null;

  @ApiProperty({ enum: DIAS_SEMANA, isArray: true, description: 'El servidor quita repetidos y los ordena.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(14, { message: 'Máximo 7 días' })
  @IsString({ each: true, message: 'Valor no permitido' })
  dias: DiaSemana[];

  @ApiPropertyOptional({ nullable: true, example: '08:00', description: 'HH:MM de 24 horas; va junto con `horaFin`.' })
  @IsOptional()
  @IsString({ message: 'Usa el formato HH:MM' })
  @MaxLength(10, { message: 'Usa el formato HH:MM' })
  horaInicio: string | null;

  @ApiPropertyOptional({ nullable: true, example: '17:00' })
  @IsOptional()
  @IsString({ message: 'Usa el formato HH:MM' })
  @MaxLength(10, { message: 'Usa el formato HH:MM' })
  horaFin: string | null;

  @ApiProperty({ type: [String], description: 'Servicios incluidos (hasta 15).' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 15 elementos' })
  @IsString({ each: true, message: 'Debe ser texto' })
  incluye: string[];

  @ApiProperty({ type: [String], description: 'Lo que no incluye (hasta 15).' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 15 elementos' })
  @IsString({ each: true, message: 'Debe ser texto' })
  noIncluye: string[];

  @ApiProperty({ maxLength: 1000 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 1000 caracteres' })
  recomendaciones: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 500 caracteres' })
  imagen: string | null;

  @ApiProperty({ type: [String], description: 'Hasta 8 URLs de fotos.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 8 fotos' })
  @IsString({ each: true, message: 'Debe ser texto' })
  galeria: string[];

  @ApiPropertyOptional({ nullable: true, description: 'URL https de un video.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 300 caracteres' })
  videoUrl: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 140 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 140 caracteres' })
  promocion: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: '2026-12-31',
    description: 'Último día de la promoción (AAAA-MM-DD).',
  })
  @IsOptional()
  @IsString({ message: 'Usa el formato AAAA-MM-DD' })
  @MaxLength(20, { message: 'Usa el formato AAAA-MM-DD' })
  promocionHasta: string | null;

  @ApiProperty({ description: 'Visible en el catálogo.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activa: boolean;
}

/** Cuerpo de `POST`/`PUT /admin/experiencias/...experiencias`: suma `destacada` (solo el admin la cambia). */
export class CambiosExperienciaAdminDto extends CambiosExperienciaDto {
  @ApiProperty({ description: 'Destacada en el perfil del establecimiento.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  destacada: boolean;
}

/** Cuerpo de `PATCH /anfitrion/experiencias/:id`. */
export class ActivarExperienciaDto {
  @ApiProperty({ description: 'Mostrar (`true`) u ocultar (`false`) la experiencia del catálogo.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activa: boolean;
}

/** Cuerpo de `PATCH /admin/experiencias/establecimientos/:id` (`ControlEstablecimiento`). Al menos un campo. */
export class ControlEstablecimientoDto {
  @ApiPropertyOptional({
    enum: ESTADOS_DESTINO_ADMIN,
    description: '`publicado` exige perfil completo (`PERFIL_INCOMPLETO`); `suspendido` exige `motivo`.',
  })
  @IsOptional()
  @IsIn(ESTADOS_DESTINO_ADMIN, { message: 'Valor no permitido' })
  estado?: EstadoDestinoAdmin;

  @ApiPropertyOptional({ minLength: 5, maxLength: 300, description: 'Motivo de la suspensión.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 300 caracteres' })
  motivo?: string;

  @ApiPropertyOptional({ description: 'Información validada por Zu-Agroo (no es una certificación oficial).' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  verificado?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  destacado?: boolean;

  @ApiPropertyOptional({ enum: PLANES_ESTABLECIMIENTO })
  @IsOptional()
  @IsIn(PLANES_ESTABLECIMIENTO, { message: 'Valor no permitido' })
  plan?: PlanEstablecimiento;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Tienda aprobada del marketplace; `null` la desvincula.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Identificador no válido' })
  aliadoId?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Dueño: un usuario activo con rol `anfitrion` sin otro establecimiento; `null` lo suelta.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Identificador no válido' })
  usuarioId?: string | null;
}

/** Cuerpo de `POST /experiencias/establecimientos/:slug/solicitudes` (`NuevaSolicitud`). */
export class NuevaSolicitudDto {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(400, { message: 'Máximo 80 caracteres' })
  nombre: string;

  @ApiProperty({ example: '300 123 4567' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Escribe un teléfono válido' })
  telefono: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(400, { message: 'Máximo 120 caracteres' })
  email: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-20', description: 'AAAA-MM-DD, no anterior a hoy.' })
  @IsOptional()
  @IsString({ message: 'Usa el formato AAAA-MM-DD' })
  @MaxLength(20, { message: 'Usa el formato AAAA-MM-DD' })
  fechaTentativa: string | null;

  @ApiProperty({ example: 4, description: 'De 1 a 500.' })
  @IsNumber({}, { message: 'Debe ser un número entero' })
  numPersonas: number;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 1000 caracteres' })
  mensaje: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Experiencia consultada (activa y de ese establecimiento).',
  })
  @IsOptional()
  @IsString({ message: 'Identificador no válido' })
  @MaxLength(40, { message: 'Identificador no válido' })
  experienciaId: string | null;

  @ApiProperty({
    description: 'Autoriza el tratamiento de sus datos para que el establecimiento lo contacte. Debe ser `true`.',
  })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  aceptaDatos: boolean;
}

/** Cuerpo de `PATCH …/solicitudes/:id`. Al menos un campo. */
export class CambiosSolicitudDto {
  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD })
  @IsOptional()
  @IsIn(ESTADOS_SOLICITUD, { message: 'Valor no permitido' })
  estado?: EstadoSolicitud;

  @ApiPropertyOptional({ maxLength: 500, description: 'Apuntes internos; el visitante nunca los ve.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 500 caracteres' })
  notaInterna?: string;
}

/** Cuerpo de `POST /experiencias/establecimientos/:slug/eventos`. */
export class RegistrarEventoDto {
  @ApiProperty({
    enum: EVENTOS_ESTABLECIMIENTO,
    description: 'Se abrió el perfil (`vista`) o se pulsó un canal (`whatsapp`, `telefono`).',
  })
  @IsIn(EVENTOS_ESTABLECIMIENTO, { message: 'Valor no permitido' })
  tipo: EventoEstablecimiento;
}
