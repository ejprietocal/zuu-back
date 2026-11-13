import { Injectable } from '@nestjs/common';
import { ErroresAdmin } from './admin.errores.js';
import {
  completarPedidosPorEstado,
  completarRoles,
  ESTADOS_EN_TRAMITE,
  totalesDeVentas,
  ventasPorAliado,
  ventasPorCategoria,
  ventasPorPeriodo,
} from './domain/agregaciones.js';
import { errorDeRangoMeses, isoColombia } from './domain/periodos.js';
import type { FiltroReporteDto } from './dto/admin.dto.js';
import type { ReporteVentasDto, ResumenAdminDto } from './dto/admin-respuestas.dto.js';
import { GestionMembresiasService } from '../membresias/gestion-membresias.service.js';
import { ReportesAdminRepository } from './reportes-admin.repository.js';

/** Panel general y reportes de administración. Las definiciones de «venta» y de los periodos están en `domain/agregaciones.ts`. */
@Injectable()
export class ReportesAdminService {
  constructor(
    private readonly repo: ReportesAdminRepository,
    private readonly membresias: GestionMembresiasService,
  ) {}

  /** `GET /admin/resumen`: KPIs de todo el histórico (ventas, pedidos, usuarios, aliados y pendientes). */
  async resumen(ahora: Date = new Date()): Promise<ResumenAdminDto> {
    const [
      pedidosVenta,
      pedidosCrudos,
      totalesUsuarios,
      rolesCrudos,
      aliados,
      profesionalesPorVerificar,
      establecimientosPorAprobar,
      panelMembresias,
    ] = await Promise.all([
      this.repo.pedidosVenta(),
      this.repo.pedidosPorEstado(),
      this.repo.totalesUsuarios(),
      this.repo.usuariosPorRol(),
      this.repo.aliadosPorEstado(),
      this.repo.profesionalesPorVerificar(),
      this.repo.establecimientosPorAprobar(),
      this.membresias.resumenParaPanel(ahora),
    ]);

    const pedidosPorEstado = completarPedidosPorEstado(pedidosCrudos);
    const enTramite = pedidosPorEstado.filter((p) => ESTADOS_EN_TRAMITE.includes(p.estado));

    return {
      generadoEn: isoColombia(ahora),
      ventas: {
        total: pedidosVenta.reduce((s, p) => s + p.subtotal, 0),
        pedidos: pedidosVenta.length,
        enTramite: enTramite.reduce((s, p) => s + p.valor, 0),
        pedidosEnTramite: enTramite.reduce((s, p) => s + p.cantidad, 0),
      },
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
      membresias: panelMembresias.membresias,
      atencion: {
        aliadosPorAprobar: aliados.pendiente,
        profesionalesPorVerificar,
        establecimientosPorAprobar,
        membresiasPorAprobar: panelMembresias.porAprobar,
        reclamacionesAbiertas: pedidosPorEstado.find((p) => p.estado === 'en_reclamacion')?.cantidad ?? 0,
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

  private validarPeriodo(filtro: FiltroReporteDto): void {
    const error = errorDeRangoMeses(filtro.desde, filtro.hasta);
    if (error) throw ErroresAdmin.periodoInvalido(error);
  }
}
