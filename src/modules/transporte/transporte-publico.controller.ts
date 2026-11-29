import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { FiltroDirectorioDto, NuevaSolicitudFleteDto } from './dto/transporte.dto.js';
import { TransportadorDto, TransportadorResumenDto } from './dto/transporte-respuestas.dto.js';
import { TransportePublicoService } from './transporte-publico.service.js';

/**
 * Límite por minuto y por IP de las solicitudes de flete: el mismo `THROTTLE_SOLICITUDES_LIMIT` de Experiencias (5 por
 * defecto). El contador es propio de esta ruta. Se lee en cada petición para respetar el entorno.
 */
const LIMITE_SOLICITUDES = (): number => Number.parseInt(process.env.THROTTLE_SOLICITUDES_LIMIT ?? '', 10) || 5;

/** Transporte y logística · lectura pública y solicitudes de flete de visitantes SIN cuenta. Contrato: docs/contrato-transporte.md. */
@ApiTags('Transporte')
@Publica()
@Controller('transporte/transportadores')
export class TransportePublicoController {
  constructor(private readonly transporte: TransportePublicoService) {}

  @Get()
  @ApiOperation({
    summary: 'Directorio de transportadores',
    description:
      'Transportadores visibles (cuenta activa con el rol, perfil completo, activos y con membresía vigente), paginados (12 por ' +
      'defecto, máx. 50). Filtros: `departamentoId` (cubre ese departamento o alguno de sus municipios), `municipioId` (cubre ' +
      'ese municipio o todo su departamento), `vehiculo` y `capacidadMinKg`. Orden: prioridad del plan, verificados y nombre.',
  })
  @ApiRespuestaPaginada(TransportadorResumenDto)
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (filtro fuera del vocabulario o UUID inválido)', type: ErrorApiDto })
  directorio(@Query() filtro: FiltroDirectorioDto): Promise<Pagina<TransportadorResumenDto>> {
    return this.transporte.directorio(filtro);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Perfil público de un transportador',
    description: 'Un transportador que no es visible responde 404 (no se revela que existe).',
  })
  @ApiParam({ name: 'slug', description: 'Slug estable del transportador.' })
  @ApiOkResponse({ type: TransportadorDto })
  @ApiNotFoundResponse({ description: 'TRANSPORTADOR_NO_ENCONTRADO', type: ErrorApiDto })
  detalle(@Param('slug') slug: string): Promise<TransportadorDto> {
    return this.transporte.detalle(slug);
  }

  @Post(':slug/solicitudes')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: LIMITE_SOLICITUDES, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Solicitar un flete',
    description:
      'Sin cuenta: nombre, teléfono, origen, destino, fecha, tipo de carga, peso aproximado, notas y `aceptaDatos: true`. No ' +
      'es una reserva ni un pago: el transportador contacta al visitante. Límite por IP (5 por minuto por defecto).',
  })
  @ApiParam({ name: 'slug', description: 'Slug del transportador.' })
  @ApiCreatedResponse({ description: 'Recibida. Sin cuerpo.' })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'TRANSPORTADOR_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiTooManyRequestsResponse({ description: 'DEMASIADAS_SOLICITUDES', type: ErrorApiDto })
  async solicitar(@Param('slug') slug: string, @Body() cuerpo: NuevaSolicitudFleteDto): Promise<void> {
    await this.transporte.solicitar(slug, cuerpo);
  }
}
