import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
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
import { FavoritoAlternadoDto, GuardarListaDto, ListaRecurrenteDto } from './dto/favoritos.dto.js';

/** Esqueleto del contrato de favoritos y listas recurrentes del comprador. */
@ApiTags('Favoritos y listas')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO', type: ErrorApiDto })
@Roles('comprador')
@Controller()
export class FavoritosController {
  @Get('favoritos')
  @ApiPendiente('Mis productos favoritos', 'Devuelve los UUID de los productos marcados como favoritos.')
  @ApiOkResponse({ type: [String], description: 'Contrato objetivo (hoy responde 501).' })
  favoritos(): never {
    throw new PendienteEtapa1Exception();
  }

  @Put('favoritos/:productoId')
  @ApiPendiente('Alternar un favorito', 'Agrega o quita el producto de favoritos.')
  @ApiParam({ name: 'productoId', format: 'uuid' })
  @ApiOkResponse({ type: FavoritoAlternadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  alternar(@Param('productoId', ParseUUIDPipe) _productoId: string): never {
    throw new PendienteEtapa1Exception();
  }

  @Get('listas-recurrentes')
  @ApiPendiente('Mis listas recurrentes')
  @ApiOkResponse({ type: [ListaRecurrenteDto], description: 'Contrato objetivo (hoy responde 501).' })
  listas(): never {
    throw new PendienteEtapa1Exception();
  }

  @Post('listas-recurrentes')
  @ApiPendiente('Guardar una lista recurrente', 'Crea la lista o, si se envía `id`, la actualiza.')
  @ApiCreatedResponse({ type: ListaRecurrenteDto, description: 'Contrato objetivo (hoy responde 501).' })
  guardarLista(@Body() _lista: GuardarListaDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Delete('listas-recurrentes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiPendiente('Eliminar una lista recurrente')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Contrato objetivo (hoy responde 501).' })
  eliminarLista(@Param('id', ParseUUIDPipe) _id: string): never {
    throw new PendienteEtapa1Exception();
  }
}
