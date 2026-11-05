import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiPendiente } from '../../common/decorators/api-pendiente.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { PendienteEtapa1Exception } from '../../common/exceptions/api-error.js';
import { AliadoDto } from '../aliados/dto/aliado.dto.js';
import { ProductoConAliadoDto } from '../productos/dto/producto.dto.js';
import {
  ActualizarInventarioDto,
  ActualizarPerfilTiendaDto,
  ActualizarProductoDto,
  CrearProductoDto,
  ResumenTiendaDto,
} from './dto/mi-tienda.dto.js';

/** Esqueleto del contrato «mi tienda» (panel del vendedor). Todo opera sobre la tienda del vendedor autenticado. */
@ApiTags('Mi tienda (vendedor)')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo vendedores)', type: ErrorApiDto })
@Roles('vendedor')
@Controller('mi-tienda')
export class MiTiendaController {
  @Get('resumen')
  @ApiPendiente(
    'Resumen del panel',
    'Ventas del periodo, pedidos recibidos, productos agotados o con bajo inventario, comisiones y visitas.',
  )
  @ApiOkResponse({ type: ResumenTiendaDto, description: 'Contrato objetivo (hoy responde 501).' })
  resumen(): never {
    throw new PendienteEtapa1Exception();
  }

  @Get()
  @ApiPendiente('Perfil de mi tienda')
  @ApiOkResponse({ type: AliadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  perfil(): never {
    throw new PendienteEtapa1Exception();
  }

  @Put()
  @ApiPendiente('Actualizar el perfil de mi tienda', 'Descripción, contacto, horario y métodos de pago.')
  @ApiOkResponse({ type: AliadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  actualizarPerfil(@Body() _perfil: ActualizarPerfilTiendaDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Get('productos')
  @ApiPendiente('Mis productos', 'Incluye los inactivos.')
  @ApiOkResponse({ type: [ProductoConAliadoDto], description: 'Contrato objetivo (hoy responde 501).' })
  productos(): never {
    throw new PendienteEtapa1Exception();
  }

  @Post('productos')
  @ApiPendiente('Crear un producto', 'Con sus unidades, precios por volumen e inventario inicial.')
  @ApiCreatedResponse({ type: ProductoConAliadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  crearProducto(@Body() _producto: CrearProductoDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Put('productos/:id')
  @ApiPendiente('Actualizar un producto')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ProductoConAliadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  actualizarProducto(@Param('id', ParseUUIDPipe) _id: string, @Body() _producto: ActualizarProductoDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Delete('productos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiPendiente('Eliminar un producto', 'Los productos con pedidos asociados solo se desactivan.')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Contrato objetivo (hoy responde 501).' })
  eliminarProducto(@Param('id', ParseUUIDPipe) _id: string): never {
    throw new PendienteEtapa1Exception();
  }

  @Patch('inventario/:id')
  @ApiPendiente(
    'Actualizar inventario',
    '`:id` es el UUID de la unidad del producto. Fija la fecha de actualización que ve el comprador.',
  )
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la unidad de comercialización.' })
  @ApiOkResponse({ type: ProductoConAliadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  actualizarInventario(@Param('id', ParseUUIDPipe) _id: string, @Body() _inventario: ActualizarInventarioDto): never {
    throw new PendienteEtapa1Exception();
  }
}
