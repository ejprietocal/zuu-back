import { Controller, Get, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Publica } from '../../common/decorators/public.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { FiltroProfesionalesDto } from './dto/profesionales.dto.js';
import { ProfesionalDto } from './dto/profesionales-respuestas.dto.js';
import { ProfesionalesService } from './profesionales.service.js';

/**
 * Directorio público. El repo solo tiene `@Publica()` (fija `true`) y ningún decorador que la revoque por método; por eso
 * las rutas privadas (`mi-perfil`, contactos) van en otros controladores del mismo módulo. En ruta pública un token ausente
 * o inválido sigue sin `req.user`: el visitante no recibe 401.
 */
@ApiTags('Profesionales')
@Publica()
@Controller('profesionales')
export class ProfesionalesPublicoController {
  constructor(private readonly profesionales: ProfesionalesService) {}

  @Get()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Directorio de profesionales',
    description:
      'Fichas publicadas (activas, verificadas y completas) ordenadas por calificación; lista completa, tope 300, sin paginar. ' +
      'La sesión es OPCIONAL y cambia la respuesta: con un token válido `telefono` y `email` vienen llenos; sin token, o con ' +
      'uno vencido o inválido, valen `null` (no hay 401). La respuesta no se guarda en caché (`Cache-Control: no-store`, `Vary: Authorization`).',
  })
  @ApiOkResponse({ type: [ProfesionalDto] })
  @ApiBadRequestResponse({
    description: 'VALIDACION_FALLIDA (especialidad, municipio o q inválidos)',
    type: ErrorApiDto,
  })
  @ApiTooManyRequestsResponse({ description: 'DEMASIADAS_SOLICITUDES', type: ErrorApiDto })
  listar(
    @Query() filtro: FiltroProfesionalesDto,
    @Res({ passthrough: true }) res: Response,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ): Promise<ProfesionalDto[]> {
    res.setHeader('Cache-Control', 'no-store');
    res.vary('Authorization');
    return this.profesionales.listar(filtro, usuario);
  }
}
