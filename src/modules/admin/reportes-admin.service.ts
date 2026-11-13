import { Injectable } from '@nestjs/common';
import { ErroresAdmin } from './admin.errores.js';
import {
  completarComisionesPorEstado,
  completarPedidosPorEstado,
  completarRoles,
  ESTADOS_EN_TRAMITE,
  resumirComisiones,
  sumarEstadosComision,
  totalesDeVentas,
  ventasPorAliado,
  ventasPorCategoria,
  ventasPorPeriodo,
} from './domain/agregaciones.js';
import { errorDeRangoMeses, isoColombia } from './domain/periodos.js';
import type { FiltroReporteDto } from './dto/admin.dto.js';
import type { ReporteComisionesDto, ReporteVentasDto, ResumenAdminDto } from './dto/admin-respuestas.dto.js';
import { ReportesAdminRepository } from './reportes-admin.repository.js';

/** Panel general y reportes de administración. Las definiciones de «venta» y de los periodos están en `domain/agregaciones.ts`. */
@Injectable()
export class ReportesAdminService {
  constructor(private readonly repo: ReportesAdminRepository) {}

  /** `GET /admin/resumen`: KPIs de todo el histórico (ventas, comisiones, pedidos, usuarios, aliados y pendientes). */
  async resumen(ahora: Date = new Date()): Promise<ResumenAdminDto> {
    const [
      pedidosVenta,
      pedidosCrudos,
      comisionesCrudas,
      totalesUsuarios,
      rolesCrudos,
      aliados,
      liquidacionesPorPagar,
      profesionalesPorVerificar,
      establecimientosPorAprobar,
    ] = await Promise.all([
      this.repo.pedidosVenta(),
      this.repo.pedidosPorEstado(),
      this.repo.comisionesPorEstado(),
      this.repo.totalesUsuarios(),
      this.repo.usuariosPorRol(),
      this.repo.aliadosPorEstado(),
      this.repo.liquidacionesPorPagar(),
      this.repo.profesionalesPorVerificar(),
      this.repo.establecimientosPorAprobar(),
    ]);

    const pedidosPorEstado = completarPedidosPorEstado(pedidosCrudos);
    const enTramite = pedidosPorEstado.filter((p) => ESTADOS_EN_TRAMITE.includes(p.estado));
    const comisionesPorEstado = completarComisionesPorEstado(comisionesCrudas);

    return {
      generadoEn: isoColombia(ahora),
      ventas: {
        total: pedidosVenta.reduce((s, p) => s + p.subtotal, 0),
        pedidos: pedidosVenta.length,
        enTramite: enTramite.reduce((s, p) => s + p.valor, 0),
        pedidosEnTramite: enTramite.reduce((s, p) => s + p.cantidad, 0),
      },
      comisiones: { generadas: resumirComisiones(comisionesPorEstado).totalGenerado, porEstado: comisionesPorEstado },
      pedidosPorEstado,
      usuarios: {
        total: totalesUsuarios.total,
        activos: totalesUsuarios.activos,
        inactivos: totalesUsuarios.total - totalesUsuarios.activos,
        porRol: completarRoles(rolesCrudos),
      },
      aliados: {
        aprobados: aliados.aprobado,
        pendientes: aliados.pendiente,
        suspendidos: aliados.suspendido,
        total: aliados.aprobado + aliados.pendiente + aliados.suspendido,
      },
      ventasPorPeriodo: ventasPorPeriodo(pedidosVenta),
      ventasPorAliado: ventasPorAliado(pedidosVenta),
      ventasPorCategoria: ventasPorCategoria(pedidosVenta),
      atencion: {
        aliadosPorAprobar: aliados.pendiente,
        profesionalesPorVerificar,
        establecimientosPorAprobar,
        reclamacionesAbiertas: pedidosPorEstado.find((p) => p.estado === 'en_reclamacion')?.cantidad ?? 0,
        comisionesPorLiquidar: sumarEstadosComision(comisionesPorEstado, ['confirmada', 'ajustada']),
        liquidacionesPorPagar,
      },
    };
  }

  /** `GET /admin/reportes/ventas`: por periodo, por aliado y por categoría, entre dos meses (inclusivos). */
  async reporteVentas(filtro: FiltroReporteDto): Promise<ReporteVentasDto> {
    this.validarPeriodo(filtro);
    const pedidos = await this.repo.pedidosVenta(filtro);
    const porAliado = ventasPorAliado(pedidos);
    return {
      ...(filtro.desde ? { desde: filtro.desde } : {}),
      ...(filtro.hasta ? { hasta: filtro.hasta } : {}),
      totales: totalesDeVentas(porAliado, pedidos.length),
      porPeriodo: ventasPorPeriodo(pedidos),
      porAliado,
      porCategoria: ventasPorCategoria(pedidos),
    };
  }

  /** `GET /admin/reportes/comisiones`: comisiones por estado, entre dos meses (por mes de creación de la comisión). */
  async reporteComisiones(filtro: FiltroReporteDto): Promise<ReporteComisionesDto> {
    this.validarPeriodo(filtro);
    const porEstado = completarComisionesPorEstado(await this.repo.comisionesPorEstado(filtro));
    return {
      ...(filtro.desde ? { desde: filtro.desde } : {}),
      ...(filtro.hasta ? { hasta: filtro.hasta } : {}),
      ...resumirComisiones(porEstado),
      porEstado,
    };
  }

  private validarPeriodo(filtro: FiltroReporteDto): void {
    const error = errorDeRangoMeses(filtro.desde, filtro.hasta);
    if (error) throw ErroresAdmin.periodoInvalido(error);
  }
}
