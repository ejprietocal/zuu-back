import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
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
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import {
  ControlTransportadorDto,
  FiltroSolicitudesFleteAdminDto,
  FiltroTransportadoresAdminDto,
} from './dto/transporte.dto.js';
import { SolicitudFleteDto, TransportadorGestionDto } from './dto/transporte-respuestas.dto.js';
import { TransporteAdminService } from './transporte-admin.service.js';

/**
 * Administración de Transporte. Vive en el módulo `transporte` (y no en `admin`) para no acoplar los dos módulos; solo el rol
 * `admin` llega a la lógica. Contrato: docs/contrato-transporte.md (§7).
 */
@ApiTags('Admin · Transporte')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin/transporte')
export class TransporteAdminController {
  constructor(private readonly transporte: TransporteAdminService) {}

  @Get('transportadores')
  @ApiOperation({
    summary: 'Listar transportadores',
    description:
      'Todos, con su estado derivado. Primero los completos sin verificar; paginado (20 por defecto, máx. 100). Filtros: `q`, ' +
      '`estado`, `verificado`, `activo`. Cada fila trae `planVigente` y las solicitudes nuevas y totales.',
  })
  @ApiRespuestaPaginada(TransportadorGestionDto)
  listar(@Query() filtro: FiltroTransportadoresAdminDto): Promise<Pagina<TransportadorGestionDto>> {
    return this.transporte.listar(filtro);
  }

  @Patch('transportadores/:id')
  @ApiOperation({
    summary: 'Verificar o activar un transportador',
    description: '`{ verificado?, activo? }` en una sola operación. Verificar exige el perfil completo; desactivar lo saca del directorio sin borrar nada.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: TransportadorGestionDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'TRANSPORTADOR_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'PERFIL_INCOMPLETO (con `detalles` de lo que falta)', type: ErrorApiDto })
  controlar(@Param('id') id: string, @Body() cambio: ControlTransportadorDto): Promise<TransportadorGestionDto> {
    return this.transporte.controlar(id, cambio);
  }

  @Get('solicitudes')
  @ApiOperation({
    summary: 'Solicitudes de flete (todas)',
    description: 'Solo lectura. Las más nuevas primero; paginado (20 por defecto, máx. 100). Filtros: `estado`, `transportadorId`.',
  })
  @ApiRespuestaPaginada(SolicitudFleteDto)
  solicitudes(@Query() filtro: FiltroSolicitudesFleteAdminDto): Promise<Pagina<SolicitudFleteDto>> {
    return this.transporte.solicitudes(filtro);
  }
}
