import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * `perPage` con un tope propio. `PaginacionDto` limita a 100; los listados que el front pide completos
 * (tableros, exportaciones a CSV) suben ese tope solo en su DTO:
 *
 *     @PorPaginaMax(500)
 *     override perPage?: number = undefined;
 */
export function PorPaginaMax(max: number, ejemplo = 10): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({
      description: `Elementos por página (máximo ${max}).`,
      minimum: 1,
      maximum: max,
      example: ejemplo,
    }),
    IsOptional(),
    Type(() => Number),
    IsInt({ message: 'Debe ser un número entero' }),
    Min(1, { message: 'Debe ser 1 o mayor' }),
    Max(max, { message: `Máximo ${max} por página` }),
  );
}
