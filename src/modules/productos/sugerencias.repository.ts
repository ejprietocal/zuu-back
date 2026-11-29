import { Injectable } from '@nestjs/common';
import { condicionTerminos, contieneTodos, empiezaPor, terminosDeBusqueda } from '../../common/utils/busqueda.js';
import { DatabaseService } from '../../database/database.service.js';
import type {
  SugerenciaCategoriaDto,
  SugerenciaProductoDto,
  SugerenciasDto,
  SugerenciaTiendaDto,
} from './dto/sugerencias.dto.js';
import { NOMBRE_PRODUCTO, PRECIO_DESDE, TEXTO_PRODUCTO } from './productos.repository.js';

/** Lo que ve el público: producto activo de una tienda aprobada y expuesta por su membresía. */
const VISIBLE = `p.activo AND a.estado = 'aprobado' AND membresia_expone(a.usuario_id)`;
const DESDE = `
  FROM productos p
  JOIN categorias c ON c.id = p.categoria_id
  JOIN aliados a ON a.id = p.aliado_id`;
const MAX_CATEGORIAS = 3;
const MAX_TIENDAS = 3;
/** Por debajo de este largo (sin espacios) no se sugiere nada: con una letra casi todo coincide. */
const LARGO_MINIMO = 2;

/** Arma los parámetros posicionales de una consulta. */
function parametrizar() {
  const parametros: unknown[] = [];
  const p = (valor: unknown): string => {
    parametros.push(valor);
    return `$${parametros.length}`;
  };
  return { parametros, p };
}

@Injectable()
export class SugerenciasRepository {
  constructor(private readonly db: DatabaseService) {}

  async sugerir(q: string | undefined, limite: number): Promise<SugerenciasDto> {
    const texto = (q ?? '').trim();
    const terminos = terminosDeBusqueda(texto);
    const vacio: SugerenciasDto = { q: texto, totalProductos: 0, productos: [], categorias: [], tiendas: [] };
    if (!terminos.length || terminos.join('').length < LARGO_MINIMO) return vacio;

    const [productos, porCategoria, tiendas] = await Promise.all([
      this.productos(terminos, limite),
      this.categorias(terminos),
      this.tiendas(terminos),
    ]);
    return {
      q: texto,
      totalProductos: porCategoria.reduce((suma, c) => suma + c.total, 0),
      productos,
      categorias: porCategoria
        .filter((c) => c.total > 0 || c.coincideNombre)
        .sort((x, y) => Number(y.coincideNombre) - Number(x.coincideNombre) || y.total - x.total)
        .slice(0, MAX_CATEGORIAS),
      tiendas,
    };
  }

  /**
   * Productos que coinciden, uno por grupo de comparación (el mejor ubicado), con cuántos proveedores lo venden y el
   * menor precio del grupo. Primero los que empiezan por lo buscado, luego los que lo tienen en el nombre; después la
   * prioridad del plan del proveedor, destacados y calificación.
   */
  private async productos(terminos: string[], limite: number): Promise<SugerenciaProductoDto[]> {
    const { parametros, p } = parametrizar();
    const texto = condicionTerminos(TEXTO_PRODUCTO, terminos, p);
    const orden = 'empieza DESC, en_nombre DESC, prioridad DESC, destacado DESC, calificacion DESC';
    return this.db.filas<SugerenciaProductoDto>(
      `WITH coincidencias AS (
         SELECT p.id, p.slug, p.nombre, p.marca, p.imagen, p.grupo_comparacion, p.destacado, p.calificacion,
                c.slug AS categoria_slug, c.nombre AS categoria_nombre, a.nombre AS aliado_nombre,
                ${PRECIO_DESDE} AS precio,
                (${empiezaPor(NOMBRE_PRODUCTO, texto.marcadores[0])}) AS empieza,
                (${contieneTodos(NOMBRE_PRODUCTO, texto.marcadores)}) AS en_nombre,
                membresia_prioridad(a.usuario_id) AS prioridad
           ${DESDE}
          WHERE ${VISIBLE} AND ${texto.sql}
       ), ordenadas AS (
         SELECT *,
                row_number() OVER (PARTITION BY grupo_comparacion ORDER BY ${orden}, precio ASC, id) AS puesto,
                count(*) OVER (PARTITION BY grupo_comparacion) AS proveedores,
                min(precio) OVER (PARTITION BY grupo_comparacion) AS precio_desde
           FROM coincidencias
       )
       SELECT id, slug, nombre, marca, imagen, categoria_slug, categoria_nombre, aliado_nombre, proveedores, precio_desde
         FROM ordenadas
        WHERE puesto = 1
        ORDER BY ${orden}, nombre, id
        LIMIT ${p(limite)}::int`,
      parametros,
    );
  }

  /** Todas las categorías, con cuántos productos visibles coinciden y si lo buscado está en su nombre. */
  private async categorias(terminos: string[]): Promise<SugerenciaCategoriaDto[]> {
    const { parametros, p } = parametrizar();
    const texto = condicionTerminos(TEXTO_PRODUCTO, terminos, p);
    return this.db.filas<SugerenciaCategoriaDto>(
      `SELECT cat.slug, cat.nombre, cat.icono,
              (SELECT count(*) ${DESDE} WHERE p.categoria_id = cat.id AND ${VISIBLE} AND ${texto.sql}) AS total,
              (${contieneTodos('unaccent(lower(cat.nombre))', texto.marcadores)}) AS coincide_nombre
         FROM categorias cat
        ORDER BY cat.orden, cat.nombre`,
      parametros,
    );
  }

  /** Tiendas visibles cuyo nombre contiene lo buscado: primero las que empiezan por ello, luego las mejor calificadas. */
  private async tiendas(terminos: string[]): Promise<SugerenciaTiendaDto[]> {
    const { parametros, p } = parametrizar();
    const nombre = 'unaccent(lower(a.nombre))';
    const texto = condicionTerminos(nombre, terminos, p);
    return this.db.filas<SugerenciaTiendaDto>(
      `SELECT a.id, a.slug, a.nombre, a.logo, a.verificado, am.nombre AS municipio_nombre, ad.nombre AS departamento_nombre
         FROM aliados a
         JOIN municipios am ON am.id = a.municipio_id
         JOIN departamentos ad ON ad.id = am.departamento_id
        WHERE a.estado = 'aprobado' AND membresia_expone(a.usuario_id) AND ${texto.sql}
        ORDER BY (${empiezaPor(nombre, texto.marcadores[0])}) DESC, membresia_prioridad(a.usuario_id) DESC,
                 a.calificacion DESC, a.nombre, a.id
        LIMIT ${MAX_TIENDAS}`,
      parametros,
    );
  }
}
