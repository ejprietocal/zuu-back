import { Body, Controller, Get, Param, Post } from '@nestjs/common';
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
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { CotizacionesService } from './cotizaciones.service.js';
import { CotizacionDto, NuevaCotizacionDto } from './dto/cotizacion.dto.js';

@ApiTags('Cotizaciones')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO', type: ErrorApiDto })
@Roles('comprador', 'vendedor', 'admin')
@Controller('cotizaciones')
export class CotizacionesController {
  constructor(private readonly cotizaciones: CotizacionesService) {}

  @Post()
  @Roles('comprador')
  @ApiOperation({
    summary: 'Solicitar una cotización',
    description:
      'Crea la cotización (código `CT-AAAA-NNNN`, vigente 7 días) y, a la vez, el pedido en estado «Creado» ' +
      '(origen `cotizacion`, pago por acuerdo comercial, código `ZA-AAAA-NNNN`) con las mismas validaciones que `POST /pedidos`. ' +
      'La dirección de entrega es opcional. Todo en una sola transacción.',
  })
  @ApiCreatedResponse({ type: CotizacionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA, PEDIDO_VACIO o CANTIDAD_INVALIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({
    description: 'ALIADO_NO_ENCONTRADO, PRODUCTO_NO_ENCONTRADO o MUNICIPIO_NO_ENCONTRADO',
    type: ErrorApiDto,
  })
  @ApiConflictResponse({ description: 'SIN_STOCK', type: ErrorApiDto })
  @ApiUnprocessableEntityResponse({ description: 'SIN_COBERTURA', type: ErrorApiDto })
  crear(@UsuarioActual() usuario: UsuarioAutenticado, @Body() nueva: NuevaCotizacionDto): Promise<CotizacionDto> {
    return this.cotizaciones.crear(usuario, nueva);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar cotizaciones',
    description:
      'El comprador ve las suyas, el vendedor las de su tienda y el administrador todas. Más recientes primero (arreglo sin paginar).',
  })
  @ApiOkResponse({ type: [CotizacionDto] })
  listar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<CotizacionDto[]> {
    return this.cotizaciones.listar(usuario);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Detalle de una cotización',
    description: 'Una cotización ajena responde COTIZACION_NO_ENCONTRADA.',
  })
  @ApiParam({ name: 'id', description: 'UUID o código (`CT-2026-0006`).', example: 'CT-2026-0006' })
  @ApiOkResponse({ type: CotizacionDto })
  @ApiNotFoundResponse({ description: 'COTIZACION_NO_ENCONTRADA', type: ErrorApiDto })
  obtener(@UsuarioActual() usuario: UsuarioAutenticado, @Param('id') id: string): Promise<CotizacionDto> {
    return this.cotizaciones.obtener(usuario, id);
  }
}
