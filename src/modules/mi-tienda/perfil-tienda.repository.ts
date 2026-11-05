import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { AliadoCoberturaDto } from '../aliados/dto/aliado.dto.js';
import type { PerfilEntrada } from './domain/perfil.js';
import type { PerfilTiendaDto } from './dto/mi-tienda-respuestas.dto.js';

type FilaPerfil = Omit<PerfilTiendaDto, 'categoriaIds' | 'cobertura'>;

/** Perfil de la tienda del vendedor: datos comerciales, categorías en las que vende y cobertura. */
@Injectable()
export class PerfilTiendaRepository {
  constructor(private readonly db: DatabaseService) {}

  async perfil(aliadoId: string, ejecutor: Consulta = this.db): Promise<PerfilTiendaDto | undefined> {
    const fila = await ejecutor.fila<FilaPerfil>(
      `SELECT a.id, a.slug, a.nombre, a.logo, a.verificado, a.estado, m.nombre AS municipio_nombre,
              d.nombre AS departamento_nombre, a.descripcion, a.direccion, a.telefono, a.horario, a.metodos_pago,
              a.calificacion, a.num_calificaciones
         FROM aliados a
         JOIN municipios m ON m.id = a.municipio_id
         JOIN departamentos d ON d.id = m.departamento_id
        WHERE a.id = $1::uuid`,
      [aliadoId],
    );
    if (!fila) return undefined;

    const [categorias, cobertura] = await Promise.all([
      ejecutor.filas<{ categoriaId: string }>(
        `SELECT ac.categoria_id FROM aliado_categorias ac JOIN categorias c ON c.id = ac.categoria_id
          WHERE ac.aliado_id = $1::uuid ORDER BY c.orden`,
        [aliadoId],
      ),
      ejecutor.filas<AliadoCoberturaDto>(
        `SELECT ac.municipio_id, ac.costo_envio, ac.dias_entrega
           FROM aliado_cobertura ac JOIN municipios m ON m.id = ac.municipio_id
          WHERE ac.aliado_id = $1::uuid ORDER BY ac.dias_entrega, ac.costo_envio, m.nombre`,
        [aliadoId],
      ),
    ]);
    return {
      ...fila,
      metodosPago: fila.metodosPago,
      categoriaIds: categorias.map((c) => c.categoriaId),
      cobertura,
    };
  }

  /** De los ids dados, cuáles existen en `tabla` (solo `categorias` o `municipios`). */
  async existentes(
    tabla: 'categorias' | 'municipios',
    ids: string[],
    ejecutor: Consulta = this.db,
  ): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const filas = await ejecutor.filas<{ id: string }>(`SELECT id FROM ${tabla} WHERE id = ANY($1::uuid[])`, [ids]);
    return new Set(filas.map((f) => f.id));
  }

  /** Reemplaza los datos comerciales, las categorías y la cobertura de la tienda (dentro de una transacción). */
  async guardar(tx: Consulta, aliadoId: string, p: PerfilEntrada): Promise<void> {
    await tx.ejecutar(
      `UPDATE aliados
          SET nombre = $2, logo = $3, descripcion = $4, direccion = $5, telefono = $6, horario = $7, metodos_pago = $8::text[]
        WHERE id = $1::uuid`,
      [aliadoId, p.nombre, p.logo, p.descripcion, p.direccion, p.telefono, p.horario, p.metodosPago],
    );

    await tx.ejecutar(
      'DELETE FROM aliado_categorias WHERE aliado_id = $1::uuid AND NOT (categoria_id = ANY($2::uuid[]))',
      [aliadoId, p.categoriaIds],
    );
    await tx.ejecutar(
      `INSERT INTO aliado_categorias (aliado_id, categoria_id) SELECT $1::uuid, unnest($2::uuid[])
       ON CONFLICT (aliado_id, categoria_id) DO NOTHING`,
      [aliadoId, p.categoriaIds],
    );

    const municipios = p.cobertura.map((c) => c.municipioId);
    await tx.ejecutar(
      'DELETE FROM aliado_cobertura WHERE aliado_id = $1::uuid AND NOT (municipio_id = ANY($2::uuid[]))',
      [aliadoId, municipios],
    );
    await tx.ejecutar(
      `INSERT INTO aliado_cobertura (aliado_id, municipio_id, costo_envio, dias_entrega)
       SELECT $1::uuid, t.municipio_id, t.costo_envio, t.dias_entrega
         FROM unnest($2::uuid[], $3::numeric[], $4::int[]) AS t(municipio_id, costo_envio, dias_entrega)
       ON CONFLICT (aliado_id, municipio_id) DO UPDATE
         SET costo_envio = EXCLUDED.costo_envio, dias_entrega = EXCLUDED.dias_entrega`,
      [aliadoId, municipios, p.cobertura.map((c) => c.costoEnvio), p.cobertura.map((c) => c.diasEntrega)],
    );
  }
}
