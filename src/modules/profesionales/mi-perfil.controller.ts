import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { CambiosPerfilDto } from './dto/profesionales.dto.js';
import { PerfilProfesionalDto } from './dto/profesionales-respuestas.dto.js';
import { MiPerfilService } from './mi-perfil.service.js';

/**
 * Ficha propia del profesional. La ficha sale de la sesión, nunca de la URL. No hay `GET /profesionales/:id` en 2A; si se
 * agrega, debe declararse DESPUÉS de este controlador (el módulo lo registra antes) para que `mi-perfil` no se tome por `:id`.
 */
@ApiTags('Profesionales')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
@ApiForbiddenResponse({
  description: 'SIN_PERMISO (solo profesionales con el rol vigente) o USUARIO_INACTIVO',
  type: ErrorApiDto,
})
@Roles('profesional')
@Controller('profesionales/mi-perfil')
export class MiPerfilController {
  constructor(private readonly miPerfil: MiPerfilService) {}

  @Get()
  @ApiOperation({
    summary: 'Mi ficha',
    description:
      'Siempre devuelve la ficha propia, aunque esté incompleta, en revisión o desactivada. Si el usuario tiene el rol y ' +
      'aún no tiene ficha, la crea vacía (200, no 201). Nunca responde `SIN_PERFIL`.',
  })
  @ApiOkResponse({ type: PerfilProfesionalDto })
  verMiPerfil(@UsuarioActual() usuario: UsuarioAutenticado): Promise<PerfilProfesionalDto> {
    return this.miPerfil.obtener(usuario.id);
  }

  @Put()
  @ApiOperation({
    summary: 'Guardar mi ficha',
    description:
      'Reemplazo total de los campos editables, en una transacción. Los servicios con `id` propio se actualizan, los demás ' +
      'se crean y los que no llegan se dan de baja (los ids sobreviven a cada guardado). Una ficha incompleta pasa a ' +
      '`en_revision`; una publicada sigue publicada. Responde la ficha re-leída de la base.',
  })
  @ApiOkResponse({ type: PerfilProfesionalDto })
  @ApiBadRequestResponse({
    description:
      'VALIDACION_FALLIDA con `detalles` por campo (`servicios.1.precio`, `disponibilidad.horaFin`, `municipiosAtencionIds.2`…)',
    type: ErrorApiDto,
  })
  guardarMiPerfil(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() cambios: CambiosPerfilDto,
  ): Promise<PerfilProfesionalDto> {
    return this.miPerfil.guardar(usuario.id, cambios);
  }
}
