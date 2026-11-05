import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { FavoritoAlternadoDto, GuardarListaDto, ListaRecurrenteDto } from './dto/favoritos.dto.js';
import { FavoritosService } from './favoritos.service.js';

/** Favoritos y listas recurrentes del comprador de la sesión. */
@ApiTags('Favoritos y listas')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO', type: ErrorApiDto })
@Roles('comprador')
@Controller()
export class FavoritosController {
  constructor(private readonly favoritos: FavoritosService) {}

  @Get('favoritos')
  @ApiOperation({
    summary: 'Mis productos favoritos',
    description: 'UUID de los productos marcados como favoritos (usa `GET /productos?ids=…` para traer sus datos).',
  })
  @ApiOkResponse({ type: [String] })
  listarFavoritos(@UsuarioActual() usuario: UsuarioAutenticado): Promise<string[]> {
    return this.favoritos.favoritos(usuario);
  }

  @Put('favoritos/:productoId')
  @ApiOperation({
    summary: 'Alternar un favorito',
    description: 'Agrega el producto a favoritos o lo quita si ya estaba. Responde cómo quedó.',
  })
  @ApiParam({ name: 'productoId', format: 'uuid' })
  @ApiOkResponse({ type: FavoritoAlternadoDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  alternar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('productoId', ParseUUIDPipe) productoId: string,
  ): Promise<FavoritoAlternadoDto> {
    return this.favoritos.alternar(usuario, productoId);
  }

  @Get('listas-recurrentes')
  @ApiOperation({ summary: 'Mis listas recurrentes', description: 'Las más antiguas primero, con sus renglones.' })
  @ApiOkResponse({ type: [ListaRecurrenteDto] })
  listas(@UsuarioActual() usuario: UsuarioAutenticado): Promise<ListaRecurrenteDto[]> {
    return this.favoritos.listas(usuario);
  }

  @Post('listas-recurrentes')
  @ApiOperation({
    summary: 'Crear una lista recurrente',
    description: 'Siempre crea una lista nueva; para modificar una existente usa `PUT /listas-recurrentes/{id}`.',
  })
  @ApiCreatedResponse({ type: ListaRecurrenteDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA o NOMBRE_REQUERIDO', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO (un renglón no existe)', type: ErrorApiDto })
  crearLista(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() lista: GuardarListaDto,
  ): Promise<ListaRecurrenteDto> {
    return this.favoritos.crearLista(usuario, lista);
  }

  @Put('listas-recurrentes/:id')
  @ApiOperation({
    summary: 'Actualizar una lista recurrente',
    description: 'Reemplaza el nombre y todos los renglones de una lista propia.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ListaRecurrenteDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA o NOMBRE_REQUERIDO', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'LISTA_NO_ENCONTRADA o PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  actualizarLista(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() lista: GuardarListaDto,
  ): Promise<ListaRecurrenteDto> {
    return this.favoritos.actualizarLista(usuario, id, lista);
  }

  @Delete('listas-recurrentes/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Eliminar una lista recurrente',
    description: 'Idempotente: si la lista no existe (o no es tuya) responde 204 igual y no toca nada.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Lista eliminada.' })
  eliminarLista(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.favoritos.eliminarLista(usuario, id);
  }
}
