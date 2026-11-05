import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import {
  ESTADOS_PEDIDO,
  METODOS_PAGO,
  type EstadoComision,
  type EstadoPago,
  type EstadoPedido,
  type MetodoPago,
  type OrigenPedido,
} from '../../../common/types/dominio.js';
import type { Rol } from '../../../common/types/rol.js';

export class PedidoItemDto {
  id: string;
  productoId: string;
  unidadId: string;
  nombreProducto: string;
  nombreUnidad: string;
  cantidad: number;
  /** Precio unitario pactado, con el descuento por volumen incluido. */
  precioUnitario: number;
  subtotal: number;
}

/** Resumen de la comisión de Zu-Agroo sobre el pedido. */
export class PedidoComisionDto {
  id: string;
  /** Porcentaje aplicado: `3` = 3 %. */
  porcentaje: number;
  valor: number;
  netoAliado: number;
  estado: EstadoComision;
}

export class PedidoDto {
  id: string;
  /** Código legible: `ZA-2026-0007`. */
  codigo: string;
  origen: OrigenPedido;
  compradorId: string;
  compradorNombre: string;
  aliadoId: string;
  aliadoNombre: string;
  estado: EstadoPedido;
  items: PedidoItemDto[];
  subtotal: number;
  costoTransporte: number;
  total: number;
  metodoPago: MetodoPago;
  municipioEntregaId: string;
  municipioEntregaNombre: string;
  direccionEntrega: string;
  notas?: string;
  comision?: PedidoComisionDto;
  creadoEn: string;
  actualizadoEn: string;
}

/** Evento inmutable de trazabilidad: solo se agregan, nunca se editan ni se borran. */
export class PedidoEventoDto {
  id: string;
  pedidoId: string;
  estadoAnterior: EstadoPedido | null;
  estado: EstadoPedido;
  actorId: string | null;
  actorNombre: string;
  actorRol: Rol | 'sistema';
  nota?: string;
  creadoEn: string;
}

export class PagoDto {
  id: string;
  pedidoId: string;
  metodo: MetodoPago;
  valor: number;
  estado: EstadoPago;
  referencia?: string;
  fecha: string;
}

export class FiltroPedidosDto extends PaginacionDto {
  /** Los listados de pedidos aceptan hasta 500 por página (el tablero del vendedor pide todos de una vez). */
  @ApiPropertyOptional({ description: 'Elementos por página (máximo 500).', minimum: 1, maximum: 500, example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(500, { message: 'Máximo 500 por página' })
  override perPage?: number = undefined;

  @ApiPropertyOptional({
    description: 'Uno o varios estados separados por coma.',
    example: 'creado,aceptado',
    enum: ESTADOS_PEDIDO,
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray({ message: 'Debe ser una lista de estados' })
  @IsIn(ESTADOS_PEDIDO, { each: true, message: 'Estado no permitido' })
  estado?: EstadoPedido[];

  @ApiPropertyOptional({ description: 'Solo administrador: UUID de la tienda.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliadoId?: string;

  @ApiPropertyOptional({
    description: 'Alias antiguo de `aliadoId` (se conserva por compatibilidad).',
    format: 'uuid',
    deprecated: true,
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;

  @ApiPropertyOptional({
    description: 'Busca en código, comprador, tienda y productos (tolera tildes).',
    example: 'ZA-2026-0002',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;
}

export class CambioEstadoDto {
  @ApiProperty({ enum: ESTADOS_PEDIDO, description: 'Estado al que se quiere pasar el pedido.', example: 'aceptado' })
  @IsIn(ESTADOS_PEDIDO, { message: 'Estado no permitido' })
  estado: EstadoPedido;

  @ApiPropertyOptional({
    description: 'Motivo o comentario. Obligatorio al rechazar, cancelar, reclamar, devolver o resolver.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 500 caracteres' })
  nota?: string;

  @ApiPropertyOptional({
    description: 'Al confirmar: referencia del pago o del acuerdo comercial. Si falta, se genera una.',
    maxLength: 80,
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  referenciaPago?: string;
}

export class NuevoPedidoItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  productoId: string;

  @ApiProperty({ format: 'uuid', description: 'Unidad de comercialización elegida.' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  unidadId: string;

  @ApiProperty({ minimum: 1, example: 10 })
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(1_000_000, { message: 'Cantidad demasiado alta' })
  cantidad: number;
}

/** Un pedido es siempre de un solo proveedor: el carrito se parte por tienda al confirmar. */
export class NuevoPedidoDto {
  @ApiProperty({ format: 'uuid', description: 'Tienda (aliado) a la que se le hace el pedido.' })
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

  @ApiProperty({
    example: 'Finca El Roble, vereda Cimarronas',
    description: 'Obligatoria en pedidos de carrito (si llega vacía: `DIRECCION_REQUERIDA`).',
  })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(250, { message: 'Máximo 250 caracteres' })
  direccionEntrega: string;

  @ApiProperty({ enum: METODOS_PAGO, example: 'transferencia' })
  @IsIn(METODOS_PAGO, { message: 'Método de pago no permitido' })
  metodoPago: MetodoPago;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 500 caracteres' })
  notas?: string;
}
