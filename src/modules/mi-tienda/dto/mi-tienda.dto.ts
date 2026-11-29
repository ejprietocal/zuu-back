import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { BooleanoQuery } from '../../../common/decorators/booleano-query.decorator.js';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import { METODOS_PAGO, type MetodoPago } from '../../../common/types/dominio.js';
import { PERIODOS_PANEL, type PeriodoPanel } from '../domain/periodos.js';

/** `otros` (sin sección) o el UUID de una sección. */
export const SECCION_O_OTROS = /^(otros|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/*
 * DTO de entrada de «mi tienda». Siguen los modelos `ProductoPayload`, `CambioInventario` y `PerfilTiendaPayload` del
 * front. Aquí solo se garantiza la FORMA (tipos y largos máximos); las reglas de negocio (enteros en pesos, tramos de
 * precio, cobertura…) las valida `domain/` con los mismos mensajes del formulario y responden con `detalles` por campo.
 */

export class PeriodoPanelDto {
  @ApiPropertyOptional({
    enum: PERIODOS_PANEL,
    default: '30d',
    description: 'Últimos 7 días, 30 días o el mes en curso.',
  })
  @IsOptional()
  @IsIn(PERIODOS_PANEL, { message: 'Usa 7d, 30d o mes' })
  periodo?: PeriodoPanel;
}

export class FiltroMisProductosDto extends PaginacionDto {
  @ApiPropertyOptional({ description: 'Busca en nombre, marca y descripción (tolera tildes).' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;

  @ApiPropertyOptional({ description: 'Categoría: UUID o slug.', example: 'avicultura' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  categoria?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Alias de `categoria` cuando se envía el UUID.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  categoriaId?: string;

  @ApiPropertyOptional({ description: 'Solo productos activos (`true`) o solo inactivos (`false`).' })
  @BooleanoQuery()
  activo?: boolean;

  @ApiPropertyOptional({ enum: ['disponible', 'bajo', 'agotado'] })
  @IsOptional()
  @IsIn(['disponible', 'bajo', 'agotado'], { message: 'Usa disponible, bajo o agotado' })
  disponibilidad?: 'disponible' | 'bajo' | 'agotado';

  @ApiPropertyOptional({ description: 'Sección de la tienda (UUID) u `otros` para los productos sin sección.' })
  @IsOptional()
  @Matches(SECCION_O_OTROS, { message: 'Usa el identificador de una sección u «otros»' })
  seccion?: string;
}

export class PrecioVolumenEntradaDto {
  @ApiProperty({ example: 10, description: 'Desde cuántas unidades aplica el precio (entero, 2 o más).' })
  @IsNumber({}, { message: 'Debe ser un número' })
  cantidadMinima: number;

  @ApiProperty({
    example: 16200,
    description: 'Precio unitario del tramo en COP (entero, menor que el del tramo anterior).',
  })
  @IsNumber({}, { message: 'Debe ser un número' })
  precio: number;
}

export class UnidadEntradaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo al editar una unidad que ya existe. Sin `id` se crea una unidad nueva.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  id?: string;

  @ApiProperty({ example: 'Cubeta x30' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(60, { message: 'Máximo 60 caracteres' })
  nombre: string;

  @ApiProperty({
    example: 'cubeta',
    description: 'Una palabra en minúsculas, sin tildes; comparable entre proveedores.',
  })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Máximo 40 caracteres' })
  abreviatura: string;

  @ApiProperty({ example: 16500, description: 'Precio base en pesos enteros (COP), mayor a cero.' })
  @IsNumber({}, { message: 'Debe ser un número' })
  precio: number;

  @ApiProperty({ example: true, description: 'Exactamente una unidad del producto es la principal.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  esPrincipal: boolean;

  @ApiProperty({ type: [PrecioVolumenEntradaDto] })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(10, { message: 'Máximo 10 tramos' })
  @ValidateNested({ each: true })
  @Type(() => PrecioVolumenEntradaDto)
  preciosVolumen: PrecioVolumenEntradaDto[];

  @ApiProperty({ example: 480, description: 'Inventario disponible (inicial al crear).' })
  @IsNumber({}, { message: 'Debe ser un número' })
  cantidad: number;

  @ApiProperty({ example: 60, description: 'Con esta cantidad o menos se avisa «bajo inventario».' })
  @IsNumber({}, { message: 'Debe ser un número' })
  umbralBajo: number;
}

/** Cuerpo de `POST /mi-tienda/productos` y `PUT /mi-tienda/productos/:id` (`ProductoPayload` del front). */
export class ProductoEntradaDto {
  @ApiProperty({ example: 'Huevo AA Premium', minLength: 3 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  nombre: string;

  @ApiProperty({ format: 'uuid' })
  @IsString({ message: 'Debe ser texto' })
  categoriaId: string;

  @ApiPropertyOptional({ example: 'San Isidro', default: '' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  marca: string = '';

  @ApiPropertyOptional({ default: '' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 1000 caracteres' })
  descripcion: string = '';

  @ApiPropertyOptional({
    example: 'huevo-aa-cubeta',
    default: '',
    description:
      'Productos equivalentes entre proveedores comparten grupo. Vacío = el sistema lo sugiere (nombre + unidad principal).',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  grupoComparacion: string = '';

  @ApiProperty({ example: true, description: 'Visible en el marketplace.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description:
      'Sección del catálogo de la tienda; `null` = sin sección. Al actualizar, si no viaja, la sección no cambia.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  seccionId?: string | null;

  @ApiProperty({ type: [UnidadEntradaDto], description: 'Al menos una; exactamente una marcada como principal.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(10, { message: 'Máximo 10 unidades' })
  @ValidateNested({ each: true })
  @Type(() => UnidadEntradaDto)
  unidades: UnidadEntradaDto[];
}

export class CambioActivoDto {
  @ApiProperty({ description: 'Muestra (`true`) u oculta (`false`) el producto en el marketplace.' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo: boolean;
}

export class CambioInventarioDto {
  @ApiProperty({ example: 120, minimum: 0, description: 'Cantidad disponible (entero, desde 0).' })
  @IsDefined({ message: 'Obligatorio' })
  @IsNumber({}, { message: 'Debe ser un número' })
  cantidad: number;

  @ApiPropertyOptional({
    example: 20,
    minimum: 0,
    description: 'Con esta cantidad o menos se avisa «bajo inventario». Si se omite, no cambia.',
  })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  umbralBajo?: number;
}

export class CoberturaEntradaDto {
  @ApiProperty({ format: 'uuid' })
  @IsString({ message: 'Debe ser texto' })
  municipioId: string;

  @ApiProperty({
    example: 25000,
    description: 'Costo de envío por pedido hasta ese municipio, en pesos enteros (desde 0).',
  })
  @IsNumber({}, { message: 'Debe ser un número' })
  costoEnvio: number;

  @ApiProperty({ example: 2, minimum: 1, maximum: 30 })
  @IsNumber({}, { message: 'Debe ser un número' })
  diasEntrega: number;
}

/** Cuerpo de `PUT /mi-tienda/perfil` (`PerfilTiendaPayload` del front). */
export class PerfilEntradaDto {
  @ApiProperty({ example: 'Avícola San Isidro', minLength: 3 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  nombre: string;

  @ApiProperty({
    example: '/logos/san-isidro.svg',
    description:
      'Ruta del sitio, URL `http(s)` o `data:` URL de una imagen PNG/JPG/WebP/SVG pequeña (máx. 80 000 caracteres, ≈ 60 KB).',
  })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100_000, { message: 'El logo es demasiado pesado' })
  logo: string;

  @ApiProperty({ minLength: 10 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 1000 caracteres' })
  descripcion: string;

  @ApiProperty({ example: 'Vereda La Playa, km 3 vía Rionegro' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(250, { message: 'Máximo 250 caracteres' })
  direccion: string;

  @ApiProperty({ example: '+57 604 555 0101' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(30, { message: 'Máximo 30 caracteres' })
  telefono: string;

  @ApiProperty({ example: 'Lun–Sáb 6:00 a. m. – 5:00 p. m.' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  horario: string;

  @ApiProperty({ enum: METODOS_PAGO, isArray: true })
  @IsArray({ message: 'Debe ser una lista' })
  @IsIn(METODOS_PAGO, { each: true, message: 'Método de pago no permitido' })
  metodosPago: MetodoPago[];

  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(20, { message: 'Máximo 20 categorías' })
  @IsString({ each: true, message: 'Debe ser texto' })
  categoriaIds: string[];

  @ApiProperty({ type: [CoberturaEntradaDto] })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 100 municipios' })
  @ValidateNested({ each: true })
  @Type(() => CoberturaEntradaDto)
  cobertura: CoberturaEntradaDto[];
}
