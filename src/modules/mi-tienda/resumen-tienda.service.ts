import { Injectable } from '@nestjs/common';
import { rangoAnterior, rangoDe, type PeriodoPanel } from './domain/periodos.js';
import { estadoStock } from './domain/productos.js';
import { serieDiaria, totalEnRango, visitasEstimadas } from './domain/ventas.js';
import type { AlertaInventarioDto, ResumenTiendaDto } from './dto/mi-tienda-respuestas.dto.js';
import { ErroresTienda } from './mi-tienda.errores.js';
import { ResumenTiendaRepository } from './resumen-tienda.repository.js';

const PEDIDOS_EN_ATENCION = 5;
const ALERTAS_EN_ATENCION = 6;

/** Resumen del panel del vendedor. Usa solo datos reales de SU tienda: nada de series de ejemplo. */
@Injectable()
export class ResumenTiendaService {
  constructor(private readonly repo: ResumenTiendaRepository) {}

  async resumen(aliadoId: string, periodo: PeriodoPanel, ahora: Date = new Date()): Promise<ResumenTiendaDto> {
    const rango = rangoDe(periodo, ahora);
    const previo = rangoAnterior(rango);

    const [tienda, ventasDias, pedidosRecibidos, contadores, comisiones, alertasCrudas, pedidosPorAceptar] =
      await Promise.all([
        this.repo.tienda(aliadoId),
        // Una sola consulta cubre el periodo y el anterior (contiguos): se reparte en memoria.
        this.repo.ventasPorDia(aliadoId, previo.desde, rango.hasta),
        this.repo.pedidosRecibidos(aliadoId, rango.desde, rango.hasta),
        this.repo.contadores(aliadoId),
        this.repo.comisiones(aliadoId),
        this.repo.alertasInventario(aliadoId),
        this.repo.pedidosPorAceptar(aliadoId, PEDIDOS_EN_ATENCION),
      ]);
    if (!tienda) throw ErroresTienda.tiendaNoEncontrada();

    const actual = totalEnRango(ventasDias, rango);
    const alertas = alertasCrudas
      .map((a): AlertaInventarioDto => ({ ...a, estado: estadoStock(a) === 'agotado' ? 'agotado' : 'bajo' }))
      .sort(
        (a, b) =>
          Number(b.estado === 'agotado') - Number(a.estado === 'agotado') ||
          a.cantidad - b.cantidad ||
          a.productoNombre.localeCompare(b.productoNombre, 'es') ||
          a.unidadNombre.localeCompare(b.unidadNombre, 'es'),
      );

    return {
      periodo,
      desde: rango.desde,
      hasta: rango.hasta,
      tienda: {
        id: tienda.id,
        slug: tienda.slug,
        nombre: tienda.nombre,
        logo: tienda.logo,
        estado: tienda.estado,
        verificado: tienda.verificado,
      },
      ventas: {
        total: actual.total,
        pedidos: actual.pedidos,
        anterior: totalEnRango(ventasDias, previo).total,
        porEntregar: contadores.porEntregar,
      },
      pedidosRecibidos,
      pedidosPorAceptar: contadores.pedidosPorAceptar,
      inventario: {
        agotados: alertas.filter((a) => a.estado === 'agotado').length,
        bajos: alertas.filter((a) => a.estado === 'bajo').length,
      },
      comisiones,
      visitas: { periodo: visitasEstimadas(tienda.visitas, tienda.creadoEn, ahora, rango.dias), total: tienda.visitas },
      ventasPorDia: serieDiaria(ventasDias, rango),
      atencion: { pedidos: pedidosPorAceptar, inventario: alertas.slice(0, ALERTAS_EN_ATENCION) },
      catalogo: { productos: contadores.productos, activos: contadores.productosActivos },
      coberturaMunicipios: contadores.coberturaMunicipios,
    };
  }
}
