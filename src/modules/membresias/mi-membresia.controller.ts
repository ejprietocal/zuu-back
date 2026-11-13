import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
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
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { SolicitarMembresiaDto } from './dto/membresias.dto.js';
import { MembresiaDto, MiMembresiaDto } from './dto/membresias-respuestas.dto.js';
import { MembresiasService } from './membresias.service.js';

/**
 * «Mi membresía» de quienes ofrecen algo en la plataforma. La membresía es siempre la del usuario de la sesión (nunca por un
 * id de la URL) y el rol se comprueba también en la base.
 */
@ApiTags('Membresías')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
@ApiForbiddenResponse({
  description: 'SIN_PERMISO (solo vendedores, anfitriones, profesionales y transportadores con el rol vigente) o USUARIO_INACTIVO',
  type: ErrorApiDto,
})
@Roles('vendedor', 'anfitrion', 'profesional', 'transportador')
@Controller('membresias')
export class MiMembresiaController {
  constructor(private readonly membresias: MembresiasService) {}

  @Get('mia')
  @ApiOperation({
    summary: 'Mi membresía',
    description:
      'Estado y vigencia, si mi perfil es visible hoy, la solicitud abierta, el historial de pagos y el uso de mis límites ' +
      '(publicaciones activas, fotos y video).',
  })
  @ApiOkResponse({ type: MiMembresiaDto })
  mia(@UsuarioActual() usuario: UsuarioAutenticado): Promise<MiMembresiaDto> {
    return this.membresias.mia(usuario.id);
  }

  @Post('solicitudes')
  @ApiOperation({
    summary: 'Solicitar una membresía',
    description:
      'Pide un plan activo que incluya mi rol. Una sola solicitud abierta a la vez. Si ya tengo una membresía vigente con ' +
      'otro plan es un cambio de nivel; con el mismo plan vigente responde `MEMBRESIA_VIGENTE`.',
  })
  @ApiCreatedResponse({ type: MembresiaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'PLAN_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'PLAN_NO_DISPONIBLE, SOLICITUD_EXISTENTE o MEMBRESIA_VIGENTE',
    type: ErrorApiDto,
  })
  solicitar(@UsuarioActual() usuario: UsuarioAutenticado, @Body() dto: SolicitarMembresiaDto): Promise<MembresiaDto> {
    return this.membresias.solicitar(usuario.id, dto);
  }

  @Delete('solicitudes/mia')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Retirar mi solicitud abierta' })
  @ApiNoContentResponse({ description: 'Solicitud retirada.' })
  @ApiNotFoundResponse({ description: 'SIN_SOLICITUD', type: ErrorApiDto })
  retirarSolicitud(@UsuarioActual() usuario: UsuarioAutenticado): Promise<void> {
    return this.membresias.retirarSolicitud(usuario.id);
  }
}
