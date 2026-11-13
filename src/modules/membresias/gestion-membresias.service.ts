import { Injectable } from '@nestjs/common';
import { resolverPagina, armarPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { mensajeEstadoInvalido, operacionPermitida, validarMotivo, validarNota } from './domain/acciones.js';
import type { Operacion } from './domain/acciones.js';
import { completarPorRol, reporteDeIngresos, serieDeIngresos } from './domain/agregaciones.js';
import { validarConfig } from './domain/config.js';
import { aMembresiaAdmin, aPago, aPlanAdmin } from './domain/mapeo.js';
import { normalizarPago, validarPago } from './domain/pagos.js';
import type { PagoEntrada } from './domain/pagos.js';
import {
  codigoDePlan,
  mensajeDeRango,
  normalizarPlan,
  precioFueraDeRango,
  validarPlan,
  type PlanEntrada,
} from './domain/planes.js';
import { limpiar } from './domain/campos.js';
import {
  hoyEnBogota,
  isoColombia,
  mesDe,
  mesesHasta,
  periodoDeRenovacion,
  primerDiaDelMesSiguiente,
  resolverRangoMeses,
  venceDesde,
} from './domain/vigencia.js';
import {
  MOTIVO_ATENDIDA_POR_ADMIN,
  MOTIVO_CAMBIO_DE_NIVEL,
  ROLES_CON_MEMBRESIA,
} from './domain/vocabularios.js';
import type {
  AccionMembresiaDto,
  AsignarMembresiaDto,
  CambiosConfigDto,
  CambiosPlanDto,
  FiltroMembresiasAdminDto,
  FiltroReporteMembresiasDto,
  NuevoPagoDto,
} from './dto/membresias.dto.js';
import type {
  ConfigMembresiasDto,
  MembresiaAdminDto,
  PagoMembresiaDto,
  PlanMembresiaAdminDto,
  ReporteMembresiasDto,
  ResumenAdminMembresiasDto,
  ResumenMembresiasDto,
} from './dto/membresias-respuestas.dto.js';
import { ErroresMembresias } from './membresias.errores.js';
import { MembresiasRepository } from './membresias.repository.js';

const MESES_SERIE = 12;

/**
 * Administración de membresías (`/admin/membresias/*`): planes, configuración, aprobación, pagos, resumen e ingresos.
 * Contrato: docs/contrato-membresias.md (A1–A12). El rol `admin` lo exige el controlador. Toda operación que cambia una
 * membresía bloquea antes al usuario dueño, así dos acciones simultáneas sobre el mismo usuario se serializan.
 */
@Injectable()
export class GestionMembresiasService {
  constructor(
    private readonly repo: MembresiasRepository,
    private readonly db: DatabaseService,
  ) {}

  // ───────────── planes (A1–A4) ─────────────

  async planes(): Promise<PlanMembresiaAdminDto[]> {
    return (await this.repo.planesAdmin(hoyEnBogota())).map(aPlanAdmin);
  }

  async crearPlan(dto: CambiosPlanDto): Promise<PlanMembresiaAdminDto> {
    const hoy = hoyEnBogota();
    const id = await this.db.transaccion(async (tx) => {
      const plan = await this.validarPlanDto(tx, dto);
      const codigo = codigoDePlan(plan.nombre, await this.repo.codigosDePlanes(tx));
      return this.repo.insertarPlan(tx, plan, codigo);
    });
    return this.planRelleido(id, hoy);
  }

  async guardarPlan(id: string, dto: CambiosPlanDto): Promise<PlanMembresiaAdminDto> {
    if (!esUuid(id)) throw ErroresMembresias.planNoEncontrado();
    const hoy = hoyEnBogota();
    await this.db.transaccion(async (tx) => {
      if (!(await this.repo.plan(id, tx))) throw ErroresMembresias.planNoEncontrado();
      const plan = await this.validarPlanDto(tx, dto);
      await this.repo.actualizarPlan(tx, id, plan);
    });
    return this.planRelleido(id, hoy);
  }

  async activarPlan(id: string, activo: boolean): Promise<PlanMembresiaAdminDto> {
    if (!esUuid(id)) throw ErroresMembresias.planNoEncontrado();
    const hoy = hoyEnBogota();
    await this.db.transaccion(async (tx) => {
      if (!(await this.repo.plan(id, tx))) throw ErroresMembresias.planNoEncontrado();
      await this.repo.activarPlan(tx, id, activo);
    });
    return this.planRelleido(id, hoy);
  }

  /** Normaliza y valida un plan con el rango de precios vigente; un precio fuera de rango como único error tiene su código. */
  private async validarPlanDto(ejecutor: Consulta, dto: CambiosPlanDto): Promise<PlanEntrada> {
    const rango = await this.repo.config(ejecutor);
    const plan = normalizarPlan(dto);
    const errores = validarPlan(plan, rango);
    const claves = Object.keys(errores);
    if (claves.length === 1 && claves[0] === 'precioMensual' && precioFueraDeRango(plan.precioMensual, rango))
      throw ErroresMembresias.precioFueraDeRango(mensajeDeRango(rango));
    if (claves.length) throw ErroresMembresias.validacion(errores);
    return plan;
  }

  private async planRelleido(id: string, hoy: string): Promise<PlanMembresiaAdminDto> {
    const fila = await this.repo.planAdmin(id, hoy);
    if (!fila) throw ErroresMembresias.planNoEncontrado();
    return aPlanAdmin(fila);
  }

  // ───────────── configuración (A5) ─────────────

  config(): Promise<ConfigMembresiasDto> {
    return this.repo.config();
  }

  async guardarConfig(dto: CambiosConfigDto): Promise<ConfigMembresiasDto> {
    const errores = validarConfig(dto);
    if (Object.keys(errores).length) throw ErroresMembresias.validacion(errores);
    await this.db.transaccion((tx) =>
      this.repo.guardarConfig(tx, {
        precioMinimo: dto.precioMinimo,
        precioMaximo: dto.precioMaximo,
        exigirMembresia: dto.exigirMembresia,
      }),
    );
    return this.repo.config();
  }

  // ───────────── membresías (A6–A10) ─────────────

  async listar(filtro: FiltroMembresiasAdminDto): Promise<Pagina<MembresiaAdminDto>> {
    const hoy = hoyEnBogota();
    const ventana = resolverPagina(filtro, 20);
    const { filas, total } = await this.repo.listarAdmin(filtro, ventana, hoy);
    return armarPagina(
      filas.map((f) => aMembresiaAdmin(f, hoy)),
      total,
      ventana,
    );
  }

  /** Normaliza y valida los datos de pago (y la nota opcional) de un cuerpo; lanza `VALIDACION_FALLIDA` si algo falla. */
  private datosDePago(dto: PagoEntrada & { nota?: string }, hoy: string): ReturnType<typeof normalizarPago> & { nota: string } {
    const pago = normalizarPago(dto, hoy);
    const nota = limpiar(dto.nota);
    const errores = { ...validarPago(pago, hoy), ...validarNota(nota) };
    if (Object.keys(errores).length) throw ErroresMembresias.validacion(errores);
    return { ...pago, nota };
  }

  /** A7 · asignación directa: activa de inmediato, sin pasar por solicitud (aliados fundadores, cortesías). */
  async asignar(adminId: string, dto: AsignarMembresiaDto): Promise<MembresiaAdminDto> {
    const hoy = hoyEnBogota();
    const pago = this.datosDePago(dto, hoy);
    const id = await this.db.transaccion(async (tx) => {
      const cuenta = await this.repo.cuenta(dto.usuarioId, tx);
      if (!cuenta) throw ErroresMembresias.usuarioNoEncontrado();
      const rol = ROLES_CON_MEMBRESIA.find((r) => r === cuenta.rol);
      if (!rol) throw ErroresMembresias.usuarioSinRolElegible();
      await this.repo.bloquearUsuario(tx, dto.usuarioId);

      // El admin puede asignar un plan inactivo (p. ej. «Fundador»); lo que no puede es uno que no incluya el rol del usuario.
      const plan = await this.repo.plan(dto.planId, tx);
      if (!plan) throw ErroresMembresias.planNoEncontrado();
      if (!plan.roles.includes(rol)) throw ErroresMembresias.planNoIncluyeRol();

      await this.repo.cancelarActivaDe(tx, dto.usuarioId, MOTIVO_CAMBIO_DE_NIVEL);
      await this.repo.cerrarSolicitudAbierta(tx, dto.usuarioId, MOTIVO_ATENDIDA_POR_ADMIN);
      const vence = venceDesde(hoy, pago.meses);
      const nuevo = await this.repo.insertarActiva(tx, {
        usuarioId: dto.usuarioId,
        planId: plan.id,
        precio: plan.precioMensual,
        inicio: hoy,
        vence,
        nota: pago.nota,
      });
      await this.repo.insertarPago(tx, {
        membresiaId: nuevo,
        monto: pago.monto,
        meses: pago.meses,
        metodo: pago.metodo,
        referencia: pago.referencia,
        pagadoEn: pago.pagadoEn,
        periodoDesde: hoy,
        periodoHasta: vence,
        registradoPor: adminId,
      });
      return nuevo;
    });
    return this.relleer(id, hoy);
  }

  /** A8 · aprobar, rechazar o cancelar una membresía. */
  async actuar(adminId: string, id: string, dto: AccionMembresiaDto): Promise<MembresiaAdminDto> {
    if (!esUuid(id)) throw ErroresMembresias.membresiaNoEncontrada();
    const hoy = hoyEnBogota();
    switch (dto.accion) {
      case 'aprobar':
        await this.aprobar(adminId, id, this.datosDePago(dto, hoy), hoy);
        break;
      case 'rechazar':
      case 'cancelar':
        await this.cerrarConMotivo(id, dto.accion, limpiar(dto.motivo));
        break;
    }
    return this.relleer(id, hoy);
  }

  /**
   * Lee la membresía y bloquea primero al usuario dueño y después la fila (mismo orden siempre: no hay interbloqueos) y
   * comprueba que la operación sea posible en su estado.
   */
  private async bloquear(tx: Consulta, id: string, operacion: Operacion) {
    const previa = await this.repo.membresiaAdmin(id, tx);
    if (!previa) throw ErroresMembresias.membresiaNoEncontrada();
    await this.repo.bloquearUsuario(tx, previa.usuarioId);
    const fila = await this.repo.membresiaAdmin(id, tx, true);
    if (!fila) throw ErroresMembresias.membresiaNoEncontrada();
    if (!operacionPermitida(fila.estado, operacion))
      throw ErroresMembresias.estadoInvalido(mensajeEstadoInvalido(operacion, fila.estado));
    return fila;
  }

  private async aprobar(
    adminId: string,
    id: string,
    pago: ReturnType<GestionMembresiasService['datosDePago']>,
    hoy: string,
  ): Promise<void> {
    await this.db.transaccion(async (tx) => {
      const fila = await this.bloquear(tx, id, 'aprobar');
      // Un cambio de nivel cancela la membresía anterior (sin prorrateo automático: el admin lo ajusta con el monto).
      await this.repo.cancelarActivaDe(tx, fila.usuarioId, MOTIVO_CAMBIO_DE_NIVEL);
      const vence = venceDesde(hoy, pago.meses);
      await this.repo.activar(tx, id, { precio: fila.planPrecioMensual, inicio: hoy, vence, nota: pago.nota || null });
      await this.repo.insertarPago(tx, {
        membresiaId: id,
        monto: pago.monto,
        meses: pago.meses,
        metodo: pago.metodo,
        referencia: pago.referencia,
        pagadoEn: pago.pagadoEn,
        periodoDesde: hoy,
        periodoHasta: vence,
        registradoPor: adminId,
      });
    });
  }

  private async cerrarConMotivo(id: string, accion: 'rechazar' | 'cancelar', motivo: string): Promise<void> {
    const errores = validarMotivo(motivo);
    if (Object.keys(errores).length) throw ErroresMembresias.validacion(errores);
    await this.db.transaccion(async (tx) => {
      await this.bloquear(tx, id, accion);
      await this.repo.cerrar(tx, id, accion === 'rechazar' ? 'rechazada' : 'cancelada', motivo);
    });
  }

  /** A9 · registra un pago de renovación y extiende la vigencia desde el mayor entre hoy y el día siguiente al vencimiento. */
  async registrarPago(adminId: string, id: string, dto: NuevoPagoDto): Promise<PagoMembresiaDto> {
    if (!esUuid(id)) throw ErroresMembresias.membresiaNoEncontrada();
    const hoy = hoyEnBogota();
    const pago = this.datosDePago(dto, hoy);
    const pagoId = await this.db.transaccion(async (tx) => {
      const fila = await this.bloquear(tx, id, 'pago');
      const periodo = periodoDeRenovacion(fila.venceEn as string, hoy, pago.meses);
      const nuevo = await this.repo.insertarPago(tx, {
        membresiaId: id,
        monto: pago.monto,
        meses: pago.meses,
        metodo: pago.metodo,
        referencia: pago.referencia,
        pagadoEn: pago.pagadoEn,
        periodoDesde: periodo.desde,
        periodoHasta: periodo.hasta,
        registradoPor: adminId,
      });
      await this.repo.extenderVigencia(tx, id, periodo.hasta);
      return nuevo;
    });
    const fila = await this.repo.pago(pagoId);
    return aPago(fila as NonNullable<typeof fila>);
  }

  /** A10 · historial de pagos de una membresía, el más reciente primero. */
  async pagos(id: string): Promise<PagoMembresiaDto[]> {
    if (!esUuid(id) || !(await this.repo.membresiaAdmin(id))) throw ErroresMembresias.membresiaNoEncontrada();
    return (await this.repo.pagosDeMembresia(id)).map(aPago);
  }

  private async relleer(id: string, hoy: string): Promise<MembresiaAdminDto> {
    const fila = await this.repo.membresiaAdmin(id);
    if (!fila) throw ErroresMembresias.membresiaNoEncontrada();
    return aMembresiaAdmin(fila, hoy);
  }

  // ───────────── resumen e ingresos (A11–A13) ─────────────

  /** A11 · MRR, ingresos del mes, activas, por vencer, solicitudes y la serie de los últimos 12 meses. */
  async resumen(ahora: Date = new Date()): Promise<ResumenMembresiasDto> {
    const hoy = hoyEnBogota(ahora);
    const mes = mesDe(hoy);
    const meses = mesesHasta(mes, MESES_SERIE);
    const [conteos, porPlan, porRol, ingresos] = await Promise.all([
      this.repo.conteos(hoy),
      this.repo.mrrPorPlan(hoy),
      this.repo.mrrPorRol(hoy),
      this.repo.ingresosPorMes(`${meses[0]}-01`, primerDiaDelMesSiguiente(mes)),
    ]);
    const serie = serieDeIngresos(ingresos, meses);
    return {
      generadoEn: isoColombia(ahora),
      activas: conteos.activas,
      porVencer: conteos.porVencer,
      vencidas: conteos.vencidas,
      solicitudes: conteos.solicitudes,
      ingresosMes: serie.at(-1)?.ingresos ?? 0,
      mrr: conteos.mrr,
      porPlan,
      porRol: completarPorRol(porRol),
      serie,
    };
  }

  /** Lo que el panel general (`GET /admin/resumen`) muestra de membresías: el bloque `membresias` y lo pendiente de aprobar. */
  async resumenParaPanel(ahora: Date = new Date()): Promise<{ membresias: ResumenAdminMembresiasDto; porAprobar: number }> {
    const hoy = hoyEnBogota(ahora);
    const mes = mesDe(hoy);
    const [conteos, ingresos, porAprobar] = await Promise.all([
      this.repo.conteos(hoy),
      this.repo.ingresosPorMes(`${mes}-01`, primerDiaDelMesSiguiente(mes)),
      this.repo.solicitudesPorAprobar(),
    ]);
    return {
      membresias: {
        activas: conteos.activas,
        porVencer: conteos.porVencer,
        solicitudes: conteos.solicitudes,
        ingresosMes: ingresos.find((i) => i.periodo === mes)?.ingresos ?? 0,
        mrr: conteos.mrr,
      },
      porAprobar,
    };
  }

  /** A12 · ingresos por mes, plan y rol entre dos meses (por defecto, los últimos 12). */
  async reporte(filtro: FiltroReporteMembresiasDto, ahora: Date = new Date()): Promise<ReporteMembresiasDto> {
    const rango = resolverRangoMeses(filtro.desde, filtro.hasta, hoyEnBogota(ahora));
    if ('error' in rango) throw ErroresMembresias.periodoInvalido(rango.error);
    const pagos = await this.repo.pagosParaReporte(`${rango.desde}-01`, primerDiaDelMesSiguiente(rango.hasta));
    return { desde: rango.desde, hasta: rango.hasta, ...reporteDeIngresos(pagos, rango.desde, rango.hasta) };
  }
}

