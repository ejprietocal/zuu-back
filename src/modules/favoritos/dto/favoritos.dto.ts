import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { NuevoPedidoItemDto } from '../../pedidos/dto/pedido.dto.js';

export class ListaRecurrenteDto {
  id: string;
  nombre: string;
  items: NuevoPedidoItemDto[];
}

export class FavoritoAlternadoDto {
  /** `true` si el producto quedó como favorito; `false` si se quitó. */
  favorito: boolean;
}

export class GuardarListaDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Si se envía, actualiza esa lista; si no, crea una nueva.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  id?: string;

  @ApiProperty({ example: 'Pedido mensual de la finca' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Ponle un nombre a la lista' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  nombre: string;

  @ApiProperty({ type: [NuevoPedidoItemDto] })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayNotEmpty({ message: 'Agrega al menos un producto' })
  @ValidateNested({ each: true })
  @Type(() => NuevoPedidoItemDto)
  items: NuevoPedidoItemDto[];
}
