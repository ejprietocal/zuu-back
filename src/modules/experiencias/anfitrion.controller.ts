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
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { AnfitrionService } from './anfitrion.service.js';
import {
  ActivarExperienciaDto,
  CambiosEstablecimientoDto,
  CambiosExperienciaDto,
  CambiosSolicitudDto,
  FiltroSolicitudesDto,
} from './dto/experiencias.dto.js';
import {
  EstablecimientoGestionDto,
  ExperienciaDto,
  ResumenAnfitrionDto,
  SolicitudDto,
} from './dto/experiencias-respuestas.dto.js';

/**
 * Panel del anfitrión: administra SU establecimiento (el de la sesión; nunca por un id de la URL). El rol se comprueba
 * también en la base. Un `:id` de otro establecimiento responde 404, no 403.
 */
@ApiTags('Anfitrión')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
@ApiForbiddenResponse({
  description: 'SIN_PERMISO (solo anfitriones con el rol vigente) o USUARIO_INACTIVO',
  type: ErrorApiDto,
})
@Roles('anfitrion')
@Controller('anfitrion')
export class AnfitrionController {
  constructor(private readonly anfitrion: AnfitrionService) {}

  @Get('establecimiento')
  @ApiOperation({
    summary: 'Mi establecimiento',
    description:
      'Siempre devuelve el establecimiento propio (en revisión, publicado o suspendido) con todas sus experiencias y la ' +
      'completitud. Si el usuario tiene el rol y aún no tiene establecimiento, lo crea vacío (200, no 201).',
  })
  @ApiOkResponse({ type: EstablecimientoGestionDto })
  miEstablecimiento(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EstablecimientoGestionDto> {
    return this.anfitrion.miEstablecimiento(usuario.id);
  }

  @Put('establecimiento')
  @ApiOperation({
    summary: 'Guardar mi establecimiento',
    description:
      'Reemplazo total de los campos editables. Nunca cambia estado, plan, validación, destacado, tienda ni dueño. Si el ' +
      'establecimiento está publicado y el cambio lo dejaría incompleto, responde `PERFIL_INCOMPLETO` y no guarda nada.',
  })
  @ApiOkResponse({ type: EstablecimientoGestionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'PERFIL_INCOMPLETO (estando publicado)', type: ErrorApiDto })
  guardarMiEstablecimiento(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() cambios: CambiosEstablecimientoDto,
  ): Promise<EstablecimientoGestionDto> {
    return this.anfitrion.guardarMiEstablecimiento(usuario.id, cambios);
  }

  @Get('resumen')
  @ApiOperation({
    summary: 'Resumen del panel',
    description: 'Estado, vistas y contactos de los últimos 30 días, solicitudes nuevas y completitud del perfil.',
  })
  @ApiOkResponse({ type: ResumenAnfitrionDto })
  resumen(@UsuarioActual() usuario: UsuarioAutenticado): Promise<ResumenAnfitrionDto> {
    return this.anfitrion.resumen(usuario.id);
  }

  // ───────────── experiencias ─────────────

  @Get('experiencias')
  @ApiOperation({ summary: 'Mis experiencias', description: 'Todas, activas o no, por `orden` y título.' })
  @ApiOkResponse({ type: [ExperienciaDto] })
  experiencias(@UsuarioActual() usuario: UsuarioAutenticado): Promise<ExperienciaDto[]> {
    return this.anfitrion.experiencias(usuario.id);
  }

  @Post('experiencias')
  @ApiOperation({ summary: 'Crear una experiencia' })
  @ApiCreatedResponse({ type: ExperienciaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  crearExperiencia(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() cuerpo: CambiosExperienciaDto,
  ): Promise<ExperienciaDto> {
    return this.anfitrion.crearExperiencia(usuario.id, cuerpo);
  }

  @Put('experiencias/:id')
  @ApiOperation({
    summary: 'Guardar una experiencia',
    description: 'Reemplazo total de los campos editables (no cambia `destacada`).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ExperienciaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({
    description: 'EXPERIENCIA_NO_ENCONTRADA (no existe o es de otro establecimiento)',
    type: ErrorApiDto,
  })
  @ApiConflictResponse({
    description: 'PERFIL_INCOMPLETO (si dejaría sin experiencias activas a un establecimiento publicado)',
    type: ErrorApiDto,
  })
  guardarExperiencia(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cuerpo: CambiosExperienciaDto,
  ): Promise<ExperienciaDto> {
    return this.anfitrion.guardarExperiencia(usuario.id, id, cuerpo);
  }

  @Patch('experiencias/:id')
  @ApiOperation({ summary: 'Mostrar u ocultar una experiencia' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ExperienciaDto })
  @ApiNotFoundResponse({ description: 'EXPERIENCIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'PERFIL_INCOMPLETO (al ocultar la última experiencia activa de un establecimiento publicado)',
    type: ErrorApiDto,
  })
  activarExperiencia(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cuerpo: ActivarExperienciaDto,
  ): Promise<ExperienciaDto> {
    return this.anfitrion.activarExperiencia(usuario.id, id, cuerpo.activa);
  }

  @Delete('experiencias/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Eliminar una experiencia',
    description: 'Las solicitudes que la mencionaban conservan su texto (su `experienciaId` pasa a `null`).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Eliminada.' })
  @ApiNotFoundResponse({ description: 'EXPERIENCIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'PERFIL_INCOMPLETO (al eliminar la última experiencia activa de un establecimiento publicado)',
    type: ErrorApiDto,
  })
  async eliminarExperiencia(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id') id: string): Promise<void> {
    await this.anfitrion.eliminarExperiencia(usuario.id, id);
  }

  // ───────────── solicitudes ─────────────

  @Get('solicitudes')
  @ApiOperation({
    summary: 'Bandeja de solicitudes',
    description: 'Las más nuevas primero; paginado (20 por defecto, máx. 100). Filtros: `estado`, `experienciaId`.',
  })
  @ApiRespuestaPaginada(SolicitudDto)
  solicitudes(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: FiltroSolicitudesDto,
  ): Promise<Pagina<SolicitudDto>> {
    return this.anfitrion.solicitudes(usuario.id, filtro);
  }

  @Patch('solicitudes/:id')
  @ApiOperation({
    summary: 'Cambiar el estado o las notas de una solicitud',
    description: '`atendidaEn` se fija al pasar a `atendida` o `descartada`. Al menos un campo (`SIN_CAMBIOS`).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SolicitudDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({
    description: 'SOLICITUD_NO_ENCONTRADA (no existe o es de otro establecimiento)',
    type: ErrorApiDto,
  })
  actualizarSolicitud(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cambio: CambiosSolicitudDto,
  ): Promise<SolicitudDto> {
    return this.anfitrion.actualizarSolicitud(usuario.id, id, cambio);
  }
}
