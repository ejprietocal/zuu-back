import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Parámetros de paginación (`?page=&perPage=`). Cada endpoint define su `perPage` por defecto. */
export class PaginacionDto {
  @ApiPropertyOptional({ description: 'Número de página, desde 1.', minimum: 1, default: 1, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  page?: number;

  @ApiPropertyOptional({ description: 'Elementos por página (máximo 100).', minimum: 1, maximum: 100, example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un número entero' })
  @Min(1, { message: 'Debe ser 1 o mayor' })
  @Max(100, { message: 'Máximo 100 por página' })
  perPage?: number;
}

export class MetaPaginaDto {
  @ApiProperty({ description: 'Página actual.', example: 1 })
  page: number;

  @ApiProperty({ description: 'Elementos por página.', example: 12 })
  perPage: number;

  @ApiProperty({ description: 'Total de elementos que cumplen el filtro.', example: 30 })
  total: number;

  @ApiProperty({ description: 'Total de páginas (mínimo 1).', example: 3 })
  totalPages: number;
}
