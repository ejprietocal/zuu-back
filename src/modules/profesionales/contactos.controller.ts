import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { RegistrarContactoDto } from './dto/profesionales.dto.js';
import { ProfesionalesService } from './profesionales.service.js';

/** Límite de contactos por minuto y por IP (más estricto que el general). Se lee en cada petición para respetar el entorno. */
const LIMITE_CONTACTOS = (): number => Number.parseInt(process.env.THROTTLE_CONTACTOS_LIMIT ?? '', 10) || 30;

/** Registro de contactos: cualquier usuario con sesión (sin `@Roles`), incluido el administrador. */
@ApiTags('Profesionales')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
@Controller('profesionales')
export class ContactosController {
  constructor(private readonly profesionales: ProfesionalesService) {}

  @Post(':id/contactos')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: LIMITE_CONTACTOS, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Registrar un contacto',
    description:
      'Se llama al pulsar un canal (teléfono, correo o WhatsApp) en el modal de contacto, antes de abrir `tel:`, `mailto:` o ' +
      '`wa.me`. «Dispara y olvida»: el mismo usuario, canal y profesional dentro de una hora no duplica el evento y la ' +
      'respuesta es igual. `:id` es el `id` de la ficha que devuelve `GET /profesionales`.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la ficha del profesional (`id`, no `usuarioId`).' })
  @ApiNoContentResponse({ description: 'Registrado (o ya registrado en la última hora).' })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (canal ausente o inválido)', type: ErrorApiDto })
  @ApiForbiddenResponse({ description: 'USUARIO_INACTIVO', type: ErrorApiDto })
  @ApiNotFoundResponse({
    description: 'PROFESIONAL_NO_ENCONTRADO (no existe, no es UUID o no está publicada)',
    type: ErrorApiDto,
  })
  @ApiConflictResponse({ description: 'CONTACTO_PROPIO o NO_RECIBE_CONSULTAS', type: ErrorApiDto })
  @ApiTooManyRequestsResponse({ description: 'DEMASIADAS_SOLICITUDES', type: ErrorApiDto })
  registrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cuerpo: RegistrarContactoDto,
  ): Promise<void> {
    return this.profesionales.registrarContacto(usuario, id, cuerpo.canal);
  }
}
