import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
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
import { UsuarioDto } from '../usuarios/dto/usuario.dto.js';
import {
  ActualizarComisionConfigDto,
  AprobarAliadoDto,
  FiltroReporteDto,
  FiltroUsuariosAdminDto,
  ReglaComisionDto,
  ReporteParamDto,
} from './dto/admin.dto.js';

/** Esqueleto del contrato de administración. Solo el rol `admin` llega a la lógica. */
@ApiTags('Admin')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin')
export class AdminController {
  @Get('usuarios')
  @ApiPendiente('Listar usuarios', 'Paginado, con filtros por rol, estado y texto.')
  @ApiOkResponse({
    type: [UsuarioDto],
    description: 'Contrato objetivo: `{ data, meta }` de usuarios (hoy responde 501).',
  })
  usuarios(@Query() _filtro: FiltroUsuariosAdminDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Patch('aliados/:id/aprobar')
  @ApiPendiente(
    'Aprobar (o suspender) una tienda',
    'Una tienda `pendiente` pasa a `aprobado` y aparece en el marketplace.',
  )
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la tienda.' })
  @ApiOkResponse({ type: AliadoDto, description: 'Contrato objetivo (hoy responde 501).' })
  aprobarAliado(@Param('id', ParseUUIDPipe) _id: string, @Body() _decision: AprobarAliadoDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Put('comisiones/config')
  @ApiPendiente(
    'Configurar comisiones',
    'Reemplaza las reglas de comisión (por aliado, categoría, tipo de operación o global).',
  )
  @ApiOkResponse({ type: [ReglaComisionDto], description: 'Contrato objetivo (hoy responde 501).' })
  configurarComisiones(@Body() _config: ActualizarComisionConfigDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Get('reportes/:tipo')
  @ApiPendiente('Reportes', 'Tipos: ventas, comisiones, usuarios y aliados. Opcionalmente por periodo `YYYY-MM`.')
  @ApiParam({ name: 'tipo', enum: ['ventas', 'comisiones', 'usuarios', 'aliados'] })
  reporte(@Param() _param: ReporteParamDto, @Query() _filtro: FiltroReporteDto): never {
    throw new PendienteEtapa1Exception();
  }
}
