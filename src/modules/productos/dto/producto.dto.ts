import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import { AliadoResumenDto } from '../../aliados/dto/aliado-resumen.dto.js';

export class InventarioDto {
  cantidad: number;
  /** Con esta cantidad o menos se considera «bajo inventario». */
  umbralBajo: number;
  actualizadoEn: string;
}

/** Desde `cantidadMinima` unidades, el precio unitario es `precio`. */
export class PrecioVolumenDto {
  id: string;
  cantidadMinima: number;
  precio: number;
}

/** Unidad de comercialización: «Cubeta x30», «Bulto 40 kg», «Millar». */
export class ProductoUnidadDto {
  id: string;
  nombre: string;
  /** Forma corta y comparable entre proveedores: `cubeta`, `bulto`, `millar`… */
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  preciosVolumen: PrecioVolumenDto[];
  inventario: InventarioDto;
}

/** Producto con los datos mínimos de su proveedor y, si se pidió un municipio de entrega, la logística estimada. */
export class ProductoConAliadoDto {
  id: string;
  slug: string;
  aliadoId: string;
  categoriaId: string;
  /** Productos equivalentes de distintos proveedores comparten el grupo (comparador). */
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  /** URL de imagen; `null` si el front debe dibujar la ilustración de la categoría. */
  imagen: string | null;
  unidades: ProductoUnidadDto[];
  activo: boolean;
  destacado: boolean;
  calificacion: number;
  numCalificaciones: number;
  creadoEn: string;
  actualizadoEn: string;
  aliado: AliadoResumenDto;
  categoriaSlug: string;
  categoriaNombre: string;
  /** Km en línea recta entre el proveedor y el municipio de entrega (solo si se envió `municipio`). */
  distanciaKm?: number;
  cubreMunicipio?: boolean;
  costoEnvioEstimado?: number;
}

/** Una oferta (proveedor) dentro del comparador. */
export class OfertaComparadaDto {
  producto: ProductoConAliadoDto;
  unidad: ProductoUnidadDto;
  cantidad: number;
  /** Precio unitario aplicado, ya con el descuento por volumen. */
  precioUnitario: number;
  subtotal: number;
  /** `null` si el proveedor no entrega en el municipio. */
  costoTransporte: number | null;
  diasEntrega: number | null;
  cubreMunicipio: boolean;
  /** Subtotal + transporte; `null` si no entrega. */
  costoTotal: number | null;
  disponible: boolean;
  stock: number;
  inventarioActualizadoEn: string;
  esMejor: boolean;
  /** Cuánto se ahorra frente a la oferta más cara que sí llega. */
  ahorro: number;
}

export class ComparacionDto {
  grupo: string;
  productoBase: ProductoConAliadoDto;
  municipioId: string;
  cantidad: number;
  unidadAbreviatura: string;
  /** Ordenadas por costo total; las que no llegan van al final. */
  ofertas: OfertaComparadaDto[];
}

export const ORDENES_PRODUCTO = ['relevancia', 'precio_asc', 'precio_desc', 'calificacion', 'cercania'] as const;
export type OrdenProducto = (typeof ORDENES_PRODUCTO)[number];

export class FiltroProductosDto extends PaginacionDto {
  @ApiPropertyOptional({
    description: 'Texto a buscar en nombre, marca, descripción, categoría y tienda (tolera tildes).',
    example: 'huevo',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;

  @ApiPropertyOptional({ description: 'Slug de la categoría.', example: 'avicultura' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  categoria?: string;

  @ApiPropertyOptional({ description: 'UUID del departamento del proveedor.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  departamento?: string;

  @ApiPropertyOptional({
    description:
      'UUID del municipio de entrega: habilita distancia, costo de envío estimado, `soloCobertura` y `distanciaMaxKm`.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipio?: string;

  @ApiPropertyOptional({ description: 'UUID de la tienda (aliado).', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;

  @ApiPropertyOptional({
    description:
      'Solo estos productos: UUID separados por coma (favoritos, listas recurrentes). Máximo 100. ' +
      'Una lista vacía (`ids=`) no devuelve ninguno.',
    example: 'c1d2e3f4-0000-4000-8000-000000000001,c1d2e3f4-0000-4000-8000-000000000002',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      : value,
  )
  @IsArray({ message: 'Debe ser una lista de identificadores' })
  @ArrayMaxSize(100, { message: 'Máximo 100 identificadores' })
  @IsUUID('all', { each: true, message: 'Cada elemento debe ser un identificador válido' })
  ids?: string[];

  @ApiPropertyOptional({ description: 'Solo productos destacados.' })
  @BooleanoQuery()
  destacados?: boolean;

  @ApiPropertyOptional({ description: 'Solo productos con existencias.' })
  @BooleanoQuery()
  soloDisponibles?: boolean;

  @ApiPropertyOptional({ description: 'Con `municipio`: solo proveedores que entregan allí.' })
  @BooleanoQuery()
  soloCobertura?: boolean;

  @ApiPropertyOptional({ description: 'Con `municipio`: distancia máxima en km al proveedor.', example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Debe ser un número' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  distanciaMaxKm?: number;

  @ApiPropertyOptional({
    enum: ORDENES_PRODUCTO,
    default: 'relevancia',
    description: '`cercania` requiere `municipio`.',
  })
  @IsOptional()
  @IsIn(ORDENES_PRODUCTO, { message: 'Orden no permitido' })
  orden?: OrdenProducto;
}

export class MunicipioOpcionalDto {
  @ApiPropertyOptional({
    description: 'UUID del municipio de entrega: añade distancia y costo de envío estimado.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipio?: string;
}

export class RelacionadosDto {
  @ApiPropertyOptional({ description: 'Cuántos productos devolver.', minimum: 1, maximum: 20, default: 4 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(20, { message: 'Máximo 20' })
  limite?: number;
}

export class CompararProductoDto {
  @ApiProperty({
    description: 'UUID del municipio de entrega (finca) del comprador. Define el transporte estimado.',
    format: 'uuid',
  })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipio: string;

  @ApiPropertyOptional({
    description: 'Cantidad a comparar (define el precio por volumen).',
    minimum: 1,
    default: 1,
    example: 50,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(1_000_000, { message: 'Cantidad demasiado alta' })
  cantidad?: number;

  @ApiPropertyOptional({
    description: 'Abreviatura de la unidad a comparar (`cubeta`, `bulto`…). Por defecto, la unidad principal.',
    example: 'cubeta',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Máximo 40 caracteres' })
  unidad?: string;
}
