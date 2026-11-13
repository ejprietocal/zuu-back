import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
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
import { FiltroCatalogoDto, NuevaSolicitudDto, RegistrarEventoDto } from './dto/experiencias.dto.js';
import { EstablecimientoDto, EstablecimientoResumenDto } from './dto/experiencias-respuestas.dto.js';
import { ExperienciasPublicoService } from './experiencias-publico.service.js';

/** Límites por minuto y por IP (más estrictos que el general). Se leen en cada petición para respetar el entorno. */
const LIMITE_SOLICITUDES = (): number => Number.parseInt(process.env.THROTTLE_SOLICITUDES_LIMIT ?? '', 10) || 5;
const LIMITE_EVENTOS = (): number => Number.parseInt(process.env.THROTTLE_EVENTOS_LIMIT ?? '', 10) || 60;

/**
 * Zu-Agroo Experiencias · lectura pública y acciones de un visitante SIN cuenta. El repo solo tiene `@Publica()` (fija
 * `true`): las rutas privadas del módulo viven en otros controladores (`/anfitrion/*`, `/admin/experiencias/*`).
 */
@ApiTags('Experiencias')
@Publica()
@Controller('experiencias/establecimientos')
export class ExperienciasPublicoController {
  constructor(private readonly experiencias: ExperienciasPublicoService) {}

  @Get()
  @ApiOperation({
    summary: 'Catálogo de establecimientos',
    description:
      'Establecimientos publicados, paginados (12 por defecto, máx. 50). Filtros combinables: `q` (sin tildes ni mayúsculas), ' +
      '`departamentoId`, `municipioId`, `tipo`, `categoria` (al menos una experiencia activa de esa categoría) y `destacado`. ' +
      'Orden: `relevancia` (prioridad del plan de la membresía del dueño, validado, reciente), `precio_asc` o `recientes`. Solo salen los publicados cuyo dueño tiene membresía vigente (o no tienen dueño).',
  })
  @ApiRespuestaPaginada(EstablecimientoResumenDto)
  @ApiBadRequestResponse({
    description: 'VALIDACION_FALLIDA (filtro fuera del vocabulario o UUID inválido)',
    type: ErrorApiDto,
  })
  catalogo(@Query() filtro: FiltroCatalogoDto): Promise<Pagina<EstablecimientoResumenDto>> {
    return this.experiencias.catalogo(filtro);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Perfil de un establecimiento',
    description:
      'Con sus experiencias activas. Un establecimiento que no está publicado responde 404 (no se revela que existe). ' +
      'La promoción de una experiencia llega `null` si ya venció.',
  })
  @ApiParam({ name: 'slug', description: 'Slug estable del establecimiento.' })
  @ApiOkResponse({ type: EstablecimientoDto })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO', type: ErrorApiDto })
  detalle(@Param('slug') slug: string): Promise<EstablecimientoDto> {
    return this.experiencias.detalle(slug);
  }

  @Post(':slug/solicitudes')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: LIMITE_SOLICITUDES, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Enviar una solicitud de información o disponibilidad',
    description:
      'Sin cuenta. Exige `aceptaDatos: true` (autorización de tratamiento de datos). La solicitud no confirma disponibilidad ni ' +
      'reserva: el establecimiento contacta al visitante. Límite por IP (5 por minuto por defecto).',
  })
  @ApiParam({ name: 'slug', description: 'Slug del establecimiento.' })
  @ApiCreatedResponse({ description: 'Recibida. Sin cuerpo.' })
  @ApiBadRequestResponse({
    description: 'VALIDACION_FALLIDA con `detalles` por campo (incluido `experienciaId` y `aceptaDatos`)',
    type: ErrorApiDto,
  })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiTooManyRequestsResponse({ description: 'DEMASIADAS_SOLICITUDES', type: ErrorApiDto })
  async solicitar(@Param('slug') slug: string, @Body() cuerpo: NuevaSolicitudDto): Promise<void> {
    await this.experiencias.enviarSolicitud(slug, cuerpo);
  }

  @Post(':slug/eventos')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: LIMITE_EVENTOS, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Registrar un evento de interés',
    description:
      'Medición anónima («dispara y olvida»): `vista` al abrir el perfil, `whatsapp` o `telefono` al pulsar el canal. ' +
      'No guarda IP ni datos del visitante. Límite por IP (60 por minuto por defecto).',
  })
  @ApiParam({ name: 'slug', description: 'Slug del establecimiento.' })
  @ApiNoContentResponse({ description: 'Registrado.' })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA (tipo inválido)', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'ESTABLECIMIENTO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiTooManyRequestsResponse({ description: 'DEMASIADAS_SOLICITUDES', type: ErrorApiDto })
  async evento(@Param('slug') slug: string, @Body() cuerpo: RegistrarEventoDto): Promise<void> {
    await this.experiencias.registrarEvento(slug, cuerpo.tipo);
  }
}
