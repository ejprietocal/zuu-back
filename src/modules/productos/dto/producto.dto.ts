import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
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

/** `a, b,,c` → `['a', 'b', 'c']` (query params con listas separadas por coma). */
const listaCsv = (valor: string): string[] =>
  valor
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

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
  /** Sección del catálogo propio de la tienda (`null` = sin sección). Las categorías del marketplace no cambian. */
  seccionId: string | null;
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

export const ORDENES_PRODUCTO = [
  'relevancia',
  'costo_total',
  'precio_asc',
  'precio_desc',
  'calificacion',
  'cercania',
] as const;
export type OrdenProducto = (typeof ORDENES_PRODUCTO)[number];

export class FiltroProductosDto extends PaginacionDto {
  @ApiPropertyOptional({
    description:
      'Texto a buscar en nombre, marca, descripción, categoría y tienda. Cada palabra debe aparecer (en cualquier orden); ' +
      'tolera tildes, mayúsculas y plurales sencillos («huevos» encuentra «huevo») e ignora palabras como «de» o «para».',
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

  @ApiPropertyOptional({
    description: 'UUID del municipio donde está el proveedor (se suele combinar con `departamento`).',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipioProveedor?: string;

  @ApiPropertyOptional({ description: 'UUID de la tienda (aliado). Para varias, `aliados`.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliado?: string;

  @ApiPropertyOptional({
    description:
      'Uno o varios proveedores (tiendas): UUID separados por coma, máximo 50. Devuelve los productos de CUALQUIERA de ' +
      'ellos. Se suma a `aliado` si vienen los dos; una lista vacía (`aliados=`) no filtra.',
    example: 'c1d2e3f4-0000-4000-8000-000000000001,c1d2e3f4-0000-4000-8000-000000000002',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? listaCsv(value) : value))
  @IsArray({ message: 'Debe ser una lista de identificadores' })
  @ArrayMaxSize(50, { message: 'Máximo 50 proveedores' })
  @IsUUID('all', { each: true, message: 'Cada elemento debe ser un identificador válido' })
  aliados?: string[];

  @ApiPropertyOptional({ description: 'Marca exacta (sin distinguir mayúsculas ni tildes).', example: 'NutriPostura' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  marca?: string;

  @ApiPropertyOptional({
    description: 'Precio mínimo en COP. Se compara con el «precio desde» (la unidad más barata del producto).',
    example: 50000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Debe ser un número' })
  @Min(0, { message: 'Debe ser 0 o mayor' })
  precioMin?: number;

  @ApiPropertyOptional({
    description: 'Precio máximo en COP (sobre el «precio desde»). Si es menor que `precioMin`, se intercambian.',
    example: 200000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Debe ser un número' })
  @Min(0, { message: 'Debe ser 0 o mayor' })
  precioMax?: number;

  @ApiPropertyOptional({
    description:
      'Solo estos productos: UUID separados por coma (favoritos, listas recurrentes). Máximo 100. ' +
      'Una lista vacía (`ids=`) no devuelve ninguno.',
    example: 'c1d2e3f4-0000-4000-8000-000000000001,c1d2e3f4-0000-4000-8000-000000000002',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? listaCsv(value) : value))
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
    description:
      '`costo_total` (precio desde + envío al `municipio`; los proveedores que no llegan van al final) y `cercania` requieren ' +
      '`municipio`. Sin él, `costo_total` ordena por precio y `cercania` por relevancia. Con `q`, la relevancia favorece ' +
      'los productos cuyo nombre empieza por (o contiene) lo buscado.',
  })
  @IsOptional()
  @IsIn(ORDENES_PRODUCTO, { message: 'Orden no permitido' })
  orden?: OrdenProducto;
}

/** Los mismos filtros del listado, sin paginación ni orden (`GET /productos/facetas`). */
export class FiltroFacetasDto extends OmitType(FiltroProductosDto, ['page', 'perPage', 'orden'] as const) {}

export class FacetaCategoriaDto {
  slug: string;
  nombre: string;
  total: number;
}

export class FacetaDepartamentoDto {
  id: string;
  nombre: string;
  total: number;
}

export class FacetaMunicipioDto {
  id: string;
  nombre: string;
  departamentoId: string;
  total: number;
}

export class FacetaTiendaDto {
  id: string;
  slug: string;
  nombre: string;
  /** Dónde está la tienda, para distinguir proveedores de nombre parecido en el filtro. */
  municipioNombre: string;
  departamentoNombre: string;
  total: number;
}

export class FacetaMarcaDto {
  nombre: string;
  total: number;
}

/** Rango del «precio desde» de los productos que cumplen los demás filtros (`null` si no hay ninguno). */
export class RangoPrecioDto {
  min: number | null;
  max: number | null;
}

/**
 * Opciones de cada filtro con cuántos productos quedarían. Cada faceta se calcula con TODOS los demás filtros pero sin
 * el suyo (así se ven las alternativas): `categorias` ignora `categoria`; `departamentos` ignora `departamento` y
 * `municipioProveedor`; `municipios` ignora `municipioProveedor`; `tiendas` ignora `aliado` y `aliados`; `marcas` ignora `marca`;
 * `precio` ignora `precioMin` y `precioMax`. `total` sí aplica todos.
 */
export class FacetasProductosDto {
  @ApiProperty({ description: 'Productos que cumplen todos los filtros.', example: 12 })
  total: number;
  categorias: FacetaCategoriaDto[];
  departamentos: FacetaDepartamentoDto[];
  /** Municipios de los proveedores (si hay `departamento`, solo los de ese departamento). */
  municipios: FacetaMunicipioDto[];
  /**
   * Hasta 100 tiendas, las de más productos primero. Las elegidas en `aliado`/`aliados` siempre vienen (al final y con
   * `total` 0 si con los demás filtros no les queda ningún producto), para poder verlas y quitarlas.
   */
  tiendas: FacetaTiendaDto[];
  /** Hasta 50 marcas (sin las vacías), las de más productos primero. */
  marcas: FacetaMarcaDto[];
  precio: RangoPrecioDto;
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
