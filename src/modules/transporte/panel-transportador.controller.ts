import { Body, Controller, Get, Param, Patch, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { CambiosSolicitudFleteDto, CambiosTransportadorDto, FiltroSolicitudesFleteDto } from './dto/transporte.dto.js';
import { SolicitudFleteDto, TransportadorGestionDto } from './dto/transporte-respuestas.dto.js';
import { PanelTransportadorService } from './panel-transportador.service.js';

/**
 * Panel del transportador: administra SU perfil público y SU bandeja de solicitudes de flete (el de la sesión; nunca por un
 * id de la URL). El rol se comprueba también en la base. Una solicitud de otro transportador responde 404, no 403.
 */
@ApiTags('Transportador')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo transportadores con el rol vigente) o USUARIO_INACTIVO', type: ErrorApiDto })
@Roles('transportador')
@Controller('transportador')
export class PanelTransportadorController {
  constructor(private readonly panel: PanelTransportadorService) {}

  @Get('perfil')
  @ApiOperation({
    summary: 'Mi perfil de transporte',
    description:
      'Siempre devuelve el perfil propio con su estado (`visible`, `incompleto`, `sin_membresia`, `desactivado`) y lo que le ' +
      'falta. Si el usuario tiene el rol y aún no tiene perfil, lo crea vacío con su municipio y su teléfono (200, no 201).',
  })
  @ApiOkResponse({ type: TransportadorGestionDto })
  miPerfil(@UsuarioActual() usuario: UsuarioAutenticado): Promise<TransportadorGestionDto> {
    return this.panel.miPerfil(usuario.id);
  }

  @Put('perfil')
  @ApiOperation({
    summary: 'Guardar mi perfil de transporte',
    description:
      'Reemplazo total de los campos editables y de las zonas. Un perfil incompleto se guarda igual (no sale en el directorio ' +
      'hasta completarse). Nunca cambia `activo`, `verificado`, el slug ni el dueño.',
  })
  @ApiOkResponse({ type: TransportadorGestionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo (`zonas.N` por zona)', type: ErrorApiDto })
  guardarMiPerfil(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() cambios: CambiosTransportadorDto,
  ): Promise<TransportadorGestionDto> {
    return this.panel.guardarMiPerfil(usuario.id, cambios);
  }

  @Get('solicitudes')
  @ApiOperation({
    summary: 'Bandeja de solicitudes de flete',
    description: 'Las más nuevas primero; paginado (20 por defecto, máx. 100). Filtro: `estado`.',
  })
  @ApiRespuestaPaginada(SolicitudFleteDto)
  solicitudes(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: FiltroSolicitudesFleteDto,
  ): Promise<Pagina<SolicitudFleteDto>> {
    return this.panel.solicitudes(usuario.id, filtro);
  }

  @Patch('solicitudes/:id')
  @ApiOperation({
    summary: 'Cambiar el estado o la nota de una solicitud',
    description: '`atendidaEn` se fija al pasar a `atendida` o `descartada` y se limpia al volver a `nueva`. Al menos un campo (`SIN_CAMBIOS`).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: SolicitudFleteDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'SOLICITUD_NO_ENCONTRADA (no existe o es de otro transportador)', type: ErrorApiDto })
  actualizarSolicitud(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cambio: CambiosSolicitudFleteDto,
  ): Promise<SolicitudFleteDto> {
    return this.panel.actualizarSolicitud(usuario.id, id, cambio);
  }
}
