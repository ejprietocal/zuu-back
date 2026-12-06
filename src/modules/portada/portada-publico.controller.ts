import { Controller, Get, Headers, HttpStatus, Param, Res } from '@nestjs/common';
import {
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { responderFoto, versionesConocidas } from '../../common/archivos/servir-foto.js';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { PortadaPublicaDto } from './dto/portada-respuestas.dto.js';
import { PortadaService } from './portada.service.js';

/** Carrusel de la portada del marketplace, sin sesión. Lo administra el rol `admin` en `/admin/portada`. */
@ApiTags('Portada')
@Publica()
@Controller('portada')
export class PortadaPublicoController {
  constructor(private readonly portada: PortadaService) {}

  @Get()
  @ApiOperation({
    summary: 'Carrusel de la portada',
    description:
      'Cada cuántos segundos avanza (`intervaloSegundos`), si avanza solo (`autoplay`) y SOLO las diapositivas activas, en ' +
      'orden. `imagen` (foto de fondo) es la ruta de la foto subida por el administrador ' +
      '(`/api/v1/portada/slides/{id}/imagen?v={version}`, desde la raíz del dominio de la API), si no hay, el enlace guardado ' +
      '(http/https) tal cual, y `null` si no tiene foto. `tituloDestacado` es la segunda línea del título (resaltada). ' +
      '`textoBoton` y `enlaceBoton` vienen los dos o ninguno; el enlace es una ruta del front (empieza por `/`) o una ' +
      'dirección http/https. Puede venir sin diapositivas (`slides: []`).',
  })
  @ApiOkResponse({ type: PortadaPublicaDto })
  obtener(): Promise<PortadaPublicaDto> {
    return this.portada.portada();
  }

  @Get('slides/:id/imagen')
  @SkipThrottle()
  @ApiOperation({
    summary: 'Foto de fondo de una diapositiva (subida por el administrador)',
    description:
      'Los bytes de la foto (JPEG, PNG o WebP) con `Cache-Control: public, max-age=31536000, immutable`, `ETag: "v{version}"` ' +
      'y `Cross-Origin-Resource-Policy: cross-origin`. Con `If-None-Match` igual a la versión actual responde `304` sin cuerpo. ' +
      'Usa la ruta que trae `GET /portada` (con `?v=`): al cambiar la foto cambia la versión. Sirve también las diapositivas ' +
      'inactivas (el administrador las previsualiza). Sin límite de peticiones.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la diapositiva.' })
  @ApiHeader({ name: 'If-None-Match', required: false, description: 'ETag que ya tiene el cliente, p. ej. `"v3"`.' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({ description: 'Los bytes de la foto.', schema: { type: 'string', format: 'binary' } })
  @ApiResponse({ status: HttpStatus.NOT_MODIFIED, description: 'El cliente ya tiene esta versión (`If-None-Match`).' })
  @ApiNotFoundResponse({
    description: 'SLIDE_NO_ENCONTRADO o IMAGEN_NO_ENCONTRADA (la diapositiva no tiene foto subida)',
    type: ErrorApiDto,
  })
  async imagen(
    @Param('id') id: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const conocidas = versionesConocidas(ifNoneMatch);
    responderFoto(res, await this.portada.imagen(id, conocidas), conocidas);
  }
}
