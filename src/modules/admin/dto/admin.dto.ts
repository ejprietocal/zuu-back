import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BooleanoQuery } from '../../../common/decorators/booleano-query.decorator.js';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import {
  ALCANCES_COMISION,
  ORIGENES_PEDIDO,
  type AlcanceComision,
  type OrigenPedido,
} from '../../../common/types/dominio.js';
import { ROLES, type Rol } from '../../../common/types/rol.js';

export const TIPOS_REPORTE = ['ventas', 'comisiones', 'usuarios', 'aliados'] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];

export class FiltroUsuariosAdminDto extends PaginacionDto {
  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES, { message: 'Rol no permitido' })
  rol?: Rol;

  @ApiPropertyOptional({ description: 'Solo activos (`true`) o solo desactivados (`false`).' })
  @BooleanoQuery()
  activo?: boolean;

  @ApiPropertyOptional({ description: 'Busca en nombre y correo.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;
}

export class AprobarAliadoDto {
  @ApiPropertyOptional({ enum: ['aprobado', 'suspendido'], default: 'aprobado' })
  @IsOptional()
  @IsIn(['aprobado', 'suspendido'], { message: 'Debe ser aprobado o suspendido' })
  estado?: 'aprobado' | 'suspendido';

  @ApiPropertyOptional({ description: 'Motivo (queda en el historial).', maxLength: 500 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 500 caracteres' })
  nota?: string;
}

export class ReglaComisionDto {
  @ApiProperty({
    enum: ALCANCES_COMISION,
    description: 'Se aplica la regla activa más específica: aliado → categoría → operación → global.',
  })
  @IsIn(ALCANCES_COMISION, { message: 'Alcance no permitido' })
  alcance: AlcanceComision;

  @ApiPropertyOptional({ format: 'uuid', description: 'Obligatorio si `alcance` = aliado.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliadoId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Obligatorio si `alcance` = categoria.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  categoriaId?: string;

  @ApiPropertyOptional({ enum: ORIGENES_PEDIDO, description: 'Obligatorio si `alcance` = operacion.' })
  @IsOptional()
  @IsIn(ORIGENES_PEDIDO, { message: 'Tipo de operación no permitido' })
  tipoOperacion?: OrigenPedido;

  @ApiProperty({ minimum: 0, maximum: 100, example: 3, description: '`3` = 3 %.' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Debe ser un número' })
  @Min(0, { message: 'No puede ser negativo' })
  @Max(100, { message: 'No puede superar 100' })
  porcentaje: number;

  @ApiProperty({ example: true })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo: boolean;
}

export class ActualizarComisionConfigDto {
  @ApiProperty({
    type: [ReglaComisionDto],
    description: 'Conjunto completo de reglas: reemplaza la configuración vigente.',
  })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(200, { message: 'Máximo 200 reglas' })
  @ValidateNested({ each: true })
  @Type(() => ReglaComisionDto)
  reglas: ReglaComisionDto[];
}

export class ReporteParamDto {
  @ApiProperty({ enum: TIPOS_REPORTE, example: 'ventas' })
  @IsIn(TIPOS_REPORTE, { message: 'Reporte no disponible' })
  tipo: TipoReporte;
}

export class FiltroReporteDto {
  @ApiPropertyOptional({ description: 'Mes del reporte, `YYYY-MM`.', example: '2026-10' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Usa el formato AAAA-MM' })
  periodo?: string;
}
