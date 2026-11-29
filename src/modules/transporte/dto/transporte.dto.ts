import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BooleanoQuery } from '../../../common/decorators/booleano-query.decorator.js';
import { PorPaginaMax } from '../../../common/decorators/por-pagina-max.decorator.js';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import {
  ESTADOS_PERFIL_TRANSPORTE,
  ESTADOS_SOLICITUD_FLETE,
  TIPOS_CARGA,
  TIPOS_VEHICULO,
  type EstadoPerfilTransporte,
  type EstadoSolicitudFlete,
  type TipoVehiculo,
} from '../domain/vocabularios.js';

/*
 * DTO de entrada de Transporte. Formas definidas por el contrato (docs/contrato-transporte.md); el front las espeja en
 * `core/models/transporte.ts`. Aquí solo se garantiza la FORMA (tipos y topes de tamaño que protegen al servidor); las
 * reglas con sus mensajes exactos las validan `domain/perfil.ts` y `domain/solicitud.ts`. Con `whitelist: true` todo campo
 * lleva al menos un decorador de class-validator: lo que no esté aquí (`verificado`, `activo`, `slug`, `usuarioId`…) se
 * descarta en silencio aunque un transportador lo envíe.
 */

const vacioEsAusente = ({ value }: { value: unknown }): unknown => (value === '' ? undefined : value);
const recortarSinNul = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replaceAll('\u0000', '').trim() : value;

// ───────────── filtros (query) ─────────────

/** Query de `GET /transporte/transportadores`. Todos opcionales; los vacíos se ignoran. */
export class FiltroDirectorioDto extends PaginacionDto {
  @PorPaginaMax(50, 12)
  override perPage?: number = undefined;

  @ApiPropertyOptional({ format: 'uuid', description: 'Cubre (todo o parte de) este departamento.' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  departamentoId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Cubre este municipio (o todo su departamento).' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  municipioId?: string;

  @ApiPropertyOptional({ enum: TIPOS_VEHICULO })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(TIPOS_VEHICULO, { message: 'Valor no permitido' })
  vehiculo?: TipoVehiculo;

  @ApiPropertyOptional({ description: 'Capacidad mínima del vehículo, en kilos.', minimum: 1, maximum: 60000, example: 1000 })
  @IsOptional()
  @Transform(vacioEsAusente)
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(60_000, { message: 'Máximo 60.000 kg' })
  capacidadMinKg?: number;
}

/** Query de `GET /transportador/solicitudes`. */
export class FiltroSolicitudesFleteDto extends PaginacionDto {
  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD_FLETE })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ESTADOS_SOLICITUD_FLETE, { message: 'Valor no permitido' })
  estado?: EstadoSolicitudFlete;
}

/** Query de `GET /admin/transporte/solicitudes`: suma el transportador. */
export class FiltroSolicitudesFleteAdminDto extends FiltroSolicitudesFleteDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  transportadorId?: string;
}

/** Query de `GET /admin/transporte/transportadores`. */
export class FiltroTransportadoresAdminDto extends PaginacionDto {
  @ApiPropertyOptional({ maxLength: 80, description: 'Busca (sin tildes) en el nombre, el dueño y su correo.' })
  @IsOptional()
  @Transform(recortarSinNul)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  q?: string;

  @ApiPropertyOptional({ enum: ESTADOS_PERFIL_TRANSPORTE })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ESTADOS_PERFIL_TRANSPORTE, { message: 'Valor no permitido' })
  estado?: EstadoPerfilTransporte;

  @ApiPropertyOptional()
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  verificado?: boolean;

  @ApiPropertyOptional()
  @Transform(vacioEsAusente)
  @BooleanoQuery()
  activo?: boolean;
}

// ───────────── cuerpos ─────────────

/** Zona de servicio dentro de `CambiosTransportadorDto.zonas` (la valida `domain/perfil.ts`). */
export class ZonaEntradaDto {
  @ApiProperty({ format: 'uuid' })
  departamentoId: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: '`null` = todo el departamento.' })
  municipioId: string | null;
}

/** Cuerpo de `PUT /transportador/perfil`: reemplazo total (`CambiosTransportador`). */
export class CambiosTransportadorDto {
  @ApiProperty({ minLength: 3, maxLength: 80, example: 'Transportes Agudelo' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(400, { message: 'Máximo 80 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ enum: TIPOS_VEHICULO, nullable: true })
  @IsOptional()
  @IsString({ message: 'Elige un tipo de vehículo de la lista' })
  @MaxLength(40, { message: 'Elige un tipo de vehículo de la lista' })
  vehiculo: string | null;

  @ApiPropertyOptional({ maxLength: 120, example: 'Chevrolet NHR con furgón de estacas' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 120 caracteres' })
  vehiculoDetalle: string;

  @ApiPropertyOptional({ nullable: true, example: 3500, description: 'Kilos, de 50 a 60.000.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número entero' })
  capacidadKg: number | null;

  @ApiPropertyOptional({ nullable: true, example: 'TZK482', description: 'Privada: no sale en el directorio.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Escribe la placa como ABC123' })
  placa: string | null;

  @ApiProperty({ format: 'uuid', description: 'Municipio desde donde sale.' })
  @IsString({ message: 'Elige el municipio desde donde sales' })
  @MaxLength(40, { message: 'Elige el municipio desde donde sales' })
  municipioBaseId: string;

  @ApiProperty({ type: [ZonaEntradaDto], description: 'Departamentos completos o municipios. Máximo 60.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(200, { message: 'Máximo 60 zonas' })
  zonas: ZonaEntradaDto[];

  @ApiPropertyOptional({ nullable: true, example: '+57 314 555 0301' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Escribe un teléfono válido' })
  telefono: string | null;

  @ApiPropertyOptional({ nullable: true, example: '314 555 0301', description: 'Celular colombiano; se guarda como 573…' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Escribe un celular válido' })
  whatsapp: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Enlace http(s) de hasta 500 caracteres.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Máximo 500 caracteres' })
  foto: string | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 1000 caracteres' })
  descripcion: string;
}

/** Cuerpo de `POST /transporte/transportadores/:slug/solicitudes` (`NuevaSolicitudFlete`). */
export class NuevaSolicitudFleteDto {
  @ApiProperty({ minLength: 2, maxLength: 80 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(400, { message: 'Máximo 80 caracteres' })
  nombre: string;

  @ApiProperty({ example: '300 123 4567' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Escribe un teléfono válido' })
  telefono: string;

  @ApiProperty({ format: 'uuid' })
  @IsString({ message: 'Elige el municipio de origen' })
  @MaxLength(40, { message: 'Elige el municipio de origen' })
  origenMunicipioId: string;

  @ApiProperty({ format: 'uuid' })
  @IsString({ message: 'Elige el municipio de destino' })
  @MaxLength(40, { message: 'Elige el municipio de destino' })
  destinoMunicipioId: string;

  @ApiProperty({ example: '2026-12-20', description: 'AAAA-MM-DD, de hoy a un año.' })
  @IsString({ message: 'Usa el formato AAAA-MM-DD' })
  @MaxLength(20, { message: 'Usa el formato AAAA-MM-DD' })
  fecha: string;

  @ApiProperty({ enum: TIPOS_CARGA })
  @IsString({ message: 'Elige el tipo de carga' })
  @MaxLength(40, { message: 'Elige el tipo de carga' })
  tipoCarga: string;

  @ApiPropertyOptional({ nullable: true, example: 1200, description: 'Peso aproximado en kilos (1 a 100.000).' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número entero' })
  pesoKg: number | null;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 1000 caracteres' })
  notas: string;

  @ApiProperty({ description: 'Autoriza el tratamiento de sus datos para que el transportador lo contacte. Debe ser `true`.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  aceptaDatos: boolean;
}

/** Cuerpo de `PATCH /transportador/solicitudes/:id`. Al menos un campo. */
export class CambiosSolicitudFleteDto {
  @ApiPropertyOptional({ enum: ESTADOS_SOLICITUD_FLETE })
  @IsOptional()
  @IsIn(ESTADOS_SOLICITUD_FLETE, { message: 'Valor no permitido' })
  estado?: EstadoSolicitudFlete;

  @ApiPropertyOptional({ maxLength: 500, description: 'Apuntes internos; el visitante nunca los ve.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 500 caracteres' })
  notaInterna?: string;
}

/** Cuerpo de `PATCH /admin/transporte/transportadores/:id`. Al menos un campo. */
export class ControlTransportadorDto {
  @ApiPropertyOptional({ description: 'Verificar exige el perfil completo (`PERFIL_INCOMPLETO`).' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  verificado?: boolean;

  @ApiPropertyOptional({ description: '`false` lo saca del directorio sin borrar nada.' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo?: boolean;
}
