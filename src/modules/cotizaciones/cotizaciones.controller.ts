import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiPendiente } from '../../common/decorators/api-pendiente.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { PendienteEtapa1Exception } from '../../common/exceptions/api-error.js';
import { CotizacionDto, NuevaCotizacionDto } from './dto/cotizacion.dto.js';

/** Esqueleto del contrato de cotizaciones: ruta, DTO y permisos definidos; la lógica llega después. */
@ApiTags('Cotizaciones')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO', type: ErrorApiDto })
@Roles('comprador', 'vendedor', 'admin')
@Controller('cotizaciones')
export class CotizacionesController {
  @Post()
  @Roles('comprador')
  @ApiPendiente(
    'Solicitar una cotización',
    'Crea la cotización y, a la vez, el pedido en estado «Creado» (origen `cotizacion`, pago por acuerdo comercial).',
  )
  @ApiCreatedResponse({ type: CotizacionDto, description: 'Contrato objetivo (hoy responde 501).' })
  crear(@Body() _nueva: NuevaCotizacionDto): never {
    throw new PendienteEtapa1Exception();
  }

  @Get()
  @ApiPendiente(
    'Listar cotizaciones',
    'El comprador ve las suyas, el vendedor las de su tienda y el administrador todas.',
  )
  @ApiOkResponse({ type: [CotizacionDto], description: 'Contrato objetivo (hoy responde 501).' })
  listar(): never {
    throw new PendienteEtapa1Exception();
  }

  @Get(':id')
  @ApiPendiente('Detalle de una cotización')
  @ApiParam({ name: 'id', description: 'UUID o código (`CT-2026-0006`).' })
  @ApiOkResponse({ type: CotizacionDto, description: 'Contrato objetivo (hoy responde 501).' })
  obtener(@Param('id') _id: string): never {
    throw new PendienteEtapa1Exception();
  }
}
