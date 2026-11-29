import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import {
  CompararProductoDto,
  ComparacionDto,
  FacetasProductosDto,
  FiltroFacetasDto,
  FiltroProductosDto,
  MunicipioOpcionalDto,
  ProductoConAliadoDto,
  RelacionadosDto,
} from './dto/producto.dto.js';
import { ProductosService } from './productos.service.js';

@ApiTags('Productos')
@Publica()
@Controller('productos')
export class ProductosController {
  constructor(private readonly productos: ProductosService) {}

  @Get()
  @ApiOperation({
    summary: 'Buscar productos',
    description:
      'Catálogo público (productos activos de tiendas aprobadas) con filtros, orden y paginación. ' +
      'Con `municipio` cada producto incluye distancia, si el proveedor entrega allí y el costo de envío estimado. ' +
      'Con `ids` (UUID separados por coma) devuelve solo esos productos.',
  })
  @ApiRespuestaPaginada(ProductoConAliadoDto)
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  listar(@Query() filtro: FiltroProductosDto): Promise<Pagina<ProductoConAliadoDto>> {
    return this.productos.listar(filtro);
  }

  // Va antes de `:idOSlug` para que «facetas» no se tome como el slug de un producto.
  @Get('facetas')
  @ApiOperation({
    summary: 'Opciones de los filtros de búsqueda, con conteo',
    description:
      'Recibe los mismos filtros que `GET /productos` (sin paginación ni orden) y devuelve cuántos productos hay en total y ' +
      'por categoría, departamento y municipio del proveedor, tienda y marca, además del rango de precio. Cada faceta ' +
      'aplica todos los filtros menos el suyo, para mostrar las alternativas.',
  })
  @ApiOkResponse({ type: FacetasProductosDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  facetas(@Query() filtro: FiltroFacetasDto): Promise<FacetasProductosDto> {
    return this.productos.facetas(filtro);
  }

  @Get(':idOSlug')
  @ApiOperation({
    summary: 'Detalle de un producto',
    description:
      'Acepta UUID o slug. Incluye unidades, precios por volumen e inventario. Con `municipio` añade `distanciaKm`, ' +
      '`cubreMunicipio` y `costoEnvioEstimado`.',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug del producto.', example: 'huevo-aa-cubeta-x30-san-isidro' })
  @ApiOkResponse({ type: ProductoConAliadoDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  obtener(@Param('idOSlug') idOSlug: string, @Query() consulta: MunicipioOpcionalDto): Promise<ProductoConAliadoDto> {
    return this.productos.obtener(idOSlug, consulta.municipio);
  }

  @Get(':idOSlug/relacionados')
  @ApiOperation({
    summary: 'Productos relacionados',
    description:
      'Otros productos de la misma categoría y de distinto grupo de comparación (no repite el mismo producto de otro proveedor), ' +
      'los destacados primero y luego los mejor calificados. `limite` por defecto 4 (máximo 20).',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug del producto.', example: 'huevo-aa-cubeta-x30-san-isidro' })
  @ApiOkResponse({ type: [ProductoConAliadoDto] })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  relacionados(@Param('idOSlug') idOSlug: string, @Query() consulta: RelacionadosDto): Promise<ProductoConAliadoDto[]> {
    return this.productos.relacionados(idOSlug, consulta.limite);
  }

  @Get(':idOSlug/comparar')
  @ApiOperation({
    summary: 'Comparar proveedores por costo total',
    description:
      'Compara el producto con sus equivalentes de otros proveedores: precio (con descuento por volumen) + transporte hasta el municipio de entrega. ' +
      'Las ofertas vienen ordenadas por costo total; las que no llegan al municipio van al final.',
  })
  @ApiParam({ name: 'idOSlug', description: 'UUID o slug del producto.', example: 'huevo-aa-cubeta-x30-san-isidro' })
  @ApiOkResponse({ type: ComparacionDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO o MUNICIPIO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (por ejemplo, falta `municipio`)', type: ErrorApiDto })
  comparar(@Param('idOSlug') idOSlug: string, @Query() consulta: CompararProductoDto): Promise<ComparacionDto> {
    return this.productos.comparar(idOSlug, consulta);
  }
}
