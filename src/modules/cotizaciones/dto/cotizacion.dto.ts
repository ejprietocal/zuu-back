import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import type { EstadoCotizacion } from '../../../common/types/dominio.js';
import { NuevoPedidoItemDto } from '../../pedidos/dto/pedido.dto.js';

export class CotizacionItemDto {
  productoId: string;
  unidadId: string;
  nombreProducto: string;
  nombreUnidad: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export class CotizacionDto {
  id: string;
  /** Código legible: `CT-2026-0006`. */
  codigo: string;
  compradorId: string;
  aliadoId: string;
  aliadoNombre: string;
  items: CotizacionItemDto[];
  municipioEntregaId: string;
  municipioEntregaNombre: string;
  subtotal: number;
  transporteEstimado: number;
  totalEstimado: number;
  estado: EstadoCotizacion;
  /** Al enviar una cotización se crea el pedido en estado «Creado» (origen `cotizacion`). */
  pedidoId?: string;
  notas?: string;
  creadoEn: string;
  vigenteHasta: string;
}

export class NuevaCotizacionDto {
  @ApiProperty({ format: 'uuid', description: 'Tienda a la que se le pide la cotización.' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliadoId: string;

  @ApiProperty({ type: [NuevoPedidoItemDto] })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayNotEmpty({ message: 'Agrega al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => NuevoPedidoItemDto)
  items: NuevoPedidoItemDto[];

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipioEntregaId: string;

  @ApiPropertyOptional({ example: 'Finca La Mesa, vereda El Pablón' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(250, { message: 'Máximo 250 caracteres' })
  direccionEntrega?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 500 caracteres' })
  notas?: string;
}
