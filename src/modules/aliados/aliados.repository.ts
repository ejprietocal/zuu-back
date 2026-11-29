import { Injectable } from '@nestjs/common';
import { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { MetodoPago } from '../../common/types/dominio.js';
import { escaparLike, esUuid, slugificar, sinNulos } from '../../common/utils/texto.js';
import { randomBytes } from 'node:crypto';
import type { AliadoCoberturaDto, AliadoDto, CalificacionDto } from './dto/aliado.dto.js';

export interface FiltroListadoAliados {
  q?: string;
  categoria?: string;
  departamentoId?: string;
  municipioId?: string;
  destacados?: boolean;
}

type FilaAliado = Omit<AliadoDto, 'cobertura' | 'categoriaIds'>;

const COLUMNAS = `
  a.id, a.slug, a.nombre, a.logo, a.verificado, a.municipio_id, m.nombre AS municipio_nombre, d.nombre AS departamento_nombre,
  a.calificacion, a.num_calificaciones, a.usuario_id, a.descripcion, a.direccion, a.telefono, a.email, a.horario, a.metodos_pago,
  a.estado, a.visitas, a.lat, a.lng, a.created_at AS creado_en,
  membresia_destacada(a.usuario_id) AS destacado`;

const DESDE = `
  FROM aliados a
  JOIN municipios m ON m.id = a.municipio_id
  JOIN departamentos d ON d.id = m.departamento_id`;

@Injectable()
export class AliadosRepository {
  constructor(private readonly db: DatabaseService) {}

  /**
   * Tiendas aprobadas que hoy se exponen (membresía vigente; las sin dueño y todo si no se exige membresía), con la
   * prioridad de su plan primero y luego las mejor calificadas.
   */
  async listar(filtro: FiltroListadoAliados): Promise<AliadoDto[]> {
    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const donde = [`a.estado = 'aprobado'`, 'membresia_expone(a.usuario_id)'];

    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', a.nombre, a.descripcion, m.nombre))) LIKE '%' || unaccent(lower(${p(escaparLike(filtro.q.trim()))})) || '%' ESCAPE '\\'`,
      );
    }
    if (filtro.categoria) {
      donde.push(
        `EXISTS (SELECT 1 FROM aliado_categorias ac JOIN categorias c ON c.id = ac.categoria_id WHERE ac.aliado_id = a.id AND c.slug = ${p(filtro.categoria)})`,
      );
    }
    if (filtro.departamentoId) donde.push(`m.departamento_id = ${p(filtro.departamentoId)}`);
    if (filtro.municipioId) {
      donde.push(
        `EXISTS (SELECT 1 FROM aliado_cobertura ac WHERE ac.aliado_id = a.id AND ac.municipio_id = ${p(filtro.municipioId)})`,
      );
    }
    if (filtro.destacados) donde.push('((a.verificado AND a.calificacion >= 4) OR membresia_destacada(a.usuario_id))');

    const filas = await this.db.filas<FilaAliado>(
      `SELECT ${COLUMNAS} ${DESDE} WHERE ${donde.join(' AND ')} ORDER BY membresia_prioridad(a.usuario_id) DESC, a.calificacion DESC, a.visitas DESC, a.nombre, a.id`,
      parametros,
    );
    return this.hidratar(filas);
  }

  /** Por UUID o slug, en cualquier estado (la visibilidad la decide el servicio). */
  async buscar(idOSlug: string): Promise<AliadoDto | undefined> {
    const columna = esUuid(idOSlug) ? 'a.id' : 'a.slug';
    const filas = await this.db.filas<FilaAliado>(`SELECT ${COLUMNAS} ${DESDE} WHERE ${columna} = $1`, [idOSlug]);
    return (await this.hidratar(filas))[0];
  }

  /** ¿La tienda puede salir hoy al público por su membresía? (Sin dueño o sin exigir membresía: sí.) */
  async estaExpuesta(aliadoId: string): Promise<boolean> {
    const fila = await this.db.fila<{ ok: boolean }>(
      'SELECT membresia_expone(usuario_id) AS ok FROM aliados WHERE id = $1::uuid',
      [aliadoId],
    );
    return fila?.ok ?? false;
  }

  /**
   * Conteos de la vitrina por sección del catálogo propio: las secciones con productos visibles (en el orden de la tienda)
   * y cuántos productos visibles no tienen sección.
   */
  async conteosVitrina(
    aliadoId: string,
  ): Promise<{ secciones: { id: string; nombre: string; orden: number; total: number }[]; otros: number }> {
    const [secciones, otros] = await Promise.all([
      this.db.filas<{ id: string; nombre: string; orden: number; total: number }>(
        `SELECT s.id, s.nombre, s.orden, count(p.id)::int AS total
           FROM catalogo_secciones s
           JOIN productos p ON p.seccion_id = s.id AND p.activo
          WHERE s.aliado_id = $1::uuid
          GROUP BY s.id
          ORDER BY s.orden, lower(s.nombre), s.id`,
        [aliadoId],
      ),
      this.db.fila<{ n: number }>(
        'SELECT count(*)::int AS n FROM productos WHERE aliado_id = $1::uuid AND activo AND seccion_id IS NULL',
        [aliadoId],
      ),
    ]);
    return { secciones, otros: otros?.n ?? 0 };
  }

  calificaciones(aliadoId: string): Promise<CalificacionDto[]> {
    return this.db
      .filas<CalificacionDto & { productoId: string | null }>(
        `SELECT c.id, c.aliado_id, c.producto_id, c.comprador_id, u.nombre AS comprador_nombre, c.puntaje, c.comentario, c.created_at AS creado_en
           FROM calificaciones c
           JOIN usuarios u ON u.id = c.comprador_id
          WHERE c.aliado_id = $1
          ORDER BY c.created_at DESC`,
        [aliadoId],
      )
      .then((filas) => filas.map((f) => sinNulos(f) as CalificacionDto));
  }

  /**
   * Crea la tienda en estado «pendiente» de un vendedor recién registrado, con cobertura en su propio municipio.
   * Recibe el ejecutor de la transacción de registro.
   */
  async crearPendiente(
    tx: Consulta,
    datos: { usuarioId: string; nombre: string; email: string; telefono: string; municipioId: string },
  ): Promise<string> {
    const slug = `${slugificar(datos.nombre) || 'tienda'}-${randomBytes(2).toString('hex')}`;
    const metodos: MetodoPago[] = ['transferencia'];
    const fila = await tx.fila<{ id: string }>(
      `INSERT INTO aliados (usuario_id, slug, nombre, municipio_id, telefono, email, metodos_pago, lat, lng)
       SELECT $1::uuid, $2::text, $3::text, m.id, $4::text, $5::text, $6::text[], m.lat, m.lng FROM municipios m WHERE m.id = $7::uuid
       RETURNING id`,
      [datos.usuarioId, slug, datos.nombre, datos.telefono, datos.email, metodos, datos.municipioId],
    );
    if (!fila) throw new Error('No se pudo crear la tienda: el municipio no existe.');
    await tx.ejecutar(
      'INSERT INTO aliado_cobertura (aliado_id, municipio_id, costo_envio, dias_entrega) VALUES ($1, $2, 0, 1)',
      [fila.id, datos.municipioId],
    );
    return fila.id;
  }

  private async hidratar(filas: FilaAliado[]): Promise<AliadoDto[]> {
    if (!filas.length) return [];
    const ids = filas.map((f) => f.id);
    const [cobertura, categorias] = await Promise.all([
      this.db.filas<AliadoCoberturaDto & { aliadoId: string }>(
        `SELECT ac.aliado_id, ac.municipio_id, ac.costo_envio, ac.dias_entrega
           FROM aliado_cobertura ac JOIN municipios m ON m.id = ac.municipio_id
          WHERE ac.aliado_id = ANY($1::uuid[])
          ORDER BY ac.dias_entrega, ac.costo_envio, m.nombre`,
        [ids],
      ),
      this.db.filas<{ aliadoId: string; categoriaId: string }>(
        `SELECT ac.aliado_id, ac.categoria_id
           FROM aliado_categorias ac JOIN categorias c ON c.id = ac.categoria_id
          WHERE ac.aliado_id = ANY($1::uuid[])
          ORDER BY c.orden`,
        [ids],
      ),
    ]);
    return filas.map((f) => ({
      ...f,
      cobertura: cobertura
        .filter((c) => c.aliadoId === f.id)
        .map(({ municipioId, costoEnvio, diasEntrega }) => ({ municipioId, costoEnvio, diasEntrega })),
      categoriaIds: categorias.filter((c) => c.aliadoId === f.id).map((c) => c.categoriaId),
    }));
  }
}
