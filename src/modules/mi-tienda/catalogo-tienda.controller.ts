import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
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
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { CatalogoTiendaService } from './catalogo-tienda.service.js';
import { MAX_FILAS_IMPORTACION, MAX_SECCIONES } from './domain/catalogo.js';
import {
  AsignacionSeccionDto,
  FilaCatalogoExportadaDto,
  ImportacionDto,
  OrdenSeccionesDto,
  ResultadoAsignacionDto,
  ResultadoImportacionDto,
  SeccionCatalogoDto,
  SeccionEntradaDto,
} from './dto/catalogo.dto.js';
import { TiendaActual } from './tienda-actual.decorator.js';

/**
 * Catálogo propio de la tienda (`/mi-tienda/catalogo/*`): secciones, asignación de productos, carga masiva por archivo y
 * exportación. Como el resto de «mi tienda», todo se limita a la tienda de la sesión. Contrato: `docs/contrato-catalogo.md`.
 */
@ApiTags('Mi tienda (vendedor)')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo vendedores con tienda)', type: ErrorApiDto })
@Roles('vendedor')
@Controller('mi-tienda/catalogo')
export class CatalogoTiendaController {
  constructor(private readonly catalogo: CatalogoTiendaService) {}

  // ───────────── secciones ─────────────

  @Get('secciones')
  @ApiOperation({
    summary: 'Secciones de mi catálogo',
    description: 'En el orden de la vitrina, con cuántos productos tiene cada una (y cuántos están activos).',
  })
  @ApiOkResponse({ type: [SeccionCatalogoDto] })
  secciones(@TiendaActual() aliadoId: string): Promise<SeccionCatalogoDto[]> {
    return this.catalogo.secciones(aliadoId);
  }

  @Post('secciones')
  @ApiOperation({
    summary: 'Crear una sección',
    description: `Queda al final del orden. Nombre de 2 a 40 letras, sin repetir (tampoco con otras tildes o mayúsculas). Máximo ${MAX_SECCIONES} por tienda.`,
  })
  @ApiCreatedResponse({ type: SeccionCatalogoDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (`detalles.nombre`)', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'SECCION_DUPLICADA o LIMITE_SECCIONES', type: ErrorApiDto })
  crearSeccion(@TiendaActual() aliadoId: string, @Body() dto: SeccionEntradaDto): Promise<SeccionCatalogoDto> {
    return this.catalogo.crearSeccion(aliadoId, dto);
  }

  @Put('secciones/orden')
  @ApiOperation({
    summary: 'Ordenar las secciones',
    description:
      'Recibe TODAS las secciones de la tienda, cada una una vez, en el orden nuevo. Devuelve la lista ordenada.',
  })
  @ApiOkResponse({ type: [SeccionCatalogoDto] })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (`detalles.ids`)', type: ErrorApiDto })
  ordenar(@TiendaActual() aliadoId: string, @Body() dto: OrdenSeccionesDto): Promise<SeccionCatalogoDto[]> {
    return this.catalogo.ordenarSecciones(aliadoId, dto);
  }

  @Patch('secciones/:id')
  @ApiOperation({ summary: 'Renombrar una sección' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SeccionCatalogoDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (`detalles.nombre`)', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'SECCION_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'SECCION_DUPLICADA', type: ErrorApiDto })
  renombrar(
    @TiendaActual() aliadoId: string,
    @Param('id') id: string,
    @Body() dto: SeccionEntradaDto,
  ): Promise<SeccionCatalogoDto> {
    return this.catalogo.renombrarSeccion(aliadoId, id, dto);
  }

  @Delete('secciones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Eliminar una sección',
    description: 'Sus productos NO se borran: quedan sin sección («Otros productos» en la vitrina).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Sección eliminada.' })
  @ApiNotFoundResponse({ description: 'SECCION_NO_ENCONTRADA', type: ErrorApiDto })
  eliminar(@TiendaActual() aliadoId: string, @Param('id') id: string): Promise<void> {
    return this.catalogo.eliminarSeccion(aliadoId, id);
  }

  // ───────────── asignación ─────────────

  @Put('asignacion')
  @ApiOperation({
    summary: 'Mover productos a una sección',
    description: 'Hasta 500 productos de la tienda por vez; `seccionId: null` los deja sin sección. Todo o nada.',
  })
  @ApiOkResponse({ type: ResultadoAsignacionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({
    description: 'SECCION_NO_ENCONTRADA o PRODUCTO_NO_ENCONTRADO (alguno no es de la tienda)',
    type: ErrorApiDto,
  })
  asignar(@TiendaActual() aliadoId: string, @Body() dto: AsignacionSeccionDto): Promise<ResultadoAsignacionDto> {
    return this.catalogo.asignar(aliadoId, dto);
  }

  // ───────────── importación y exportación ─────────────

  @Post('importar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Importar productos (filas de un CSV)',
    description:
      `Hasta ${MAX_FILAS_IMPORTACION} filas por envío (el front parte los archivos grandes). Valida cada fila otra vez, crea ` +
      'las secciones que no existan y los productos válidos en una transacción, y responde el resultado por fila. Respeta ' +
      'el límite de publicaciones del plan: ver `excedente`.',
  })
  @ApiOkResponse({ type: ResultadoImportacionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (forma del cuerpo)', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'LIMITE_MEMBRESIA con `detalles` `{ limite, usadas, validos, cupo }` (solo con `excedente: rechazar`)',
    type: ErrorApiDto,
  })
  importar(@TiendaActual() aliadoId: string, @Body() dto: ImportacionDto): Promise<ResultadoImportacionDto> {
    return this.catalogo.importar(aliadoId, dto);
  }

  @Get('exportar')
  @ApiOperation({
    summary: 'Exportar mi catálogo',
    description:
      'Todos los productos de la tienda (activos e inactivos), uno por fila con su unidad principal, ordenados por sección. ' +
      'El front lo convierte en CSV con las mismas columnas de la plantilla.',
  })
  @ApiOkResponse({ type: [FilaCatalogoExportadaDto] })
  exportar(@TiendaActual() aliadoId: string): Promise<FilaCatalogoExportadaDto[]> {
    return this.catalogo.exportar(aliadoId);
  }
}
