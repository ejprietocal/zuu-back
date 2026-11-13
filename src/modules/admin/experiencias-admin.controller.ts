import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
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
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import {
  CambiosEstablecimientoDto,
  CambiosExperienciaDto,
  CambiosSolicitudDto,
  ControlEstablecimientoDto,
  FiltroEstablecimientosAdminDto,
  FiltroSolicitudesAdminDto,
} from '../experiencias/dto/experiencias.dto.js';
import {
  EstablecimientoAdminDto,
  EstablecimientoGestionDto,
  ExperienciaDto,
  SolicitudDto,
} from '../experiencias/dto/experiencias-respuestas.dto.js';
import { ExperienciasAdminService } from './experiencias-admin.service.js';

/**
 * Administración de Zu-Agroo Experiencias. Solo el rol `admin` llega a la lógica; cualquier otro recibe `SIN_PERMISO`.
 * Contrato: docs/contrato-experiencias.md (M1–M10).
 */
@ApiTags('Admin · Experiencias')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin/experiencias')
export class ExperienciasAdminController {
  constructor(private readonly experiencias: ExperienciasAdminService) {}

  // ───────────── establecimientos ─────────────

  @Get('establecimientos')
  @ApiOperation({
    summary: 'Listar establecimientos',
    description:
      'Todos, sea cual sea su estado. Los pendientes primero; paginado (20 por defecto, máx. 100). Filtros: `q`, `estado`, ' +
      '`tipo`, `verificado`, `departamentoId`, `sinPropietario`. Cada fila trae `planVigente` (el plan de la membresía del dueño).',
  })
  @ApiRespuestaPaginada(EstablecimientoAdminDto)
  listar(@Query() filtro: FiltroEstablecimientosAdminDto): Promise<Pagina<EstablecimientoAdminDto>> {
    return this.experiencias.listar(filtro);
  }

  @Get('establecimientos/:id')
  @ApiOperation({
    summary: 'Ver un establecimiento',
    description: 'Vista completa: perfil, dueño, completitud y todas sus experiencias.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: EstablecimientoGestionDto })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO', type: ErrorApiDto })
  obtener(@Param('id') id: string): Promise<EstablecimientoGestionDto> {
    return this.experiencias.obtener(id);
  }

  @Post('establecimientos')
  @ApiOperation({
    summary: 'Crear un establecimiento',
    description: 'Queda en `pendiente` y sin dueño (se publica y se le asigna dueño con `PATCH`).',
  })
  @ApiCreatedResponse({ type: EstablecimientoGestionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  crear(@Body() cuerpo: CambiosEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    return this.experiencias.crear(cuerpo);
  }

  @Put('establecimientos/:id')
  @ApiOperation({
    summary: 'Guardar un establecimiento',
    description:
      'Reemplazo total de los campos editables. Si está publicado y el cambio lo dejaría incompleto responde `PERFIL_INCOMPLETO`: ' +
      'suspéndelo antes.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: EstablecimientoGestionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'PERFIL_INCOMPLETO (estando publicado)', type: ErrorApiDto })
  guardar(@Param('id') id: string, @Body() cuerpo: CambiosEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    return this.experiencias.guardar(id, cuerpo);
  }

  @Patch('establecimientos/:id')
  @ApiOperation({
    summary: 'Publicar, suspender, validar, tienda y dueño',
    description:
      'Un único PATCH con al menos un campo (`SIN_CAMBIOS`). `estado: publicado` exige perfil completo; `estado: suspendido` ' +
      'exige `motivo` (5 a 300 caracteres). `verificado` = información validada (no es una certificación oficial). El plan y la ' +
      'insignia «Destacado» ya no se editan aquí: salen de la membresía del dueño. `aliadoId` y `usuarioId` aceptan `null` para soltar.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: EstablecimientoGestionDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO o ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'PERFIL_INCOMPLETO o PROPIETARIO_NO_VALIDO', type: ErrorApiDto })
  controlar(@Param('id') id: string, @Body() cuerpo: ControlEstablecimientoDto): Promise<EstablecimientoGestionDto> {
    return this.experiencias.controlar(id, cuerpo);
  }

  // ───────────── experiencias ─────────────

  @Post('establecimientos/:id/experiencias')
  @ApiOperation({ summary: 'Crear una experiencia en un establecimiento' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID del establecimiento.' })
  @ApiCreatedResponse({ type: ExperienciaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO', type: ErrorApiDto })
  crearExperiencia(@Param('id') id: string, @Body() cuerpo: CambiosExperienciaDto): Promise<ExperienciaDto> {
    return this.experiencias.crearExperiencia(id, cuerpo);
  }

  @Put('experiencias/:id')
  @ApiOperation({ summary: 'Guardar una experiencia', description: 'Reemplazo total de los campos editables.' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ExperienciaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'EXPERIENCIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'PERFIL_INCOMPLETO (si dejaría sin experiencias activas a un establecimiento publicado)',
    type: ErrorApiDto,
  })
  guardarExperiencia(@Param('id') id: string, @Body() cuerpo: CambiosExperienciaDto): Promise<ExperienciaDto> {
    return this.experiencias.guardarExperiencia(id, cuerpo);
  }

  @Delete('experiencias/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar una experiencia' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Eliminada.' })
  @ApiNotFoundResponse({ description: 'EXPERIENCIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'PERFIL_INCOMPLETO (al eliminar la última experiencia activa de un establecimiento publicado)',
    type: ErrorApiDto,
  })
  async eliminarExperiencia(@Param('id') id: string): Promise<void> {
    await this.experiencias.eliminarExperiencia(id);
  }

  // ───────────── solicitudes ─────────────

  @Get('solicitudes')
  @ApiOperation({
    summary: 'Bandeja global de solicitudes',
    description:
      'Las más nuevas primero; paginado (20 por defecto, máx. 100). Filtros: `estado`, `establecimientoId`, `experienciaId`.',
  })
  @ApiRespuestaPaginada(SolicitudDto)
  solicitudes(@Query() filtro: FiltroSolicitudesAdminDto): Promise<Pagina<SolicitudDto>> {
    return this.experiencias.solicitudes(filtro);
  }

  @Patch('solicitudes/:id')
  @ApiOperation({ summary: 'Cambiar el estado o las notas de una solicitud' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SolicitudDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'SOLICITUD_NO_ENCONTRADA', type: ErrorApiDto })
  actualizarSolicitud(@Param('id') id: string, @Body() cambio: CambiosSolicitudDto): Promise<SolicitudDto> {
    return this.experiencias.actualizarSolicitud(id, cambio);
  }
}
