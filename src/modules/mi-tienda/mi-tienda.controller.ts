import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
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
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import {
  CambioActivoDto,
  CambioInventarioDto,
  FiltroMisProductosDto,
  PerfilEntradaDto,
  PeriodoPanelDto,
  ProductoEntradaDto,
} from './dto/mi-tienda.dto.js';
import {
  FilaInventarioDto,
  PerfilTiendaDto,
  ProductoTiendaDto,
  ResumenTiendaDto,
} from './dto/mi-tienda-respuestas.dto.js';
import { PerfilTiendaService } from './perfil-tienda.service.js';
import { ProductosTiendaService } from './productos-tienda.service.js';
import { ResumenTiendaService } from './resumen-tienda.service.js';
import { TiendaActual } from './tienda-actual.decorator.js';

/**
 * Panel del aliado vendedor. TODO se limita a la tienda del usuario de la sesión (sale del token, nunca de la URL):
 * un vendedor no puede ver ni tocar datos de otra tienda, y cualquier otro rol recibe `SIN_PERMISO`.
 * Los pedidos y comisiones del vendedor se consultan en `/pedidos`, `/comisiones` y `/liquidaciones`, que ya filtran por su tienda.
 */
@ApiTags('Mi tienda (vendedor)')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo vendedores con tienda)', type: ErrorApiDto })
@Roles('vendedor')
@Controller('mi-tienda')
export class MiTiendaController {
  constructor(
    private readonly resumen: ResumenTiendaService,
    private readonly productos: ProductosTiendaService,
    private readonly perfil: PerfilTiendaService,
  ) {}

  // ───────────── panel ─────────────

  @Get('resumen')
  @ApiOperation({
    summary: 'Resumen del panel',
    description:
      'Cifras, serie diaria de ventas y pendientes de la tienda, solo con datos reales. «Venta» = subtotal de productos ' +
      '(sin transporte) de los pedidos **entregados**, contado por día de entrega en hora de Colombia. ' +
      '`periodo`: `7d` y `30d` terminan hoy; `mes` va desde el día 1 del mes en curso.',
  })
  @ApiOkResponse({ type: ResumenTiendaDto })
  verResumen(@TiendaActual() aliadoId: string, @Query() { periodo }: PeriodoPanelDto): Promise<ResumenTiendaDto> {
    return this.resumen.resumen(aliadoId, periodo ?? '30d');
  }

  // ───────────── productos ─────────────

  @Get('productos')
  @ApiOperation({
    summary: 'Mis productos',
    description: 'Productos de la tienda (activos e inactivos), por nombre. Se pagina de a 10 por defecto.',
  })
  @ApiRespuestaPaginada(ProductoTiendaDto)
  listarProductos(
    @TiendaActual() aliadoId: string,
    @Query() filtro: FiltroMisProductosDto,
  ): Promise<Pagina<ProductoTiendaDto>> {
    return this.productos.listar(aliadoId, filtro);
  }

  @Get('productos/:id')
  @ApiOperation({ summary: 'Detalle de uno de mis productos', description: '`:id` acepta UUID o slug.' })
  @ApiParam({ name: 'id', description: 'UUID o slug del producto.' })
  @ApiOkResponse({ type: ProductoTiendaDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO (no existe o es de otra tienda)', type: ErrorApiDto })
  obtenerProducto(@TiendaActual() aliadoId: string, @Param('id') id: string): Promise<ProductoTiendaDto> {
    return this.productos.obtener(aliadoId, id);
  }

  @Post('productos')
  @ApiOperation({
    summary: 'Crear un producto',
    description:
      'Crea el producto con sus unidades, precios por volumen e inventario inicial en una sola transacción. ' +
      'Valida las unidades (una principal, abreviaturas distintas) y los tramos de precio (cantidad creciente, precio decreciente).',
  })
  @ApiCreatedResponse({ type: ProductoTiendaDto })
  @ApiBadRequestResponse({
    description: 'VALIDACION_FALLIDA con `detalles` por campo (`unidades.0.tramos.1.precio`…)',
    type: ErrorApiDto,
  })
  @ApiNotFoundResponse({ description: 'CATEGORIA_NO_ENCONTRADA', type: ErrorApiDto })
  crearProducto(@TiendaActual() aliadoId: string, @Body() producto: ProductoEntradaDto): Promise<ProductoTiendaDto> {
    return this.productos.crear(aliadoId, producto);
  }

  @Put('productos/:id')
  @ApiOperation({
    summary: 'Actualizar un producto',
    description:
      'Reemplaza los datos del producto y sus unidades: las unidades con `id` se actualizan, las demás se crean y las que ' +
      'ya no vienen se quitan (si ningún pedido ni cotización las usa). La fecha del inventario solo se renueva en las unidades cuya cantidad cambia.',
  })
  @ApiParam({ name: 'id', description: 'UUID o slug del producto.' })
  @ApiOkResponse({ type: ProductoTiendaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO o CATEGORIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({
    description: 'UNIDAD_CON_PEDIDOS: una unidad que se quita todavía está en un pedido',
    type: ErrorApiDto,
  })
  actualizarProducto(
    @TiendaActual() aliadoId: string,
    @Param('id') id: string,
    @Body() producto: ProductoEntradaDto,
  ): Promise<ProductoTiendaDto> {
    return this.productos.actualizar(aliadoId, id, producto);
  }

  @Patch('productos/:id')
  @ApiOperation({
    summary: 'Mostrar u ocultar un producto',
    description: 'Cambia `activo`: oculta o muestra el producto en el marketplace.',
  })
  @ApiParam({ name: 'id', description: 'UUID o slug del producto.' })
  @ApiOkResponse({ type: ProductoTiendaDto })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  cambiarActivo(
    @TiendaActual() aliadoId: string,
    @Param('id') id: string,
    @Body() cambio: CambioActivoDto,
  ): Promise<ProductoTiendaDto> {
    return this.productos.cambiarActivo(aliadoId, id, cambio);
  }

  @Delete('productos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Eliminar un producto',
    description:
      'Falla con `PRODUCTO_CON_PEDIDOS` si algún pedido en curso lo incluye o si aparece en el historial de pedidos o ' +
      'cotizaciones; en ese caso se puede desactivar con `PATCH`.',
  })
  @ApiParam({ name: 'id', description: 'UUID o slug del producto.' })
  @ApiNoContentResponse({ description: 'Producto eliminado.' })
  @ApiNotFoundResponse({ description: 'PRODUCTO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'PRODUCTO_CON_PEDIDOS', type: ErrorApiDto })
  eliminarProducto(@TiendaActual() aliadoId: string, @Param('id') id: string): Promise<void> {
    return this.productos.eliminar(aliadoId, id);
  }

  // ───────────── inventario ─────────────

  @Get('inventario')
  @ApiOperation({
    summary: 'Inventario',
    description: 'Una fila por unidad de comercialización de la tienda (productos activos e inactivos).',
  })
  @ApiOkResponse({ type: [FilaInventarioDto] })
  inventario(@TiendaActual() aliadoId: string): Promise<FilaInventarioDto[]> {
    return this.productos.inventario(aliadoId);
  }

  @Patch('inventario/:unidadId')
  @ApiOperation({
    summary: 'Actualizar el inventario de una unidad',
    description:
      'Fija la cantidad (y el umbral de «bajo inventario», si se envía). `actualizadoEn`, la fecha que ve el comprador, ' +
      'solo se renueva si la cantidad cambia.',
  })
  @ApiParam({ name: 'unidadId', format: 'uuid', description: 'UUID de la unidad de comercialización.' })
  @ApiOkResponse({ type: FilaInventarioDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'UNIDAD_NO_ENCONTRADA (no existe o es de otra tienda)', type: ErrorApiDto })
  actualizarInventario(
    @TiendaActual() aliadoId: string,
    @Param('unidadId') unidadId: string,
    @Body() cambio: CambioInventarioDto,
  ): Promise<FilaInventarioDto> {
    return this.productos.actualizarInventario(aliadoId, unidadId, cambio);
  }

  // ───────────── perfil ─────────────

  @Get('perfil')
  @ApiOperation({ summary: 'Perfil de mi tienda' })
  @ApiOkResponse({ type: PerfilTiendaDto })
  verPerfil(@TiendaActual() aliadoId: string): Promise<PerfilTiendaDto> {
    return this.perfil.obtener(aliadoId);
  }

  @Put('perfil')
  @ApiOperation({
    summary: 'Actualizar el perfil de mi tienda',
    description:
      'Reemplaza logo, descripción, contacto, horario, formas de pago, categorías y cobertura. El logo es una ruta del sitio, ' +
      'una URL o una `data:` URL pequeña (≈ 60 KB: la API acepta cuerpos de hasta 100 KB).',
  })
  @ApiOkResponse({ type: PerfilTiendaDto })
  @ApiBadRequestResponse({
    description: 'VALIDACION_FALLIDA con `detalles` por campo (`cobertura.0.diasEntrega`…)',
    type: ErrorApiDto,
  })
  @ApiNotFoundResponse({ description: 'MUNICIPIO_NO_ENCONTRADO o CATEGORIA_NO_ENCONTRADA', type: ErrorApiDto })
  guardarPerfil(@TiendaActual() aliadoId: string, @Body() perfil: PerfilEntradaDto): Promise<PerfilTiendaDto> {
    return this.perfil.guardar(aliadoId, perfil);
  }
}
