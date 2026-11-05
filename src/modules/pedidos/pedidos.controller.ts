import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import {
  CambioEstadoDto,
  FiltroPedidosDto,
  NuevoPedidoDto,
  PagoDto,
  PedidoDto,
  PedidoEventoDto,
} from './dto/pedido.dto.js';
import { PedidosService } from './pedidos.service.js';

const PARAM_PEDIDO = { name: 'id', description: 'UUID o código del pedido.', example: 'ZA-2026-0002' } as const;

@ApiTags('Pedidos')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO', type: ErrorApiDto })
@Roles('comprador', 'vendedor', 'admin')
@Controller('pedidos')
export class PedidosController {
  constructor(private readonly pedidos: PedidosService) {}

  @Post()
  @Roles('comprador')
  @ApiOperation({
    summary: 'Crear un pedido',
    description:
      'El comprador envía el carrito de UN proveedor (un carrito con varias tiendas se parte en un pedido por tienda). ' +
      'Valida que la tienda esté aprobada, que los productos y unidades sean suyos, el stock (`SIN_STOCK`), que entregue en el ' +
      'municipio (`SIN_COBERTURA`) y la dirección de entrega (`DIRECCION_REQUERIDA`). Calcula el precio con descuento por volumen, ' +
      'suma el transporte de la tienda hasta el municipio y congela la comisión de Zu-Agroo (aliado → categoría → operación → global) ' +
      'en estado `pendiente`. Nace en estado «Creado» con su evento inicial y un código consecutivo `ZA-AAAA-NNNN`; ' +
      'todo ocurre en una sola transacción.',
  })
  @ApiCreatedResponse({ type: PedidoDto })
  @ApiBadRequestResponse({
    description: 'VALIDACION_FALLIDA, PEDIDO_VACIO, DIRECCION_REQUERIDA o CANTIDAD_INVALIDA',
    type: ErrorApiDto,
  })
  @ApiNotFoundResponse({
    description: 'ALIADO_NO_ENCONTRADO, PRODUCTO_NO_ENCONTRADO o MUNICIPIO_NO_ENCONTRADO',
    type: ErrorApiDto,
  })
  @ApiConflictResponse({ description: 'SIN_STOCK', type: ErrorApiDto })
  @ApiUnprocessableEntityResponse({ description: 'SIN_COBERTURA', type: ErrorApiDto })
  crear(@UsuarioActual() usuario: UsuarioAutenticado, @Body() nuevo: NuevoPedidoDto): Promise<PedidoDto> {
    return this.pedidos.crear(usuario, nuevo);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar pedidos',
    description:
      'El alcance depende del rol: el comprador ve los suyos, el vendedor los de su tienda y el administrador todos. Más recientes primero. ' +
      '`estado` acepta una lista separada por comas (`creado,aceptado`); `aliadoId` solo lo respeta el administrador; `perPage` llega hasta 500.',
  })
  @ApiRespuestaPaginada(PedidoDto)
  listar(@UsuarioActual() usuario: UsuarioAutenticado, @Query() filtro: FiltroPedidosDto): Promise<Pagina<PedidoDto>> {
    return this.pedidos.listar(usuario, filtro);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Detalle de un pedido',
    description: 'Con ítems y comisión. Un pedido ajeno responde PEDIDO_NO_ENCONTRADO.',
  })
  @ApiParam(PARAM_PEDIDO)
  @ApiOkResponse({ type: PedidoDto })
  @ApiNotFoundResponse({ description: 'PEDIDO_NO_ENCONTRADO', type: ErrorApiDto })
  obtener(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id') id: string): Promise<PedidoDto> {
    return this.pedidos.obtener(usuario, id);
  }

  @Get(':id/eventos')
  @ApiOperation({
    summary: 'Línea de tiempo del pedido',
    description: 'Eventos inmutables de trazabilidad, del más antiguo al más reciente.',
  })
  @ApiParam(PARAM_PEDIDO)
  @ApiOkResponse({ type: [PedidoEventoDto] })
  @ApiNotFoundResponse({ description: 'PEDIDO_NO_ENCONTRADO', type: ErrorApiDto })
  eventos(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id') id: string): Promise<PedidoEventoDto[]> {
    return this.pedidos.eventos(usuario, id);
  }

  @Get(':id/pagos')
  @ApiOperation({ summary: 'Pagos del pedido' })
  @ApiParam(PARAM_PEDIDO)
  @ApiOkResponse({ type: [PagoDto] })
  @ApiNotFoundResponse({ description: 'PEDIDO_NO_ENCONTRADO', type: ErrorApiDto })
  pagos(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id') id: string): Promise<PagoDto[]> {
    return this.pedidos.pagos(usuario, id);
  }

  @Patch(':id/estado')
  @ApiOperation({
    summary: 'Cambiar el estado de un pedido',
    description:
      'Aplica la máquina de estados según el rol de quien llama (creado → aceptado | rechazado | cancelado; aceptado → confirmado | cancelado; ' +
      'confirmado → entregado | cancelado; entregado → en_reclamacion | devuelto; en_reclamacion → entregado | devuelto). ' +
      'Agrega un evento inmutable a la línea de tiempo y actualiza inventario, pago y comisión en la misma transacción.',
  })
  @ApiParam(PARAM_PEDIDO)
  @ApiOkResponse({ type: PedidoDto })
  @ApiNotFoundResponse({ description: 'PEDIDO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA', type: ErrorApiDto })
  @ApiBadRequestResponse({ description: 'NOTA_REQUERIDA o VALIDACION_FALLIDA', type: ErrorApiDto })
  cambiarEstado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cambio: CambioEstadoDto,
  ): Promise<PedidoDto> {
    return this.pedidos.cambiarEstado(usuario, id, cambio);
  }
}
