import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import { ProductoConAliadoDto } from '../../productos/dto/producto.dto.js';

/*
 * Vitrina pública de una tienda organizada por las secciones de su catálogo propio (`docs/contrato-catalogo.md`).
 * Modelos del front: `CatalogoTienda` y `FiltroProductosTienda` en `zuu-front/src/app/core/models/aliado.ts`.
 */

/** `otros` (sin sección) o el UUID de una sección. */
const SECCION_O_OTROS = /^(otros|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** Query de `GET /aliados/:idOSlug/productos`. Sin `seccion` ni `q` es el catálogo completo de siempre. */
export class FiltroProductosTiendaDto extends PaginacionDto {
  @ApiPropertyOptional({ description: 'UUID de una sección de la tienda u `otros` (los productos sin sección).' })
  @IsOptional()
  @Matches(SECCION_O_OTROS, { message: 'Usa el identificador de una sección u «otros»' })
  seccion?: string;

  @ApiPropertyOptional({
    description:
      'Busca DENTRO de la tienda en nombre, marca, descripción, categoría y sección. Cada palabra debe aparecer; tolera tildes.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;
}

/** Query de `GET /aliados/:idOSlug/catalogo`. */
export class MuestraCatalogoDto {
  @ApiPropertyOptional({
    description: 'Productos de muestra por sección (0 a 12). Con 0 solo llegan los conteos.',
    default: 4,
    minimum: 0,
    maximum: 12,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(0, { message: 'Debe ser 0 o mayor' })
  @Max(12, { message: 'Máximo 12 por sección' })
  muestra?: number;
}

/** Una sección de la vitrina con sus primeros productos (solo se listan las que tienen productos visibles). */
export class SeccionVitrinaDto {
  id: string;
  nombre: string;
  orden: number;
  /** Productos visibles de la sección. */
  total: number;
  /** Los primeros `muestra` productos, en orden de relevancia. */
  productos: ProductoConAliadoDto[];
}

/** Los productos sin sección (en la vitrina, «Otros productos»). */
export class GrupoOtrosDto {
  nombre: string;
  total: number;
  productos: ProductoConAliadoDto[];
}

/** `GET /aliados/:idOSlug/catalogo`: el catálogo de la tienda agrupado por sus secciones. */
export class CatalogoTiendaDto {
  /** Productos visibles de la tienda (todas las secciones y los sin sección). */
  total: number;
  /** Secciones con al menos un producto visible, en el orden que eligió la tienda. */
  secciones: SeccionVitrinaDto[];
  otros: GrupoOtrosDto;
}
