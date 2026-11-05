import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';
import {
  ALCANCES_COMISION,
  ESTADOS_COMISION,
  ESTADOS_LIQUIDACION,
  ORIGENES_PEDIDO,
  type AlcanceComision,
  type EstadoComision,
  type EstadoLiquidacion,
  type OrigenPedido,
} from '../../../common/types/dominio.js';

export class ComisionDto {
  id: string;
  pedidoId: string;
  pedidoCodigo: string;
  aliadoId: string;
  aliadoNombre: string;
  categoriaId: string;
  /** Venta sobre la que se calcula (subtotal de productos, sin transporte). */
  base: number;
  /** Porcentaje aplicado: `3` = 3 %. */
  porcentaje: number;
  valor: number;
  /** Lo que recibe el aliado: base − comisión. */
  netoAliado: number;
  estado: EstadoComision;
  liquidacionId?: string;
  creadoEn: string;
  actualizadoEn: string;
}

export class LiquidacionDto {
  id: string;
  aliadoId: string;
  aliadoNombre: string;
  /** `YYYY-MM`. */
  periodo: string;
  numPedidos: number;
  totalVentas: number;
  totalComisiones: number;
  netoAliado: number;
  estado: EstadoLiquidacion;
  pagadaEn?: string;
  creadoEn: string;
}

/** Regla de comisión (`ComisionConfig` del front). */
export class ReglaComisionDto {
  id: string;
  alcance: AlcanceComision;
  aliadoId?: string;
  categoriaId?: string;
  tipoOperacion?: OrigenPedido;
  /** `3` = 3 %. */
  porcentaje: number;
  activo: boolean;
  actualizadoEn: string;
}

/** `?aliadoId=` es solo para el administrador; `?aliado=` es el nombre anterior del mismo parámetro y sigue funcionando. */
const DESCRIPCION_ALIADO = 'Solo administrador: UUID de la tienda. El vendedor siempre ve la suya.';

export class FiltroComisionesDto {
  @ApiPropertyOptional({ description: 'Número de página, desde 1.', minimum: 1, default: 1, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  page?: number;

  @ApiPropertyOptional({ description: 'Elementos por página (máximo 500).', minimum: 1, maximum: 500, example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(500, { message: 'Máximo 500 por página' })
  perPage?: number;

  @ApiPropertyOptional({ enum: ESTADOS_COMISION })
  @IsOptional()
  @IsIn(ESTADOS_COMISION, { message: 'Estado no permitido' })
  estado?: EstadoComision;

  @ApiPropertyOptional({ description: 'Mes en que se creó la comisión, `YYYY-MM`.', example: '2026-10' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Usa el formato AAAA-MM' })
  periodo?: string;

  @ApiPropertyOptional({ description: DESCRIPCION_ALIADO, format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliadoId?: string;

  @ApiPropertyOptional({
    description: 'Nombre anterior de `aliadoId` (se mantiene por compatibilidad).',
    format: 'uuid',
    deprecated: true,
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;
}

export class FiltroLiquidacionesDto {
  @ApiPropertyOptional({ enum: ESTADOS_LIQUIDACION })
  @IsOptional()
  @IsIn(ESTADOS_LIQUIDACION, { message: 'Estado no permitido' })
  estado?: EstadoLiquidacion;

  @ApiPropertyOptional({ description: 'Periodo de la liquidación, `YYYY-MM`.', example: '2026-10' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Usa el formato AAAA-MM' })
  periodo?: string;

  @ApiPropertyOptional({ description: DESCRIPCION_ALIADO, format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliadoId?: string;

  @ApiPropertyOptional({
    description: 'Nombre anterior de `aliadoId` (se mantiene por compatibilidad).',
    format: 'uuid',
    deprecated: true,
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;
}

/** Cuerpo de `PUT /admin/comisiones/config`: alta (sin `id`) o edición (con `id`) de una regla. */
export class ReglaComisionEntradaDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Sin `id` se crea una regla; con `id` se actualiza esa regla.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  id?: string;

  @ApiProperty({
    enum: ALCANCES_COMISION,
    description: 'Se aplica la regla activa más específica: aliado → categoría → operación → global.',
  })
  @IsIn(ALCANCES_COMISION, { message: 'Alcance no permitido' })
  alcance: AlcanceComision;

  @ApiPropertyOptional({ format: 'uuid', description: 'Obligatorio si `alcance` = aliado.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  aliadoId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Obligatorio si `alcance` = categoria.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  categoriaId?: string;

  @ApiPropertyOptional({ enum: ORIGENES_PEDIDO, description: 'Obligatorio si `alcance` = operacion.' })
  @IsOptional()
  @IsIn(ORIGENES_PEDIDO, { message: 'Tipo de operación no permitido' })
  tipoOperacion?: OrigenPedido;

  @ApiProperty({
    minimum: 0,
    maximum: 100,
    example: 3,
    description: '`3` = 3 %. Se valida entre 0 y 100 (`PORCENTAJE_INVALIDO`).',
  })
  @IsNumber({}, { message: 'Debe ser un número' })
  porcentaje: number;

  @ApiProperty({ example: true })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo: boolean;
}
