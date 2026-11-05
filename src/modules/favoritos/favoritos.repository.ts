import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { ItemSolicitado } from '../pedidos/domain/nuevo-pedido.js';
import type { ListaRecurrenteDto } from './dto/favoritos.dto.js';

interface FilaLista {
  id: string;
  nombre: string;
}

interface FilaItemLista {
  listaId: string;
  productoId: string;
  unidadId: string;
  cantidad: number;
}

@Injectable()
export class FavoritosRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── favoritos ─────────────

  /** UUID de los productos favoritos, en el orden en que se marcaron. */
  async ids(usuarioId: string): Promise<string[]> {
    const filas = await this.db.filas<{ productoId: string }>(
      'SELECT producto_id FROM favoritos WHERE usuario_id = $1::uuid ORDER BY created_at, producto_id',
      [usuarioId],
    );
    return filas.map((f) => f.productoId);
  }

  async existeProducto(tx: Consulta, productoId: string): Promise<boolean> {
    return !!(await tx.fila('SELECT 1 FROM productos WHERE id = $1::uuid', [productoId]));
  }

  /** Quita el favorito si estaba y lo agrega si no. Devuelve si quedó como favorito. */
  async alternar(tx: Consulta, usuarioId: string, productoId: string): Promise<boolean> {
    const quitados = await tx.ejecutar('DELETE FROM favoritos WHERE usuario_id = $1::uuid AND producto_id = $2::uuid', [
      usuarioId,
      productoId,
    ]);
    if (quitados > 0) return false;
    await tx.ejecutar(
      'INSERT INTO favoritos (usuario_id, producto_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING',
      [usuarioId, productoId],
    );
    return true;
  }

  // ───────────── listas recurrentes ─────────────

  /** Las listas del usuario con sus renglones (dos consultas, no una por lista). */
  async listas(usuarioId: string, ejecutor: Consulta = this.db): Promise<ListaRecurrenteDto[]> {
    const listas = await ejecutor.filas<FilaLista>(
      'SELECT id, nombre FROM listas_recurrentes WHERE usuario_id = $1::uuid ORDER BY created_at, id',
      [usuarioId],
    );
    return this.conItems(listas, ejecutor);
  }

  async lista(usuarioId: string, id: string, ejecutor: Consulta = this.db): Promise<ListaRecurrenteDto | undefined> {
    const listas = await ejecutor.filas<FilaLista>(
      'SELECT id, nombre FROM listas_recurrentes WHERE id = $1::uuid AND usuario_id = $2::uuid',
      [id, usuarioId],
    );
    return (await this.conItems(listas, ejecutor))[0];
  }

  /** ¿Todos los pares (producto, unidad) existen y la unidad es de ese producto? */
  async existenUnidades(tx: Consulta, items: readonly ItemSolicitado[]): Promise<boolean> {
    if (!items.length) return true;
    const [{ n }] = await tx.filas<{ n: number }>(
      `SELECT count(*)::int AS n
         FROM unnest($1::uuid[], $2::uuid[]) AS t(producto_id, unidad_id)
         JOIN producto_unidades u ON u.id = t.unidad_id AND u.producto_id = t.producto_id`,
      [items.map((i) => i.productoId), items.map((i) => i.unidadId)],
    );
    return n === items.length;
  }

  async crearLista(tx: Consulta, usuarioId: string, nombre: string): Promise<string> {
    const fila = await tx.fila<{ id: string }>(
      'INSERT INTO listas_recurrentes (usuario_id, nombre) VALUES ($1::uuid, $2) RETURNING id',
      [usuarioId, nombre],
    );
    if (!fila) throw new Error('El INSERT de la lista no devolvió id.');
    return fila.id;
  }

  /** Bloquea la lista del usuario (dos PUT simultáneos no mezclan sus renglones). `false` si no es suya o no existe. */
  async bloquearLista(tx: Consulta, usuarioId: string, id: string): Promise<boolean> {
    return !!(await tx.fila(
      'SELECT id FROM listas_recurrentes WHERE id = $1::uuid AND usuario_id = $2::uuid FOR UPDATE',
      [id, usuarioId],
    ));
  }

  async renombrarLista(tx: Consulta, id: string, nombre: string): Promise<void> {
    await tx.ejecutar('UPDATE listas_recurrentes SET nombre = $2 WHERE id = $1::uuid', [id, nombre]);
  }

  /** Deja exactamente `items` como renglones de la lista (borra los anteriores). */
  async reemplazarItems(tx: Consulta, listaId: string, items: readonly ItemSolicitado[]): Promise<void> {
    await tx.ejecutar('DELETE FROM lista_recurrente_items WHERE lista_id = $1::uuid', [listaId]);
    if (!items.length) return;
    await tx.ejecutar(
      `INSERT INTO lista_recurrente_items (lista_id, posicion, producto_id, producto_unidad_id, cantidad)
       SELECT $1::uuid, t.posicion, t.producto_id, t.unidad_id, t.cantidad
         FROM unnest($2::int[], $3::uuid[], $4::uuid[], $5::int[]) AS t(posicion, producto_id, unidad_id, cantidad)`,
      [
        listaId,
        items.map((_, i) => i),
        items.map((i) => i.productoId),
        items.map((i) => i.unidadId),
        items.map((i) => i.cantidad),
      ],
    );
  }

  /** Idempotente: borrar una lista que no existe (o que es de otra persona) no es un error ni la toca. */
  async eliminarLista(usuarioId: string, id: string): Promise<void> {
    await this.db.ejecutar('DELETE FROM listas_recurrentes WHERE id = $1::uuid AND usuario_id = $2::uuid', [
      id,
      usuarioId,
    ]);
  }

  private async conItems(listas: FilaLista[], ejecutor: Consulta): Promise<ListaRecurrenteDto[]> {
    if (!listas.length) return [];
    const items = await ejecutor.filas<FilaItemLista>(
      `SELECT lista_id, producto_id, producto_unidad_id AS unidad_id, cantidad
         FROM lista_recurrente_items WHERE lista_id = ANY($1::uuid[]) ORDER BY lista_id, posicion`,
      [listas.map((l) => l.id)],
    );
    return listas.map((l): ListaRecurrenteDto => ({
      id: l.id,
      nombre: l.nombre,
      items: items
        .filter((i) => i.listaId === l.id)
        .map((i) => ({ productoId: i.productoId, unidadId: i.unidadId, cantidad: i.cantidad })),
    }));
  }
}
