import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
} from '@nestjs/common';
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
import { RecibirFoto, type ArchivoSubido } from '../../common/archivos/subida-foto.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { CambiosConfigPortadaDto, CambiosSlideDto, NuevoSlideDto, OrdenPortadaDto } from './dto/portada.dto.js';
import { PortadaAdminDto, SlideAdminDto } from './dto/portada-respuestas.dto.js';
import { PortadaAdminService } from './portada-admin.service.js';

const PARAM_ID = { name: 'id', format: 'uuid', description: 'UUID de la diapositiva.' } as const;
const VALIDACION = {
  description:
    'VALIDACION_FALLIDA con `detalles` por campo: `titulo` («Escribe el título», «Máximo 80 caracteres»), ' +
    '`tituloDestacado` (máx. 60), `descripcion` (máx. 240), `textoBoton` (máx. 30; «Escribe también el texto del botón»), ' +
    '`enlaceBoton` (máx. 300, formato; «Escribe también el enlace del botón»), `activo`.',
  type: ErrorApiDto,
} as const;

/**
 * Carrusel de la portada: configuración, diapositivas y su foto de fondo. Solo el rol `admin` llega a la lógica; cualquier
 * otro recibe `SIN_PERMISO`. El público lo lee en `GET /portada` y la foto subida en `GET /portada/slides/:id/imagen`.
 */
@ApiTags('Admin · Portada')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin/portada')
export class PortadaAdminController {
  constructor(private readonly portada: PortadaAdminService) {}

  @Get()
  @ApiOperation({
    summary: 'Carrusel de la portada (todas las diapositivas)',
    description:
      'Configuración y TODAS las diapositivas (activas e inactivas) en orden (`orden` 1..n). `imagen` es la misma que ve el ' +
      'público; `origenImagen` dice si es una foto `subida` o un `enlace`; tipo, peso y fecha solo vienen con foto subida.',
  })
  @ApiOkResponse({ type: PortadaAdminDto })
  obtener(): Promise<PortadaAdminDto> {
    return this.portada.portada();
  }

  @Patch('config')
  @ApiOperation({
    summary: 'Intervalo y avance automático',
    description:
      'Al menos uno (`SIN_CAMBIOS` si no): `intervaloSegundos` entero de 3 a 30 («El intervalo va de 3 a 30 segundos») y/o ' +
      '`autoplay`. Devuelve el carrusel completo.',
  })
  @ApiOkResponse({ type: PortadaAdminDto })
  @ApiBadRequestResponse({
    description: 'SIN_CAMBIOS o VALIDACION_FALLIDA con `detalles` por campo',
    type: ErrorApiDto,
  })
  guardarConfig(@Body() cuerpo: CambiosConfigPortadaDto): Promise<PortadaAdminDto> {
    return this.portada.guardarConfig(cuerpo);
  }

  @Put('orden')
  @ApiOperation({
    summary: 'Reordenar las diapositivas',
    description:
      '`ids` = los id de TODAS las diapositivas, cada uno una vez, en el orden nuevo. Si falta alguna, sobra o se repite: ' +
      '`VALIDACION_FALLIDA` con `detalles.ids`. Devuelve el carrusel completo con el orden nuevo.',
  })
  @ApiOkResponse({ type: PortadaAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles.ids`', type: ErrorApiDto })
  reordenar(@Body() cuerpo: OrdenPortadaDto): Promise<PortadaAdminDto> {
    return this.portada.reordenar(cuerpo.ids);
  }

  @Post('slides')
  @ApiOperation({
    summary: 'Crear una diapositiva',
    description:
      'Queda al final (`orden` = último + 1), activa por defecto y sin foto (súbela con `PUT /admin/portada/slides/:id/imagen`). ' +
      'Máximo 10 diapositivas (`PORTADA_LLENA`).',
  })
  @ApiCreatedResponse({ type: SlideAdminDto })
  @ApiBadRequestResponse(VALIDACION)
  @ApiConflictResponse({ description: 'PORTADA_LLENA (ya hay 10 diapositivas)', type: ErrorApiDto })
  crear(@Body() cuerpo: NuevoSlideDto): Promise<SlideAdminDto> {
    return this.portada.crear(cuerpo);
  }

  @Patch('slides/:id')
  @ApiOperation({
    summary: 'Editar una diapositiva',
    description:
      'Solo cambian los campos que vengan (al menos uno; `SIN_CAMBIOS` si no). `null` o `""` deja vacía la descripción y quita ' +
      'el título destacado o el botón. Se valida el resultado: para quitar el botón manda `textoBoton` y `enlaceBoton` en `null`.',
  })
  @ApiParam(PARAM_ID)
  @ApiOkResponse({ type: SlideAdminDto })
  @ApiBadRequestResponse({ ...VALIDACION, description: `SIN_CAMBIOS o ${VALIDACION.description}` })
  @ApiNotFoundResponse({ description: 'SLIDE_NO_ENCONTRADO', type: ErrorApiDto })
  actualizar(@Param('id') id: string, @Body() cuerpo: CambiosSlideDto): Promise<SlideAdminDto> {
    return this.portada.actualizar(id, cuerpo);
  }

  @Delete('slides/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Borrar una diapositiva',
    description: 'Borra también su foto subida. Las demás quedan con `orden` 1..n sin huecos.',
  })
  @ApiParam(PARAM_ID)
  @ApiNoContentResponse({ description: 'Borrada.' })
  @ApiNotFoundResponse({ description: 'SLIDE_NO_ENCONTRADO', type: ErrorApiDto })
  async eliminar(@Param('id') id: string): Promise<void> {
    await this.portada.eliminar(id);
  }

  @Put('slides/:id/imagen')
  @RecibirFoto()
  @ApiOperation({
    summary: 'Subir o reemplazar la foto de fondo de una diapositiva',
    description:
      '`multipart/form-data` con el campo `archivo`: una foto JPG, PNG o WebP de hasta 2 MB. El tipo se decide por los bytes ' +
      'del archivo (no por el que declara el navegador). Se guarda en la base, tiene prioridad sobre el enlace y cambia la ' +
      'versión de la URL pública (`?v=`). Errores: `VALIDACION_FALLIDA` con `detalles.archivo` = «Falta la foto», «Sube una ' +
      'foto JPG, PNG o WebP», «La foto pesa más de 2 MB» o «Sube una sola foto, en el campo archivo».',
  })
  @ApiParam(PARAM_ID)
  @ApiOkResponse({ type: SlideAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles.archivo`', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'SLIDE_NO_ENCONTRADO', type: ErrorApiDto })
  subirImagen(
    @UsuarioActual() admin: UsuarioAutenticado,
    @Param('id') id: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<SlideAdminDto> {
    return this.portada.subirImagen(admin.id, id, archivo);
  }

  @Delete('slides/:id/imagen')
  @ApiOperation({
    summary: 'Quitar la foto de fondo de una diapositiva',
    description:
      'Borra la foto subida y también el enlace guardado: la diapositiva queda sin foto (`imagen: null`). Idempotente: ' +
      'repetirlo responde lo mismo.',
  })
  @ApiParam(PARAM_ID)
  @ApiOkResponse({ type: SlideAdminDto })
  @ApiNotFoundResponse({ description: 'SLIDE_NO_ENCONTRADO', type: ErrorApiDto })
  quitarImagen(@Param('id') id: string): Promise<SlideAdminDto> {
    return this.portada.quitarImagen(id);
  }
}
