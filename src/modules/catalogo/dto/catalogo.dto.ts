import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class CategoriaDto {
  id: string;
  /** Identificador legible para URLs y filtros: `avicultura`, `ganaderia`… */
  slug: string;
  nombre: string;
  descripcion: string;
  /** Nombre de ícono lucide que dibuja el front. */
  icono: string;
}

export class DepartamentoDto {
  id: string;
  nombre: string;
  /** Código DANE de 2 dígitos. */
  codigoDane: string;
}

export class MunicipioDetalleDto {
  id: string;
  departamentoId: string;
  nombre: string;
  /** Código DANE de 5 dígitos. */
  codigoDane: string;
  lat: number;
  lng: number;
  departamentoNombre: string;
}

export class FiltroMunicipiosDto {
  @ApiPropertyOptional({ description: 'Solo los municipios de este departamento (UUID).', format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  departamento?: string;
}
