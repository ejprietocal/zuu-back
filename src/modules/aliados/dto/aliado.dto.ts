import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { BooleanoQuery } from '../../../common/decorators/booleano-query.decorator.js';
import type { EstadoAliado, MetodoPago } from '../../../common/types/dominio.js';
import { AliadoResumenDto } from './aliado-resumen.dto.js';

export class AliadoCoberturaDto {
  municipioId: string;
  /** Costo de envío por pedido hasta ese municipio, en COP. */
  costoEnvio: number;
  diasEntrega: number;
}

/** Aliado = tienda de un vendedor en el marketplace. */
export class AliadoDto extends AliadoResumenDto {
  usuarioId: string;
  descripcion: string;
  direccion: string;
  telefono: string;
  email: string;
  horario: string;
  metodosPago: MetodoPago[];
  cobertura: AliadoCoberturaDto[];
  categoriaIds: string[];
  estado: EstadoAliado;
  visitas: number;
  lat: number;
  lng: number;
  creadoEn: string;
}

export class CalificacionDto {
  id: string;
  aliadoId: string;
  productoId?: string;
  compradorId: string;
  compradorNombre: string;
  /** De 1 a 5. */
  puntaje: number;
  comentario: string;
  creadoEn: string;
}

export class FiltroAliadosDto {
  @ApiPropertyOptional({
    description: 'Texto a buscar en nombre, descripción y municipio (tolera tildes).',
    example: 'avicola',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  @Type(() => String)
  q?: string;

  @ApiPropertyOptional({ description: 'Slug de la categoría en la que vende.', example: 'avicultura' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  categoria?: string;

  @ApiPropertyOptional({ description: 'UUID del departamento donde está la tienda.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  departamento?: string;

  @ApiPropertyOptional({ description: 'UUID de un municipio al que la tienda entrega.', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipio?: string;

  @ApiPropertyOptional({ description: 'Solo tiendas verificadas con calificación de 4 o más.' })
  @BooleanoQuery()
  destacados?: boolean;
}
