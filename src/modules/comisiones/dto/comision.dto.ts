import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import {
  ESTADOS_COMISION,
  ESTADOS_LIQUIDACION,
  type EstadoComision,
  type EstadoLiquidacion,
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

export class FiltroComisionesDto extends PaginacionDto {
  @ApiPropertyOptional({ enum: ESTADOS_COMISION })
  @IsOptional()
  @IsIn(ESTADOS_COMISION, { message: 'Estado no permitido' })
  estado?: EstadoComision;

  @ApiPropertyOptional({ description: 'Mes en que se creó la comisión, `YYYY-MM`.', example: '2026-10' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Usa el formato AAAA-MM' })
  periodo?: string;

  @ApiPropertyOptional({ description: 'Solo administrador: UUID de la tienda.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;
}

export class FiltroLiquidacionesDto {
  @ApiPropertyOptional({ enum: ESTADOS_LIQUIDACION })
  @IsOptional()
  @IsIn(ESTADOS_LIQUIDACION, { message: 'Estado no permitido' })
  estado?: EstadoLiquidacion;

  @ApiPropertyOptional({ description: 'Solo administrador: UUID de la tienda.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;
}
