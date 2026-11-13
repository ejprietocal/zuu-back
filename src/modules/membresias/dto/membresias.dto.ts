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
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import {
  ACCIONES_MEMBRESIA,
  ESTADOS_MEMBRESIA,
  METODOS_PAGO,
  ROLES_CON_MEMBRESIA,
  type AccionMembresia,
  type EstadoMembresia,
  type RolConMembresia,
} from '../domain/vocabularios.js';

/*
 * DTO de entrada de Membresías. Formas definidas por el contrato (docs/contrato-membresias.md); el front las espeja en
 * `core/models/membresias.ts`. Aquí solo se garantiza la FORMA (tipos, vocabularios y topes de tamaño que protegen al
 * servidor); las reglas de negocio con sus mensajes exactos las validan `domain/planes.ts`, `domain/pagos.ts`,
 * `domain/config.ts` y `domain/acciones.ts`. Con `whitelist: true` TODO campo debe llevar al menos un decorador de
 * class-validator o se descarta en silencio.
 */

const vacioEsAusente = ({ value }: { value: unknown }): unknown => (value === '' ? undefined : value);
/** Quita los bytes NUL (U+0000), que PostgreSQL no acepta en un texto, y recorta los espacios. */
const recortarSinNul = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replaceAll('\u0000', '').trim() : value;

// ───────────── query ─────────────

/** Query de `GET /membresias/planes`. */
export class FiltroPlanesPublicosDto {
  @ApiPropertyOptional({ enum: ROLES_CON_MEMBRESIA, description: 'Solo los planes que incluyen este rol.' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ROLES_CON_MEMBRESIA, { message: 'Valor no permitido' })
  rol?: RolConMembresia;
}

/** Query de `GET /admin/membresias`. Todos opcionales; los vacíos se ignoran. */
export class FiltroMembresiasAdminDto extends PaginacionDto {
  @ApiPropertyOptional({
    enum: ESTADOS_MEMBRESIA,
    description: 'Estado ya resuelto: `vencida` = activa cuya vigencia terminó.',
  })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ESTADOS_MEMBRESIA, { message: 'Valor no permitido' })
  estado?: EstadoMembresia;

  @ApiPropertyOptional({ enum: ROLES_CON_MEMBRESIA })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ROLES_CON_MEMBRESIA, { message: 'Valor no permitido' })
  rol?: RolConMembresia;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  planId?: string;

  @ApiPropertyOptional({ maxLength: 80, description: 'Busca en nombre y correo del usuario y en el de su negocio.' })
  @IsOptional()
  @Transform(recortarSinNul)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  q?: string;

  @ApiPropertyOptional({ description: 'Solo activas que vencen en los próximos 30 días.' })
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  porVencer?: boolean;
}

/** Query de `GET /admin/reportes/membresias`. Meses `AAAA-MM` (inclusivos); sin valores = los últimos 12 meses. */
export class FiltroReporteMembresiasDto {
  @ApiPropertyOptional({ example: '2026-01', description: 'Mes inicial `AAAA-MM`.' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(7, { message: 'Usa el formato AAAA-MM' })
  desde?: string;

  @ApiPropertyOptional({ example: '2026-11', description: 'Mes final `AAAA-MM`.' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(7, { message: 'Usa el formato AAAA-MM' })
  hasta?: string;
}

// ───────────── cuerpos del usuario ─────────────

/** `POST /membresias/solicitudes`. */
export class SolicitarMembresiaDto {
  @ApiProperty({ format: 'uuid', description: 'Plan activo que incluya tu rol (`GET /membresias/planes`).' })
  @IsUUID('all', { message: 'Identificador no válido' })
  planId: string;

  @ApiPropertyOptional({ maxLength: 300, description: 'Cuéntale al equipo de Zu-Agroo lo que necesites.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 300 caracteres' })
  mensaje?: string;
}

// ───────────── cuerpos del admin ─────────────

/** `POST`/`PUT /admin/membresias/planes`: reemplazo total de los campos editables de un plan. */
export class CambiosPlanDto {
  @ApiProperty({ minLength: 2, maxLength: 40 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Máximo 40 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ maxLength: 300, default: '' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 300 caracteres' })
  descripcion: string;

  @ApiProperty({ description: 'COP por mes, entero, dentro del rango de la configuración (19.900 a 39.900 por defecto).' })
  @IsNumber({}, { message: 'Debe ser un número' })
  precioMensual: number;

  @ApiProperty({ enum: ROLES_CON_MEMBRESIA, isArray: true, description: 'Roles que pueden solicitarlo (al menos uno).' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(8, { message: 'Demasiados elementos' })
  @IsString({ each: true, message: 'Debe ser texto' })
  roles: string[];

  @ApiProperty({ minimum: 0, maximum: 100, description: 'Mayor = sale antes en los listados.' })
  @IsNumber({}, { message: 'Debe ser un número' })
  prioridad: number;

  @ApiProperty({ description: 'Muestra la insignia «Destacado» y entra a las zonas destacadas.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  destacado: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Publicaciones activas a la vez; `null` = sin límite.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  limitePublicaciones: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Fotos de galería; `null` = sin límite propio.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  limiteFotos: number | null;

  @ApiProperty()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  permiteVideo: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  orden: number;
}

/** `PATCH /admin/membresias/planes/:id`. */
export class ActivarPlanDto {
  @ApiProperty({ description: 'Un plan inactivo no se puede solicitar; lo ya aprobado sigue vigente.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo: boolean;
}

/** `PUT /admin/membresias/config`. */
export class CambiosConfigDto {
  @ApiProperty({ example: 19900 })
  @IsNumber({}, { message: 'Debe ser un número' })
  precioMinimo: number;

  @ApiProperty({ example: 39900 })
  @IsNumber({}, { message: 'Debe ser un número' })
  precioMaximo: number;

  @ApiProperty({ description: 'Sin membresía activa no hay exposición (visibilidad, prioridad, insignia ni límites).' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  exigirMembresia: boolean;
}

/**
 * `PATCH /admin/membresias/:id`. `aprobar` exige `meses`, `metodo` y `monto`; `rechazar` y `cancelar`, `motivo`. Los campos
 * que no corresponden a la acción se ignoran. Las reglas por acción las valida el dominio.
 */
export class AccionMembresiaDto {
  @ApiProperty({ enum: ACCIONES_MEMBRESIA })
  @IsIn(ACCIONES_MEMBRESIA, { message: 'Valor no permitido' })
  accion: AccionMembresia;

  @ApiPropertyOptional({ minimum: 1, maximum: 24, description: 'Solo `aprobar`.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  meses?: number;

  @ApiPropertyOptional({ enum: METODOS_PAGO, description: 'Solo `aprobar`.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Valor no permitido' })
  metodo?: string;

  @ApiPropertyOptional({ description: 'Solo `aprobar`. COP ≥ 0; con `cortesia` debe ser 0.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  monto?: number;

  @ApiPropertyOptional({ maxLength: 80, description: 'Solo `aprobar`.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 80 caracteres' })
  referencia?: string;

  @ApiPropertyOptional({ example: '2026-11-12', description: 'Solo `aprobar`. Día del pago; por defecto hoy.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10, { message: 'Usa el formato AAAA-MM-DD' })
  pagadoEn?: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Solo `aprobar`. Nota interna.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 500 caracteres' })
  nota?: string;

  @ApiPropertyOptional({ minLength: 5, maxLength: 300, description: 'Solo `rechazar` y `cancelar`.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 300 caracteres' })
  motivo?: string;
}

/** `POST /admin/membresias`: asignación directa (aliados fundadores, cortesías); queda activa sin pasar por solicitud. */
export class AsignarMembresiaDto {
  @ApiProperty({ format: 'uuid', description: 'Usuario con uno de los 4 roles con oferta.' })
  @IsUUID('all', { message: 'Identificador no válido' })
  usuarioId: string;

  @ApiProperty({ format: 'uuid', description: 'Plan que incluya el rol del usuario (puede estar inactivo).' })
  @IsUUID('all', { message: 'Identificador no válido' })
  planId: string;

  @ApiProperty({ minimum: 1, maximum: 24 })
  @IsNumber({}, { message: 'Debe ser un número' })
  meses: number;

  @ApiProperty({ enum: METODOS_PAGO })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Valor no permitido' })
  metodo: string;

  @ApiProperty({ description: 'COP ≥ 0; con `cortesia` debe ser 0.' })
  @IsNumber({}, { message: 'Debe ser un número' })
  monto: number;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 80 caracteres' })
  referencia?: string;

  @ApiPropertyOptional({ example: '2026-11-12', description: 'Día del pago; por defecto hoy.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10, { message: 'Usa el formato AAAA-MM-DD' })
  pagadoEn?: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Nota interna.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 500 caracteres' })
  nota?: string;
}

/** `POST /admin/membresias/:id/pagos`: renovación; extiende la vigencia. */
export class NuevoPagoDto {
  @ApiProperty({ minimum: 1, maximum: 24 })
  @IsNumber({}, { message: 'Debe ser un número' })
  meses: number;

  @ApiProperty({ enum: METODOS_PAGO })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Valor no permitido' })
  metodo: string;

  @ApiProperty({ description: 'COP ≥ 0; con `cortesia` debe ser 0.' })
  @IsNumber({}, { message: 'Debe ser un número' })
  monto: number;

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 80 caracteres' })
  referencia?: string;

  @ApiPropertyOptional({ example: '2026-11-12', description: 'Día del pago; por defecto hoy.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10, { message: 'Usa el formato AAAA-MM-DD' })
  pagadoEn?: string;
}
