import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { METODOS_PAGO, type MetodoPago } from '../../../common/types/dominio.js';

export class PrecioVolumenEntradaDto {
  @ApiProperty({ minimum: 2, example: 10, description: 'Desde esta cantidad aplica el precio.' })
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(2, { message: 'Debe ser 2 o mayor' })
  cantidadMinima: number;

  @ApiProperty({ minimum: 0, example: 16200, description: 'Precio unitario en COP.' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Debe ser un número' })
  @Min(0, { message: 'No puede ser negativo' })
  precio: number;
}

export class InventarioEntradaDto {
  @ApiProperty({ minimum: 0, example: 480 })
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(0, { message: 'No puede ser negativo' })
  cantidad: number;

  @ApiProperty({ minimum: 0, example: 60, description: 'Con esta cantidad o menos se avisa «bajo inventario».' })
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(0, { message: 'No puede ser negativo' })
  umbralBajo: number;
}

export class UnidadEntradaDto {
  @ApiProperty({ example: 'Cubeta x30' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Obligatorio' })
  @MaxLength(60, { message: 'Máximo 60 caracteres' })
  nombre: string;

  @ApiProperty({ example: 'cubeta', description: 'Forma corta y comparable entre proveedores.' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Obligatorio' })
  @MaxLength(40, { message: 'Máximo 40 caracteres' })
  abreviatura: string;

  @ApiProperty({ minimum: 0, example: 16500, description: 'Precio base en COP.' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Debe ser un número' })
  @Min(0, { message: 'No puede ser negativo' })
  precio: number;

  @ApiProperty({ example: true })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  esPrincipal: boolean;

  @ApiProperty({ type: [PrecioVolumenEntradaDto] })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(10, { message: 'Máximo 10 tramos' })
  @ValidateNested({ each: true })
  @Type(() => PrecioVolumenEntradaDto)
  preciosVolumen: PrecioVolumenEntradaDto[];

  @ApiProperty({ type: InventarioEntradaDto })
  @ValidateNested()
  @Type(() => InventarioEntradaDto)
  inventario: InventarioEntradaDto;
}

export class CrearProductoDto {
  @ApiProperty({ example: 'Huevo AA' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Obligatorio' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  nombre: string;

  @ApiPropertyOptional({ example: 'San Isidro' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  marca?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 1000 caracteres' })
  descripcion?: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  categoriaId: string;

  @ApiProperty({
    example: 'huevo-aa-cubeta',
    description: 'Productos equivalentes entre proveedores comparten grupo (comparador).',
  })
  @IsString({ message: 'Debe ser texto' })
  @Matches(/^[a-z0-9-]+$/, { message: 'Usa minúsculas, números y guiones' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  grupoComparacion: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'URL de la imagen; sin imagen se muestra la ilustración de la categoría.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 500 caracteres' })
  imagen?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  destacado?: boolean;

  @ApiProperty({
    type: [UnidadEntradaDto],
    description: 'Al menos una unidad; exactamente una marcada como principal.',
  })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayNotEmpty({ message: 'Agrega al menos una unidad' })
  @ArrayMaxSize(10, { message: 'Máximo 10 unidades' })
  @ValidateNested({ each: true })
  @Type(() => UnidadEntradaDto)
  unidades: UnidadEntradaDto[];
}

export class ActualizarProductoDto extends PartialType(CrearProductoDto) {
  @ApiPropertyOptional({ description: 'Activar o desactivar el producto en el catálogo.' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo?: boolean;
}

export class ActualizarInventarioDto extends InventarioEntradaDto {}

export class ActualizarPerfilTiendaDto {
  @ApiPropertyOptional({ example: 'Avícola San Isidro' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'No puede quedar vacío' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  nombre?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 1000 caracteres' })
  descripcion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(250, { message: 'Máximo 250 caracteres' })
  direccion?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(30, { message: 'Máximo 30 caracteres' })
  telefono?: string;

  @ApiPropertyOptional({ example: 'Lun–Sáb 6:00 a. m. – 5:00 p. m.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  horario?: string;

  @ApiPropertyOptional({ enum: METODOS_PAGO, isArray: true })
  @IsOptional()
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayNotEmpty({ message: 'Elige al menos un método de pago' })
  @IsIn(METODOS_PAGO, { each: true, message: 'Método de pago no permitido' })
  metodosPago?: MetodoPago[];
}

export class ResumenTiendaDto {
  /** Ventas del periodo en COP. */
  ventasPeriodo: number;
  pedidosRecibidos: number;
  productosAgotados: number;
  productosBajoInventario: number;
  comisionesPendientes: number;
  visitas: number;
}

export class IdProductoParamDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  id: string;
}
