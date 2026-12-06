import { Controller, Delete, Get, Param, Put, UploadedFile } from '@nestjs/common';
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
import { RecibirFoto, type ArchivoSubido } from '../../common/archivos/subida-foto.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { CategoriasAdminService } from './categorias-admin.service.js';
import { CategoriaAdminDto } from './dto/admin-respuestas.dto.js';

/**
 * Foto de portada de las categorías del marketplace. Solo el rol `admin` llega a la lógica; cualquier otro recibe
 * `SIN_PERMISO`. La foto pública se sirve en `GET /categorias/:slug/imagen` (catálogo).
 */
@ApiTags('Admin · Categorías')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin/categorias')
export class CategoriasAdminController {
  constructor(private readonly categorias: CategoriasAdminService) {}

  @Get()
  @ApiOperation({
    summary: 'Categorías con su foto de portada',
    description:
      'Las 7 categorías en el orden de la portada (`orden`). `imagen` es la misma que ve el público; `origenImagen` dice si ' +
      'es una foto `subida` por el administrador o un `enlace` guardado; tipo, peso y fecha solo vienen con foto subida.',
  })
  @ApiOkResponse({ type: CategoriaAdminDto, isArray: true })
  listar(): Promise<CategoriaAdminDto[]> {
    return this.categorias.listar();
  }

  @Put(':id/imagen')
  @RecibirFoto()
  @ApiOperation({
    summary: 'Subir o reemplazar la foto de una categoría',
    description:
      '`multipart/form-data` con el campo `archivo`: una foto JPG, PNG o WebP de hasta 2 MB. El tipo se decide por los bytes ' +
      'del archivo (no por el que declara el navegador). Se guarda en la base, tiene prioridad sobre el enlace y cambia la ' +
      'versión de la URL pública (`?v=`). Errores: `VALIDACION_FALLIDA` con `detalles.archivo` = «Falta la foto», «Sube una ' +
      'foto JPG, PNG o WebP» o «La foto pesa más de 2 MB».',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la categoría.' })
  @ApiOkResponse({ type: CategoriaAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles.archivo`', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'CATEGORIA_NO_ENCONTRADA', type: ErrorApiDto })
  subirImagen(
    @UsuarioActual() admin: UsuarioAutenticado,
    @Param('id') id: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<CategoriaAdminDto> {
    return this.categorias.subirImagen(admin.id, id, archivo);
  }

  @Delete(':id/imagen')
  @ApiOperation({
    summary: 'Quitar la foto de una categoría',
    description:
      'Borra la foto subida y también el enlace guardado: la categoría queda sin foto (`imagen: null`; el front dibuja la ' +
      'ilustración). Idempotente: repetirlo responde lo mismo.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la categoría.' })
  @ApiOkResponse({ type: CategoriaAdminDto })
  @ApiNotFoundResponse({ description: 'CATEGORIA_NO_ENCONTRADA', type: ErrorApiDto })
  quitarImagen(@Param('id') id: string): Promise<CategoriaAdminDto> {
    return this.categorias.quitarImagen(id);
  }
}
