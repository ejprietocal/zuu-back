import { Body, Controller, Get, Param, Patch, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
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
import { ComisionesService } from '../comisiones/comisiones.service.js';
import { LiquidacionDto, ReglaComisionDto, ReglaComisionEntradaDto } from '../comisiones/dto/comision.dto.js';
import { ReglasComisionService } from '../comisiones/reglas-comision.service.js';
import { AliadosAdminService } from './aliados-admin.service.js';
import {
  CambioProfesionalAdminDto,
  CambioUsuarioDto,
  FiltroAdminAliadosDto,
  FiltroAdminProfesionalesDto,
  FiltroOperacionesDto,
  FiltroReporteDto,
  FiltroUsuariosAdminDto,
  SuspenderAliadoDto,
} from './dto/admin.dto.js';
import {
  AliadoAdminDto,
  OperacionEventoDto,
  ProfesionalAdminDto,
  ReporteComisionesDto,
  ReporteVentasDto,
  ResumenAdminDto,
  UsuarioAdminDto,
} from './dto/admin-respuestas.dto.js';
import { OperacionesAdminService } from './operaciones-admin.service.js';
import { ProfesionalesAdminService } from './profesionales-admin.service.js';
import { ReportesAdminService } from './reportes-admin.service.js';
import { UsuariosAdminService } from './usuarios-admin.service.js';

/**
 * Administración de Zu-Agroo: panel general, usuarios, tiendas, bitácora, comisiones, liquidaciones y reportes.
 * Solo el rol `admin` llega a la lógica; cualquier otro recibe `SIN_PERMISO`.
 */
@ApiTags('Admin')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO', type: ErrorApiDto })
@ApiForbiddenResponse({ description: 'SIN_PERMISO (solo administradores)', type: ErrorApiDto })
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(
    private readonly reportes: ReportesAdminService,
    private readonly usuarios: UsuariosAdminService,
    private readonly aliados: AliadosAdminService,
    private readonly profesionales: ProfesionalesAdminService,
    private readonly operaciones: OperacionesAdminService,
    private readonly comisiones: ComisionesService,
    private readonly reglas: ReglasComisionService,
  ) {}

  // ───────────── panel general ─────────────

  @Get('resumen')
  @ApiOperation({
    summary: 'Resumen del panel general',
    description:
      'KPIs de todo el histórico: ventas, comisiones, pedidos por estado, usuarios, tiendas y lo que requiere atención. ' +
      '«Venta» = pedido confirmado, entregado o en reclamación, por el subtotal de productos (sin transporte).',
  })
  @ApiOkResponse({ type: ResumenAdminDto })
  resumen(): Promise<ResumenAdminDto> {
    return this.reportes.resumen();
  }

  // ───────────── usuarios ─────────────

  @Get('usuarios')
  @ApiOperation({
    summary: 'Listar usuarios',
    description: 'Paginado (50 por defecto), con filtros por rol, estado y texto. Por nombre.',
  })
  @ApiRespuestaPaginada(UsuarioAdminDto)
  listarUsuarios(@Query() filtro: FiltroUsuariosAdminDto): Promise<Pagina<UsuarioAdminDto>> {
    return this.usuarios.listar(filtro);
  }

  @Patch('usuarios/:id')
  @ApiOperation({
    summary: 'Activar, desactivar o cambiar el rol de un usuario',
    description:
      'Un administrador no puede desactivarse ni cambiarse el rol a sí mismo (`NO_A_SI_MISMO`). Pasar a `vendedor` ' +
      'exige que el usuario ya tenga tienda. El rol reemplaza al actual. Un usuario desactivado no puede iniciar sesión.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID del usuario.' })
  @ApiOkResponse({ type: UsuarioAdminDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o ROL_INVALIDO', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'USUARIO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'NO_A_SI_MISMO o ALIADO_REQUERIDO', type: ErrorApiDto })
  actualizarUsuario(
    @UsuarioActual() admin: UsuarioAutenticado,
    @Param('id') id: string,
    @Body() cambio: CambioUsuarioDto,
  ): Promise<UsuarioAdminDto> {
    return this.usuarios.actualizar(admin.id, id, cambio);
  }

  // ───────────── aliados (tiendas) ─────────────

  @Get('aliados')
  @ApiOperation({
    summary: 'Listar tiendas',
    description: 'Con dueño, categorías, cobertura y desempeño. Las pendientes primero; paginado (50 por defecto).',
  })
  @ApiRespuestaPaginada(AliadoAdminDto)
  listarAliados(@Query() filtro: FiltroAdminAliadosDto): Promise<Pagina<AliadoAdminDto>> {
    return this.aliados.listar(filtro);
  }

  @Patch('aliados/:id/aprobar')
  @ApiOperation({
    summary: 'Aprobar una tienda',
    description: 'Pendiente → aprobado y verificado. Desde ahí la tienda y sus productos aparecen en el marketplace.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la tienda.' })
  @ApiOkResponse({ type: AliadoAdminDto })
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: la tienda no está pendiente', type: ErrorApiDto })
  aprobarAliado(@Param('id') id: string): Promise<AliadoAdminDto> {
    return this.aliados.aprobar(id);
  }

  @Patch('aliados/:id/suspender')
  @ApiOperation({
    summary: 'Suspender una tienda',
    description:
      'Aprobado → suspendido (sale del marketplace). Exige `motivo` (mínimo 5 caracteres); queda registrado.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la tienda.' })
  @ApiOkResponse({ type: AliadoAdminDto })
  @ApiBadRequestResponse({ description: 'MOTIVO_REQUERIDO', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: la tienda no está aprobada', type: ErrorApiDto })
  suspenderAliado(@Param('id') id: string, @Body() cuerpo: SuspenderAliadoDto): Promise<AliadoAdminDto> {
    return this.aliados.suspender(id, cuerpo.motivo);
  }

  @Patch('aliados/:id/reactivar')
  @ApiOperation({ summary: 'Reactivar una tienda', description: 'Suspendido → aprobado: vuelve al marketplace.' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la tienda.' })
  @ApiOkResponse({ type: AliadoAdminDto })
  @ApiNotFoundResponse({ description: 'ALIADO_NO_ENCONTRADO', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'TRANSICION_INVALIDA: la tienda no está suspendida', type: ErrorApiDto })
  reactivarAliado(@Param('id') id: string): Promise<AliadoAdminDto> {
    return this.aliados.reactivar(id);
  }

  // ───────────── profesionales ─────────────

  @Get('profesionales')
  @ApiOperation({
    summary: 'Listar fichas de profesionales',
    description:
      'Fichas cuyo usuario tiene hoy el rol `profesional`, con la ficha completa y su estado de moderación. ' +
      'Orden: en revisión, incompletas, publicadas y desactivadas; dentro de cada grupo, la más reciente primero. Paginado (50 por defecto).',
  })
  @ApiRespuestaPaginada(ProfesionalAdminDto)
  listarProfesionales(@Query() filtro: FiltroAdminProfesionalesDto): Promise<Pagina<ProfesionalAdminDto>> {
    return this.profesionales.listar(filtro);
  }

  @Patch('profesionales/:id')
  @ApiOperation({
    summary: 'Verificar, desactivar o reactivar una ficha',
    description:
      '`verificado: true` publica la ficha en el directorio (exige ficha completa) y fija `verificadoEn`; `false` quita la ' +
      'verificación. `activo: false` la desactiva sin borrar nada. Son independientes; al menos uno es obligatorio y un valor ' +
      'igual al actual es válido (idempotente).',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la ficha (`id` del profesional, no `usuarioId`).' })
  @ApiOkResponse({ type: ProfesionalAdminDto })
  @ApiBadRequestResponse({ description: 'SIN_CAMBIOS o VALIDACION_FALLIDA', type: ErrorApiDto })
  @ApiNotFoundResponse({
    description: 'PROFESIONAL_NO_ENCONTRADO (no existe o su usuario ya no tiene el rol)',
    type: ErrorApiDto,
  })
  @ApiConflictResponse({
    description: 'FICHA_INCOMPLETA: se intentó verificar una ficha a la que le faltan datos',
    type: ErrorApiDto,
  })
  actualizarProfesional(
    @Param('id') id: string,
    @Body() cambio: CambioProfesionalAdminDto,
  ): Promise<ProfesionalAdminDto> {
    return this.profesionales.actualizar(id, cambio);
  }

  // ───────────── operaciones ─────────────

  @Get('operaciones')
  @ApiOperation({
    summary: 'Bitácora global de operaciones',
    description:
      'Los eventos de trazabilidad (solo-inserción) de todos los pedidos, de lo más reciente a lo más antiguo, con el ' +
      'código del pedido, la tienda y el total. `desde` y `hasta` son días `YYYY-MM-DD` en hora de Colombia, inclusivos. ' +
      'Paginado (30 por defecto).',
  })
  @ApiRespuestaPaginada(OperacionEventoDto)
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA: día con formato inválido', type: ErrorApiDto })
  listarOperaciones(@Query() filtro: FiltroOperacionesDto): Promise<Pagina<OperacionEventoDto>> {
    return this.operaciones.listar(filtro);
  }

  // ───────────── comisiones y liquidaciones ─────────────

  @Get('comisiones/config')
  @ApiOperation({ summary: 'Reglas de comisión', description: 'Todas las reglas, activas e inactivas.' })
  @ApiOkResponse({ type: [ReglaComisionDto] })
  reglasDeComision(): Promise<ReglaComisionDto[]> {
    return this.reglas.listar();
  }

  @Put('comisiones/config')
  @ApiOperation({
    summary: 'Crear o actualizar una regla de comisión',
    description:
      'Sin `id` crea la regla; con `id` la actualiza. Valida 0–100 %, el objetivo según el alcance (aliado, categoría o ' +
      'tipo de operación), una sola regla activa por alcance y objetivo, y que siempre quede una regla global activa. ' +
      'Aplica a los pedidos nuevos: las comisiones ya calculadas no cambian.',
  })
  @ApiOkResponse({ type: ReglaComisionDto })
  @ApiBadRequestResponse({ description: 'PORCENTAJE_INVALIDO u OBJETIVO_REQUERIDO', type: ErrorApiDto })
  @ApiNotFoundResponse({ description: 'REGLA_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'REGLA_DUPLICADA o GLOBAL_REQUERIDA', type: ErrorApiDto })
  guardarRegla(@Body() regla: ReglaComisionEntradaDto): Promise<ReglaComisionDto> {
    return this.reglas.guardar(regla);
  }

  @Patch('liquidaciones/:id/pagar')
  @ApiOperation({
    summary: 'Pagar una liquidación',
    description: 'La liquidación pasa a «pagada» (con la fecha de hoy) y sus comisiones también.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la liquidación.' })
  @ApiOkResponse({ type: LiquidacionDto })
  @ApiNotFoundResponse({ description: 'LIQUIDACION_NO_ENCONTRADA', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'YA_PAGADA', type: ErrorApiDto })
  pagarLiquidacion(@Param('id') id: string): Promise<LiquidacionDto> {
    return this.comisiones.pagarLiquidacion(id);
  }

  // ───────────── reportes ─────────────

  @Get('reportes/ventas')
  @ApiOperation({
    summary: 'Reporte de ventas',
    description:
      'Por periodo (mes de creación), por tienda y por categoría, entre dos meses `YYYY-MM` inclusivos. «Venta» = pedido ' +
      'confirmado, entregado o en reclamación, por el subtotal sin transporte. Las ventas por categoría reparten la ' +
      'comisión en proporción a los ítems.',
  })
  @ApiOkResponse({ type: ReporteVentasDto })
  @ApiBadRequestResponse({ description: 'PERIODO_INVALIDO', type: ErrorApiDto })
  reporteVentas(@Query() filtro: FiltroReporteDto): Promise<ReporteVentasDto> {
    return this.reportes.reporteVentas(filtro);
  }

  @Get('reportes/comisiones')
  @ApiOperation({
    summary: 'Reporte de comisiones',
    description:
      'Comisiones por estado (siempre los cinco), entre dos meses `YYYY-MM` inclusivos (por mes de creación de la comisión).',
  })
  @ApiOkResponse({ type: ReporteComisionesDto })
  @ApiBadRequestResponse({ description: 'PERIODO_INVALIDO', type: ErrorApiDto })
  reporteComisiones(@Query() filtro: FiltroReporteDto): Promise<ReporteComisionesDto> {
    return this.reportes.reporteComisiones(filtro);
  }
}
