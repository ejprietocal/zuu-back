import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { esUuid, sinNulos } from '../../common/utils/texto.js';
import type { AlcancePedidos } from '../pedidos/domain/alcance.js';
import type { LineaPedido } from '../pedidos/domain/nuevo-pedido.js';
import type { CotizacionDto, CotizacionItemDto } from './dto/cotizacion.dto.js';

export interface DatosCotizacionNueva {
  codigo: string;
  compradorId: string;
  aliadoId: string;
  municipioEntregaId: string;
  subtotal: number;
  transporteEstimado: number;
  totalEstimado: number;
  pedidoId: string;
  notas?: string;
  /** Días de vigencia, contados desde ahora (hora de la base de datos). */
  vigenciaDias: number;
}

type FilaCotizacion = Omit<CotizacionDto, 'items' | 'pedidoId' | 'notas'> & {
  pedidoId: string | null;
  notas: string | null;
};

const COLUMNAS = `
  c.id, c.codigo, c.comprador_id, c.aliado_id, a.nombre AS aliado_nombre, c.municipio_entrega_id,
  m.nombre AS municipio_entrega_nombre, c.subtotal, c.transporte_estimado, c.total_estimado, c.estado, c.pedido_id, c.notas,
  c.created_at AS creado_en, c.vigente_hasta`;

const DESDE = `
  FROM cotizaciones c
  JOIN aliados a ON a.id = c.aliado_id
  JOIN municipios m ON m.id = c.municipio_entrega_id`;

@Injectable()
export class CotizacionesRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Más recientes primero. Sin paginar: el contrato del front es un arreglo. */
  async listar(alcance: AlcancePedidos): Promise<CotizacionDto[]> {
    if (alcance.tipo === 'ninguno') return [];
    const parametros: unknown[] = [];
    let donde = 'TRUE';
    if (alcance.tipo === 'tienda') {
      parametros.push(alcance.aliadoId);
      donde = 'c.aliado_id = $1::uuid';
    } else if (alcance.tipo === 'comprador') {
      parametros.push(alcance.usuarioId);
      donde = 'c.comprador_id = $1::uuid';
    }
    const filas = await this.db.filas<FilaCotizacion>(
      `SELECT ${COLUMNAS} ${DESDE} WHERE ${donde} ORDER BY c.created_at DESC, c.codigo DESC`,
      parametros,
    );
    return this.hidratar(filas);
  }

  /** Por UUID o código (`CT-2026-0006`). No aplica alcance: lo verifica el servicio. */
  async buscar(idOCodigo: string): Promise<CotizacionDto | undefined> {
    const filas = await this.db.filas<FilaCotizacion>(
      `SELECT ${COLUMNAS} ${DESDE} WHERE ${esUuid(idOCodigo) ? 'c.id' : 'c.codigo'} = $1`,
      [idOCodigo],
    );
    return (await this.hidratar(filas))[0];
  }

  // ───────────── escritura (dentro de la transacción de quien llama) ─────────────

  async insertar(tx: Consulta, c: DatosCotizacionNueva): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO cotizaciones (codigo, comprador_id, aliado_id, municipio_entrega_id, subtotal, transporte_estimado,
                                 total_estimado, estado, pedido_id, notas, vigente_hasta)
       VALUES ($1, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, 'enviada', $8::uuid, $9, now() + make_interval(days => $10::int))
       RETURNING id`,
      [
        c.codigo,
        c.compradorId,
        c.aliadoId,
        c.municipioEntregaId,
        c.subtotal,
        c.transporteEstimado,
        c.totalEstimado,
        c.pedidoId,
        c.notas ?? null,
        c.vigenciaDias,
      ],
    );
    if (!fila) throw new Error('El INSERT de la cotización no devolvió id.');
    return fila.id;
  }

  async insertarItems(tx: Consulta, cotizacionId: string, lineas: readonly LineaPedido[]): Promise<void> {
    await tx.ejecutar(
      `INSERT INTO cotizacion_items (cotizacion_id, posicion, producto_id, producto_unidad_id, nombre_producto, nombre_unidad,
                                     cantidad, precio_unitario, subtotal)
       SELECT $1::uuid, t.posicion, t.producto_id, t.unidad_id, t.nombre_producto, t.nombre_unidad, t.cantidad,
              t.precio_unitario, t.subtotal
         FROM unnest($2::int[], $3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::int[], $8::numeric[], $9::numeric[])
              AS t(posicion, producto_id, unidad_id, nombre_producto, nombre_unidad, cantidad, precio_unitario, subtotal)`,
      [
        cotizacionId,
        lineas.map((_, i) => i),
        lineas.map((l) => l.productoId),
        lineas.map((l) => l.unidadId),
        lineas.map((l) => l.nombreProducto),
        lineas.map((l) => l.nombreUnidad),
        lineas.map((l) => l.cantidad),
        lineas.map((l) => l.precioUnitario),
        lineas.map((l) => l.subtotal),
      ],
    );
  }

  // ───────────── mapeo ─────────────

  /** Agrega los renglones de todas las cotizaciones con UNA consulta (no una por cotización). */
  private async hidratar(filas: FilaCotizacion[]): Promise<CotizacionDto[]> {
    if (!filas.length) return [];
    const items = await this.db.filas<CotizacionItemDto & { cotizacionId: string }>(
      `SELECT cotizacion_id, producto_id, producto_unidad_id AS unidad_id, nombre_producto, nombre_unidad, cantidad,
              precio_unitario, subtotal
         FROM cotizacion_items WHERE cotizacion_id = ANY($1::uuid[]) ORDER BY cotizacion_id, posicion`,
      [filas.map((f) => f.id)],
    );
    return filas.map((f): CotizacionDto => {
      const { pedidoId, notas, ...base } = f;
      return {
        ...base,
        items: items
          .filter((i) => i.cotizacionId === f.id)
          .map(({ cotizacionId: _c, ...item }): CotizacionItemDto => item),
        ...sinNulos({ pedidoId, notas }),
      } as CotizacionDto;
    });
  }
}
