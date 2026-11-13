import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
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
} from '@nestjs/swagger';
import { ApiRespuestaPaginada } from '../../common/decorators/api-paginado.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import type { Pagina } from '../../common/utils/paginacion.js';
import { GestionMembresiasService } from '../membresias/gestion-membresias.service.js';
import {
  AccionMembresiaDto,
  ActivarPlanDto,
  AsignarMembresiaDto,
  CambiosConfigDto,
  CambiosPlanDto,
  FiltroMembresiasAdminDto,
  FiltroReporteMembresiasDto,
  NuevoPagoDto,
} from '../membresias/dto/membresias.dto.js';
import {
  ConfigMembresiasDto,
  MembresiaAdminDto,
  PagoMembresiaDto,
  PlanMembresiaAdminDto,
  ReporteMembresiasDto,
  ResumenMembresiasDto,
} from '../membresias/dto/membresias-respuestas.dto.js';

/**
 * Administración de membresías: planes, configuración, aprobación, pagos, resumen e ingresos. Solo el rol `admin` llega a la
 * lógica; cualquier otro recibe `SIN_PERMISO`. Contrato: docs/contrato-membresias.md (A1–A11). Las rutas fijas
 * (`planes`, `config`, `resumen`) se declaran antes que las de `:id`.
 */
@ApiTags('Admin · Membresías')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin/membresias')
export class MembresiasAdminController {
  constructor(private readonly membresias: GestionMembresiasService) {}

  // ───────────── planes ─────────────

  @Get('planes')
  @ApiOperation({
    summary: 'Planes de membresía (todos)',
    description: 'Activos e inactivos, con cuántas membresías vigentes tiene cada uno.',
  })
  @ApiOkResponse({ type: PlanMembresiaAdminDto, isArray: true })
  planes(): Promise<PlanMembresiaAdminDto[]> {
    return this.membresias.planes();
  }

  @Post('planes')
  @ApiOperation({
    summary: 'Crear un plan',
    description:
      'El precio debe estar dentro del rango de la configuración (`PRECIO_FUERA_DE_RANGO` si no). El código del plan se ' +
      'genera del nombre y no cambia.',
  })
  @ApiCreatedResponse({ type: PlanMembresiaAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA o PRECIO_FUERA_DE_RANGO', type: ErrorApiDto })
  crearPlan(@Body() dto: CambiosPlanDto): Promise<PlanMembresiaAdminDto> {
    return this.membresias.crearPlan(dto);
  }

  @Put('planes/:id')
  @ApiOperation({
    summary: 'Guardar un plan',
    description:
      'Reemplazo total de los campos editables. Cambiar el precio no altera las membresías ya aprobadas (guardan su precio).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlanMembresiaAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA o PRECIO_FUERA_DE_RANGO', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'PLAN_NO_ENCONTRADO', type: ErrorApiDto })
  guardarPlan(@Param('id') id: string, @Body() dto: CambiosPlanDto): Promise<PlanMembresiaAdminDto> {
    return this.membresias.guardarPlan(id, dto);
  }

  @Patch('planes/:id')
  @ApiOperation({
    summary: 'Activar o desactivar un plan',
    description: 'Un plan nunca se borra. Uno inactivo no se puede solicitar; las membresías que ya lo tienen siguen vigentes.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlanMembresiaAdminDto })
  @ApiNotFoundResponse({ description: 'PLAN_NO_ENCONTRADO', type: ErrorApiDto })
  activarPlan(@Param('id') id: string, @Body() dto: ActivarPlanDto): Promise<PlanMembresiaAdminDto> {
    return this.membresias.activarPlan(id, dto.activo);
  }

  // ───────────── configuración ─────────────

  @Get('config')
  @ApiOperation({ summary: 'Configuración de membresías', description: 'Rango de precios e interruptor `exigirMembresia`.' })
  @ApiOkResponse({ type: ConfigMembresiasDto })
  config(): Promise<ConfigMembresiasDto> {
    return this.membresias.config();
  }

  @Put('config')
  @ApiOperation({
    summary: 'Guardar la configuración',
    description:
      'Mover el rango no re-valida los planes existentes (solo los nuevos y los editados). Con `exigirMembresia = false` no ' +
      'hay filtro de visibilidad, ni prioridad, ni insignia, ni límites.',
  })
  @ApiOkResponse({ type: ConfigMembresiasDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  guardarConfig(@Body() dto: CambiosConfigDto): Promise<ConfigMembresiasDto> {
    return this.membresias.guardarConfig(dto);
  }

  // ───────────── resumen ─────────────

  @Get('resumen')
  @ApiOperation({
    summary: 'Resumen de membresías',
    description:
      'Activas, por vencer (30 días), vencidas y solicitudes; ingresos del mes; ingreso mensual recurrente (MRR) total, ' +
      'por plan y por rol; y la serie de ingresos de los últimos 12 meses.',
  })
  @ApiOkResponse({ type: ResumenMembresiasDto })
  resumen(): Promise<ResumenMembresiasDto> {
    return this.membresias.resumen();
  }

  // ───────────── membresías ─────────────

  @Get()
  @ApiOperation({
    summary: 'Listar membresías y solicitudes',
    description:
      'Las solicitudes primero y luego por vencimiento; paginado (20 por defecto, máx. 100). Filtros: `estado` (ya resuelto: ' +
      '`vencida` = activa cuya vigencia terminó), `rol`, `planId`, `q` y `porVencer`.',
  })
  @ApiRespuestaPaginada(MembresiaAdminDto)
  listar(@Query() filtro: FiltroMembresiasAdminDto): Promise<Pagina<MembresiaAdminDto>> {
    return this.membresias.listar(filtro);
  }

  @Post()
  @ApiOperation({
    summary: 'Asignar una membresía',
    description:
      'Crea una membresía activa para un usuario sin pasar por solicitud (aliados fundadores, cortesías), con su pago. Si ya ' +
      'tenía una activa, pasa a cancelada («Cambio de nivel»); su solicitud abierta queda atendida.',
  })
  @ApiCreatedResponse({ type: MembresiaAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'USUARIO_NO_ENCONTRADO o PLAN_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'USUARIO_SIN_ROL_ELEGIBLE o PLAN_NO_DISPONIBLE', type: ErrorApiDto })
  asignar(@UsuarioActual() admin: UsuarioAutenticado, @Body() dto: AsignarMembresiaDto): Promise<MembresiaAdminDto> {
    return this.membresias.asignar(admin.id, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Aprobar, rechazar o cancelar',
    description:
      '`aprobar` (solo solicitudes) exige `meses`, `metodo` y `monto`: crea el pago, activa la membresía y fija su vigencia ' +
      '(inicio hoy; vence el último día del periodo pagado). `rechazar` (solo solicitudes) y `cancelar` (solo aprobadas) ' +
      'exigen `motivo`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: MembresiaAdminDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'MEMBRESIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'ESTADO_INVALIDO (la acción no aplica en ese estado)', type: ErrorApiDto })
  actuar(
    @UsuarioActual() admin: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() dto: AccionMembresiaDto,
  ): Promise<MembresiaAdminDto> {
    return this.membresias.actuar(admin.id, id, dto);
  }

  @Post(':id/pagos')
  @ApiOperation({
    summary: 'Registrar un pago (renovación)',
    description:
      'Extiende la vigencia desde el mayor entre hoy y el día siguiente al vencimiento actual. Solo en membresías aprobadas ' +
      '(aunque estén vencidas).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiCreatedResponse({ type: PagoMembresiaDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA con `detalles` por campo', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'MEMBRESIA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'ESTADO_INVALIDO', type: ErrorApiDto })
  registrarPago(
    @UsuarioActual() admin: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() dto: NuevoPagoDto,
  ): Promise<PagoMembresiaDto> {
    return this.membresias.registrarPago(admin.id, id, dto);
  }

  @Get(':id/pagos')
  @ApiOperation({ summary: 'Historial de pagos de una membresía', description: 'El más reciente primero.' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PagoMembresiaDto, isArray: true })
  @ApiNotFoundResponse({ description: 'MEMBRESIA_NO_ENCONTRADA', type: ErrorApiDto })
  pagos(@Param('id') id: string): Promise<PagoMembresiaDto[]> {
    return this.membresias.pagos(id);
  }
}

/** Reporte de ingresos por membresías (`GET /admin/reportes/membresias`). */
@ApiTags('Admin · Membresías')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin/reportes/membresias')
export class MembresiasReporteAdminController {
  constructor(private readonly membresias: GestionMembresiasService) {}

  @Get()
  @ApiOperation({
    summary: 'Reporte de ingresos por membresías',
    description:
      'Pagos registrados entre dos meses `AAAA-MM` (inclusivos), por mes, por plan y por rol. Sin valores: los últimos 12 meses.',
  })
  @ApiOkResponse({ type: ReporteMembresiasDto })
  @ApiBadRequestResponse({ description: 'PERIODO_INVALIDO o VALIDACION_FALLIDA', type: ErrorApiDto })
  reporte(@Query() filtro: FiltroReporteMembresiasDto): Promise<ReporteMembresiasDto> {
    return this.membresias.reporte(filtro);
  }
}
