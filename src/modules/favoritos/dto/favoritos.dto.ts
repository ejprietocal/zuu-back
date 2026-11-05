import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsString, MaxLength, ValidateNested } from 'class-validator';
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

/** Cuerpo de `POST /listas-recurrentes` (crea) y de `PUT /listas-recurrentes/:id` (reemplaza nombre y renglones). */
export class GuardarListaDto {
  @ApiProperty({
    example: 'Pedido mensual de la finca',
    description: 'Obligatorio, sin contar espacios (si llega vacío: `NOMBRE_REQUERIDO`).',
  })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  nombre: string;

  @ApiProperty({ type: [NuevoPedidoItemDto], description: 'Producto, unidad y cantidad de cada renglón.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayNotEmpty({ message: 'Agrega al menos un producto' })
  @ArrayMaxSize(100, { message: 'Máximo 100 productos por lista' })
  @ValidateNested({ each: true })
  @Type(() => NuevoPedidoItemDto)
  items: NuevoPedidoItemDto[];
}
