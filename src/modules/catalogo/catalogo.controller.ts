import { Controller, Get, Headers, HttpStatus, Param, Query, Res } from '@nestjs/common';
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
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { ErroresCatalogo } from './catalogo.errores.js';
import { CatalogoRepository } from './catalogo.repository.js';
import { clienteTieneVersion, etagImagenCategoria, versionesConocidas } from './domain/imagen-categoria.js';
import { CategoriaDto, DepartamentoDto, FiltroMunicipiosDto, MunicipioDetalleDto } from './dto/catalogo.dto.js';

/** Un slug de categoría (`avicultura`, `ganaderia`…). Cualquier otra cosa es una categoría que no existe. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Cabeceras de la foto de una categoría. La URL lleva la versión (`?v=`), así que se puede cachear un año sin revalidar.
 * `Cross-Origin-Resource-Policy: cross-origin` reemplaza el `same-origin` que pone helmet: el front vive en otro subdominio
 * y, sin esto, el navegador bloquea la imagen.
 */
const CABECERAS_IMAGEN = {
  'Cache-Control': 'public, max-age=31536000, immutable',
  'Cross-Origin-Resource-Policy': 'cross-origin',
} as const;

@ApiTags('Catálogo')
@Publica()
@Controller()
export class CatalogoController {
  constructor(private readonly repo: CatalogoRepository) {}

  @Get('categorias')
  @ApiOperation({
    summary: 'Categorías del marketplace',
    description:
      'Las 7 categorías, en el orden en que se muestran, cada una con su foto de portada en `imagen`: la ruta de la foto ' +
      'subida por el administrador (`/api/v1/categorias/{slug}/imagen?v={version}`, desde la raíz del dominio de la API), ' +
      'si no hay, el enlace guardado (http/https) tal cual, y `null` si no tiene foto.',
  })
  @ApiOkResponse({ type: [CategoriaDto] })
  categorias(): Promise<CategoriaDto[]> {
    return this.repo.categorias();
  }

  @Get('categorias/:slug/imagen')
  @SkipThrottle()
  @ApiOperation({
    summary: 'Foto de portada de una categoría (subida por el administrador)',
    description:
      'Los bytes de la foto (JPEG, PNG o WebP) con `Cache-Control: public, max-age=31536000, immutable`, `ETag: "v{version}"` ' +
      'y `Cross-Origin-Resource-Policy: cross-origin`. Con `If-None-Match` igual a la versión actual responde `304` sin cuerpo. ' +
      'Usa la ruta que trae `GET /categorias` (con `?v=`): al cambiar la foto cambia la versión. Sin límite de peticiones ' +
      '(son las imágenes de la portada).',
  })
  @ApiParam({ name: 'slug', example: 'avicultura' })
  @ApiHeader({ name: 'If-None-Match', required: false, description: 'ETag que ya tiene el cliente, p. ej. `"v3"`.' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({ description: 'Los bytes de la foto.', schema: { type: 'string', format: 'binary' } })
  @ApiResponse({ status: HttpStatus.NOT_MODIFIED, description: 'El cliente ya tiene esta versión (`If-None-Match`).' })
  @ApiNotFoundResponse({
    description: 'CATEGORIA_NO_ENCONTRADA o IMAGEN_NO_ENCONTRADA (la categoría no tiene foto subida)',
    type: ErrorApiDto,
  })
  async imagen(
    @Param('slug') slug: string,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    if (!SLUG.test(slug)) throw ErroresCatalogo.categoriaNoEncontrada();
    const conocidas = versionesConocidas(ifNoneMatch);
    const imagen = await this.repo.imagenSubida(slug, conocidas);
    if (imagen === undefined) throw ErroresCatalogo.categoriaNoEncontrada();
    if (imagen === null) throw ErroresCatalogo.imagenNoEncontrada();

    res.set({ ...CABECERAS_IMAGEN, ETag: etagImagenCategoria(imagen.version) });
    if (clienteTieneVersion(conocidas, imagen.version) || !imagen.datos) {
      res.status(HttpStatus.NOT_MODIFIED).end();
      return;
    }
    res.status(HttpStatus.OK).type(imagen.tipo).send(imagen.datos);
  }

  @Get('departamentos')
  @ApiOperation({ summary: 'Departamentos' })
  @ApiOkResponse({ type: [DepartamentoDto] })
  departamentos(): Promise<DepartamentoDto[]> {
    return this.repo.departamentos();
  }

  @Get('municipios')
  @ApiOperation({
    summary: 'Municipios',
    description: 'Con el nombre de su departamento. Filtra con `?departamento=<uuid>`.',
  })
  @ApiOkResponse({ type: [MunicipioDetalleDto] })
  municipios(@Query() filtro: FiltroMunicipiosDto): Promise<MunicipioDetalleDto[]> {
    return this.repo.municipios(filtro.departamento);
  }
}
