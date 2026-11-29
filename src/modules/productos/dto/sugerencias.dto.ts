import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ConsultaSugerenciasDto {
  @ApiPropertyOptional({
    description: 'Lo que lleva escrito el comprador. Con menos de 2 letras útiles la respuesta viene vacía.',
    example: 'huevo',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;

  @ApiPropertyOptional({ description: 'Cuántos productos sugerir.', minimum: 1, maximum: 10, default: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(10, { message: 'Máximo 10' })
  limite?: number;
}

/**
 * Un producto sugerido. Los equivalentes de varios proveedores (mismo grupo de comparación) salen una sola vez:
 * `proveedores` dice cuántos lo venden y `precioDesde` es el menor de todos.
 */
export class SugerenciaProductoDto {
  id: string;
  /** Slug del producto representativo (el mejor ubicado del grupo). */
  slug: string;
  nombre: string;
  marca: string;
  imagen: string | null;
  categoriaSlug: string;
  categoriaNombre: string;
  /** Tienda del producto representativo. */
  aliadoNombre: string;
  /** Proveedores que venden este producto (1 o más). Con más de uno, el front lleva al comparador. */
  proveedores: number;
  precioDesde: number;
}

export class SugerenciaCategoriaDto {
  slug: string;
  nombre: string;
  /** Ícono lucide de la categoría. */
  icono: string;
  /** Productos de la categoría que coinciden con lo buscado. */
  total: number;
  /** `true` si lo buscado está en el nombre de la categoría (el front lleva a la categoría y no a la búsqueda filtrada). */
  coincideNombre: boolean;
}

export class SugerenciaTiendaDto {
  id: string;
  slug: string;
  nombre: string;
  logo: string;
  verificado: boolean;
  municipioNombre: string;
  departamentoNombre: string;
}

/** Sugerencias del buscador mientras se escribe. Solo incluye lo que el público puede ver. */
export class SugerenciasDto {
  /** La consulta tal como se interpretó (recortada). */
  q: string;
  /** Total de productos que daría la búsqueda completa (`GET /productos?q=`). */
  totalProductos: number;
  productos: SugerenciaProductoDto[];
  /** Hasta 3: primero las que coinciden por nombre, luego las de más productos. */
  categorias: SugerenciaCategoriaDto[];
  /** Hasta 3 tiendas cuyo nombre coincide. */
  tiendas: SugerenciaTiendaDto[];
}
