import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_FILAS_IMPORTACION, MAX_SECCIONES } from '../domain/catalogo.js';

/*
 * Catálogo propio de la tienda (`/mi-tienda/catalogo/*`): secciones, asignación de productos, importación y exportación.
 * Los modelos del front están en `zuu-front/src/app/core/models/vendedor.ts`; contrato en `docs/contrato-catalogo.md`.
 * Aquí solo se garantiza la FORMA; el largo del nombre, los repetidos, el máximo de secciones y las reglas de cada fila
 * importada las valida `domain/catalogo.ts`, con los mismos mensajes del panel.
 */

// ───────────── entrada ─────────────

/** Cuerpo de `POST /mi-tienda/catalogo/secciones` y `PATCH /mi-tienda/catalogo/secciones/:id`. */
export class SeccionEntradaDto {
  @ApiProperty({ example: 'Concentrados', minLength: 2, maxLength: 40 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Máximo 40 caracteres' })
  nombre: string;
}

/** Cuerpo de `PUT /mi-tienda/catalogo/secciones/orden`: todas las secciones, en el orden nuevo. */
export class OrdenSeccionesDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Todas las secciones de la tienda, cada una una vez.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(MAX_SECCIONES, { message: `Máximo ${MAX_SECCIONES} secciones` })
  @IsUUID('all', { each: true, message: 'Debe ser un identificador válido' })
  ids: string[];
}

/** Cuerpo de `PUT /mi-tienda/catalogo/asignacion`: mueve productos a una sección (o los deja sin sección). */
export class AsignacionSeccionDto {
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Sección de destino; `null` = sin sección («Otros productos»).',
  })
  @ValidateIf((o: AsignacionSeccionDto) => o.seccionId !== null)
  @IsUUID('all', { message: 'Debe ser un identificador válido o null' })
  seccionId: string | null;

  @ApiProperty({ type: [String], format: 'uuid', minItems: 1, maxItems: 500 })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMinSize(1, { message: 'Elige al menos un producto' })
  @ArrayMaxSize(500, { message: 'Máximo 500 productos por vez' })
  @IsUUID('all', { each: true, message: 'Debe ser un identificador válido' })
  productoIds: string[];
}

/**
 * Una fila del archivo, ya leída por el front. Los campos son flexibles a propósito (texto o `null`): el detalle de lo que
 * está mal en cada fila lo da el resultado (`filas[].errores`), no un 400 de todo el lote.
 */
export class FilaImportacionDto {
  @ApiProperty({ example: 2, description: 'Número de la fila en el archivo (la 1 es el encabezado).' })
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  fila: number;

  @ApiProperty({ example: 'Concentrado para ponedoras fase 1' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Es demasiado largo' })
  nombre: string;

  @ApiProperty({ example: 'Avicultura', description: 'Nombre o slug de una categoría del marketplace.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Es demasiado largo' })
  categoria: string;

  @ApiPropertyOptional({ example: 'Concentrados', description: 'Nombre de la sección; si no existe, se crea.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Es demasiado largo' })
  seccion?: string | null;

  @ApiProperty({ example: 'Bulto 40 kg', description: 'Unidad principal; la abreviatura sale de su primera palabra.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Es demasiado largo' })
  unidad: string;

  @ApiProperty({ example: 98000, description: 'Precio de la unidad en pesos enteros.' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  precio: number;

  @ApiProperty({ example: 40, description: 'Existencias iniciales (entero, desde 0).' })
  @IsOptional()
  @IsNumber({}, { message: 'Debe ser un número' })
  existencias: number;

  @ApiPropertyOptional({ example: 'Finca' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Es demasiado largo' })
  marca?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Es demasiado largo' })
  descripcion?: string | null;

  @ApiPropertyOptional({
    example: 'https://upload.wikimedia.org/…/bulto.jpg',
    description: 'Enlace http(s) a la foto.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(2000, { message: 'Es demasiado largo' })
  imagen?: string | null;
}

export const EXCEDENTES = ['rechazar', 'ocultar'] as const;
export type Excedente = (typeof EXCEDENTES)[number];

/** Cuerpo de `POST /mi-tienda/catalogo/importar`. */
export class ImportacionDto {
  @ApiProperty({ type: [FilaImportacionDto], minItems: 1, maxItems: MAX_FILAS_IMPORTACION })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMinSize(1, { message: 'El archivo no trae filas' })
  @ArrayMaxSize(MAX_FILAS_IMPORTACION, { message: `Máximo ${MAX_FILAS_IMPORTACION} filas por envío` })
  @ValidateNested({ each: true })
  @Type(() => FilaImportacionDto)
  filas: FilaImportacionDto[];

  @ApiPropertyOptional({
    enum: EXCEDENTES,
    default: 'rechazar',
    description:
      'Qué hacer si los productos válidos no caben en el límite de publicaciones del plan: `rechazar` (no crea nada y ' +
      'responde `LIMITE_MEMBRESIA`) u `ocultar` (crea visibles los que caben y ocultos los demás).',
  })
  @IsOptional()
  @IsIn(EXCEDENTES, { message: 'Usa rechazar u ocultar' })
  excedente?: Excedente;
}

// ───────────── respuestas ─────────────

/** Sección del catálogo de la tienda, con cuántos productos tiene. */
export class SeccionCatalogoDto {
  id: string;
  nombre: string;
  /** Posición en la vitrina (menor primero). */
  orden: number;
  /** Productos de la sección (activos e inactivos). */
  productos: number;
  /** Cuántos de ellos se ven en el marketplace. */
  activos: number;
  creadoEn: string;
  actualizadoEn: string;
}

export class ResultadoAsignacionDto {
  /** Productos que quedaron en la sección pedida. */
  actualizados: number;
}

export class FilaImportadaDto {
  fila: number;
  nombre: string;
  /** `creado` (visible), `oculto` (creado inactivo por el límite del plan) o `error` (no se creó). */
  estado: 'creado' | 'oculto' | 'error';
  productoId?: string;
  /** Solo con `error`: `columna → mensaje`. */
  errores?: Record<string, string>;
}

export class ResultadoImportacionDto {
  /** Productos creados visibles. */
  creados: number;
  /** Productos creados ocultos porque no cabían en el límite del plan. */
  ocultos: number;
  /** Filas que no se crearon. */
  conError: number;
  /** Secciones nuevas que creó la importación. */
  seccionesCreadas: string[];
  /** Una por fila enviada, en el mismo orden. */
  filas: FilaImportadaDto[];
}

/** Un producto de la tienda para el archivo de exportación (su unidad principal). */
export class FilaCatalogoExportadaDto {
  nombre: string;
  /** Nombre de la categoría del marketplace. */
  categoria: string;
  /** Nombre de la sección o `''` si no tiene. */
  seccion: string;
  unidad: string;
  abreviatura: string;
  precio: number;
  existencias: number;
  marca: string;
  descripcion: string;
  imagen: string | null;
  activo: boolean;
  /** Cuántas unidades de venta tiene (el archivo solo lleva la principal). */
  unidades: number;
}
