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
  /**
   * Foto de portada. Si el administrador subió una: ruta desde la raíz del dominio de la API
   * (`/api/v1/categorias/{slug}/imagen?v={version}`; `v` cambia con cada foto). Si no, el enlace guardado (http/https) tal
   * cual. `null` = sin foto (el front dibuja la ilustración).
   */
  imagen: string | null;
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
