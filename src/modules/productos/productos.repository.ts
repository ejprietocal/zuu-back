import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { condicionTerminos, contieneTodos, empiezaPor, terminosDeBusqueda } from '../../common/utils/busqueda.js';
import { esUuid } from '../../common/utils/texto.js';
import type { VentanaPagina } from '../../common/utils/paginacion.js';
import type {
  FacetaCategoriaDto,
  FacetaDepartamentoDto,
  FacetaMarcaDto,
  FacetaMunicipioDto,
  FacetasProductosDto,
  FacetaTiendaDto,
  InventarioDto,
  OrdenProducto,
  PrecioVolumenDto,
  ProductoConAliadoDto,
  ProductoUnidadDto,
  RangoPrecioDto,
} from './dto/producto.dto.js';

export interface FiltroListadoProductos {
  q?: string;
  categoria?: string;
  departamentoId?: string;
  /** Municipio donde está el proveedor. */
  municipioProveedorId?: string;
  aliadoId?: string;
  /** Productos de cualquiera de estos proveedores (filtro «Proveedor» del buscador). */
  aliadoIds?: string[];
  /** Marca exacta (sin distinguir mayúsculas ni tildes). */
  marca?: string;
  /** Rango del «precio desde» (la unidad más barata). */
  precioMin?: number;
  precioMax?: number;
  /** Solo estos productos (favoritos, listas). Una lista vacía no deja pasar ninguno. */
  ids?: string[];
  destacados?: boolean;
  soloDisponibles?: boolean;
  /** Municipio de entrega: habilita distancia, costo de envío y los filtros de cobertura/cercanía. */
  municipioId?: string;
  soloCobertura?: boolean;
  distanciaMaxKm?: number;
  orden?: OrdenProducto;
  /** Vitrina de una tienda: UUID de una de sus secciones u `otros` (productos sin sección). */
  seccion?: string;
  /** Búsqueda DENTRO de una tienda: nombre, marca, descripción, categoría y sección (no el nombre de la tienda). */
  qTienda?: string;
}

export interface OpcionesVisibilidad {
  /**
   * Público: solo productos de tiendas aprobadas y expuestas por su membresía (`membresia_expone`; las sin dueño y todo si
   * no se exige membresía). El detalle de la propia tienda (ya validado por quien llama) puede incluir las demás.
   */
  soloAprobados: boolean;
}

export interface ProductoConLogistica {
  producto: ProductoConAliadoDto;
  /** Días de entrega al municipio consultado (`null` si el proveedor no llega). */
  diasEntrega: number | null;
}

interface FilaProducto {
  id: string;
  slug: string;
  aliadoId: string;
  categoriaId: string;
  grupoComparacion: string;
  nombre: string;
  marca: string;
  descripcion: string;
  imagen: string | null;
  activo: boolean;
  destacado: boolean;
  calificacion: number;
  numCalificaciones: number;
  creadoEn: string;
  actualizadoEn: string;
  seccionId: string | null;
  categoriaSlug: string;
  categoriaNombre: string;
  aliadoSlug: string;
  aliadoNombre: string;
  aliadoLogo: string;
  aliadoVerificado: boolean;
  aliadoMunicipioId: string;
  aliadoMunicipioNombre: string;
  aliadoDepartamentoNombre: string;
  aliadoCalificacion: number;
  aliadoNumCalificaciones: number;
  aliadoDestacado: boolean;
  // Solo con municipio de entrega:
  distanciaKm?: number | null;
  cubreMunicipio?: boolean;
  costoEnvioEstimado?: number | null;
  diasEntrega?: number | null;
}

interface FilaUnidad {
  id: string;
  productoId: string;
  nombre: string;
  abreviatura: string;
  precio: number;
  esPrincipal: boolean;
  cantidad: number;
  umbralBajo: number;
  inventarioActualizadoEn: string;
}

interface FilaPrecioVolumen extends PrecioVolumenDto {
  productoUnidadId: string;
}

const COLUMNAS = `
  p.id, p.slug, p.aliado_id, p.categoria_id, p.grupo_comparacion, p.nombre, p.marca, p.descripcion, p.imagen,
  p.activo, p.destacado, p.calificacion, p.num_calificaciones, p.created_at AS creado_en, p.updated_at AS actualizado_en,
  p.seccion_id, c.slug AS categoria_slug, c.nombre AS categoria_nombre,
  a.slug AS aliado_slug, a.nombre AS aliado_nombre, a.logo AS aliado_logo, a.verificado AS aliado_verificado,
  a.municipio_id AS aliado_municipio_id, am.nombre AS aliado_municipio_nombre, ad.nombre AS aliado_departamento_nombre,
  a.calificacion AS aliado_calificacion, a.num_calificaciones AS aliado_num_calificaciones,
  membresia_destacada(a.usuario_id) AS aliado_destacado`;

const COLUMNAS_LOGISTICA = `,
  distancia_km(am.lat, am.lng, dest.lat, dest.lng) AS distancia_km,
  (cob.id IS NOT NULL) AS cubre_municipio,
  cob.costo_envio AS costo_envio_estimado,
  cob.dias_entrega AS dias_entrega`;

const DESDE = `
  FROM productos p
  JOIN categorias c ON c.id = p.categoria_id
  JOIN aliados a ON a.id = p.aliado_id
  JOIN municipios am ON am.id = a.municipio_id
  JOIN departamentos ad ON ad.id = am.departamento_id`;

/** Existencias totales del producto (suma de todas sus unidades). */
const STOCK_TOTAL = `COALESCE((SELECT sum(i.cantidad) FROM producto_unidades pu JOIN inventarios i ON i.producto_unidad_id = pu.id WHERE pu.producto_id = p.id), 0)`;
export const PRECIO_DESDE = `(SELECT min(pu.precio) FROM producto_unidades pu WHERE pu.producto_id = p.id)`;
/** Texto donde busca `qTienda` (vitrina de UNA tienda): como `TEXTO_PRODUCTO`, con la sección y sin el nombre de la tienda. */
const TEXTO_EN_TIENDA = `unaccent(lower(concat_ws(' ', p.nombre, p.marca, p.descripcion, c.nombre,
  (SELECT s.nombre FROM catalogo_secciones s WHERE s.id = p.seccion_id))))`;
/** Texto donde busca `q` (ya en minúsculas y sin tildes). */
export const TEXTO_PRODUCTO = `unaccent(lower(concat_ws(' ', p.nombre, p.marca, p.descripcion, c.nombre, a.nombre)))`;
export const NOMBRE_PRODUCTO = 'unaccent(lower(p.nombre))';
/** Máximo de marcas que devuelve su faceta. */
const MAX_FACETA = 50;
/** Máximo de tiendas de su faceta (el filtro de proveedores tiene buscador: conviene traer más). */
const MAX_TIENDAS = 100;

/** Consulta armada: parámetros, FROM, columnas, WHERE y, si hubo texto, el criterio de relevancia por nombre. */
interface ConsultaArmada {
  parametros: unknown[];
  desde: string;
  columnas: string;
  donde: string;
  /** Fragmento de `ORDER BY` que favorece los nombres que empiezan por / contienen lo buscado (reutiliza parámetros). */
  rangoTexto?: string;
}

@Injectable()
export class ProductosRepository {
  constructor(private readonly db: DatabaseService) {}

  /** Página del catálogo con sus unidades, precios por volumen e inventario. */
  async listar(
    filtro: FiltroListadoProductos,
    ventana: VentanaPagina,
    opciones: OpcionesVisibilidad,
  ): Promise<{ productos: ProductoConAliadoDto[]; total: number }> {
    const consulta = this.armar(filtro, opciones);
    const [{ total }] = await this.db.filas<{ total: number }>(
      `SELECT count(*) AS total ${consulta.desde} WHERE ${consulta.donde}`,
      consulta.parametros,
    );
    if (total === 0 || ventana.desplazamiento >= total) return { productos: [], total };

    const filas = await this.db.filas<FilaProducto>(
      `SELECT ${consulta.columnas} ${consulta.desde} WHERE ${consulta.donde}
        ORDER BY ${this.ordenSql(filtro, consulta)}
        LIMIT ${ventana.limite} OFFSET ${ventana.desplazamiento}`,
      consulta.parametros,
    );
    const productos = filas.map((f) => this.aProducto(f, !!filtro.municipioId));
    await this.hidratarUnidades(productos);
    return { productos, total };
  }

  /**
   * Opciones de cada filtro con su conteo. Cada faceta aplica todos los filtros menos el suyo, para que se vean las
   * alternativas (ver `FacetasProductosDto`).
   */
  async facetas(filtro: FiltroListadoProductos, opciones: OpcionesVisibilidad): Promise<FacetasProductosDto> {
    const sin = (...claves: (keyof FiltroListadoProductos)[]): FiltroListadoProductos => {
      const copia = { ...filtro };
      for (const clave of claves) delete copia[clave];
      return copia;
    };
    const agrupar = <T>(f: FiltroListadoProductos, columnas: string, grupo: string, orden: string, extra = '') => {
      const c = this.armar(f, opciones);
      return this.db.filas<T>(
        `SELECT ${columnas}, count(*) AS total ${c.desde} WHERE ${c.donde} ${extra} GROUP BY ${grupo} ORDER BY ${orden}`,
        c.parametros,
      );
    };
    const todos = this.armar(filtro, opciones);
    const rango = this.armar(sin('precioMin', 'precioMax'), opciones);

    const [[{ total }], categorias, departamentos, municipios, tiendas, marcas, [precio]] = await Promise.all([
      this.db.filas<{ total: number }>(`SELECT count(*) AS total ${todos.desde} WHERE ${todos.donde}`, todos.parametros),
      agrupar<FacetaCategoriaDto>(sin('categoria'), 'c.slug, c.nombre', 'c.id, c.slug, c.nombre, c.orden', 'c.orden, c.nombre'),
      agrupar<FacetaDepartamentoDto>(sin('departamentoId', 'municipioProveedorId'), 'ad.id, ad.nombre', 'ad.id, ad.nombre', 'ad.nombre'),
      agrupar<FacetaMunicipioDto>(
        sin('municipioProveedorId'),
        'am.id, am.nombre, am.departamento_id',
        'am.id, am.nombre, am.departamento_id, ad.nombre',
        'ad.nombre, am.nombre',
      ),
      agrupar<FacetaTiendaDto>(
        sin('aliadoId', 'aliadoIds'),
        'a.id, a.slug, a.nombre, am.nombre AS municipio_nombre, ad.nombre AS departamento_nombre',
        'a.id, a.slug, a.nombre, am.nombre, ad.nombre',
        `total DESC, a.nombre LIMIT ${MAX_TIENDAS}`,
      ),
      agrupar<FacetaMarcaDto>(sin('marca'), 'p.marca AS nombre', 'p.marca', `total DESC, p.marca LIMIT ${MAX_FACETA}`, `AND p.marca <> ''`),
      this.db.filas<RangoPrecioDto>(
        `SELECT min(s.precio) AS min, max(s.precio) AS max
           FROM (SELECT ${PRECIO_DESDE} AS precio ${rango.desde} WHERE ${rango.donde}) s`,
        rango.parametros,
      ),
    ]);
    await this.agregarTiendasElegidas(tiendas, [filtro.aliadoId, ...(filtro.aliadoIds ?? [])], opciones);
    return { total, categorias, departamentos, municipios, tiendas, marcas, precio: { min: precio?.min ?? null, max: precio?.max ?? null } };
  }

  /**
   * Las tiendas elegidas en el filtro que no salieron en la faceta (sin productos con los demás filtros, o fuera del
   * tope) se agregan al final con `total` 0: así el filtro puede nombrarlas y quitarlas. Solo las visibles al público.
   */
  private async agregarTiendasElegidas(
    tiendas: FacetaTiendaDto[],
    elegidas: (string | undefined)[],
    opciones: OpcionesVisibilidad,
  ): Promise<void> {
    const faltan = [...new Set(elegidas.filter((id): id is string => !!id))].filter((id) => !tiendas.some((t) => t.id === id));
    if (!faltan.length) return;
    const visibles = opciones.soloAprobados ? `AND a.estado = 'aprobado' AND membresia_expone(a.usuario_id)` : '';
    tiendas.push(
      ...(await this.db.filas<FacetaTiendaDto>(
        `SELECT a.id, a.slug, a.nombre, am.nombre AS municipio_nombre, ad.nombre AS departamento_nombre, 0 AS total
           FROM aliados a
           JOIN municipios am ON am.id = a.municipio_id
           JOIN departamentos ad ON ad.id = am.departamento_id
          WHERE a.id = ANY($1::uuid[]) ${visibles}
          ORDER BY a.nombre`,
        [faltan],
      )),
    );
  }

  /** Por UUID o slug. Solo productos activos. */
  async buscar(
    idOSlug: string,
    municipioId: string | undefined,
    opciones: OpcionesVisibilidad,
  ): Promise<ProductoConAliadoDto | undefined> {
    const consulta = this.armar({ municipioId }, opciones);
    const columna = esUuid(idOSlug) ? 'p.id' : 'p.slug';
    const filas = await this.db.filas<FilaProducto>(
      `SELECT ${consulta.columnas} ${consulta.desde} WHERE ${consulta.donde} AND ${columna} = $${consulta.parametros.length + 1} LIMIT 1`,
      [...consulta.parametros, idOSlug],
    );
    if (!filas.length) return undefined;
    const producto = this.aProducto(filas[0], !!municipioId);
    await this.hidratarUnidades([producto]);
    return producto;
  }

  /** Todos los productos visibles de un grupo de comparación, con la logística hacia `municipioId`. */
  async delGrupo(grupo: string, municipioId: string): Promise<ProductoConLogistica[]> {
    const consulta = this.armar({ municipioId }, { soloAprobados: true });
    const filas = await this.db.filas<FilaProducto>(
      `SELECT ${consulta.columnas} ${consulta.desde} WHERE ${consulta.donde} AND p.grupo_comparacion = $${consulta.parametros.length + 1}`,
      [...consulta.parametros, grupo],
    );
    const productos = filas.map((f) => this.aProducto(f, true));
    await this.hidratarUnidades(productos);
    return productos.map((producto, i) => ({ producto, diasEntrega: filas[i].diasEntrega ?? null }));
  }

  /**
   * Hasta `limite` productos visibles de la misma categoría que `base` y de OTRO grupo de comparación (no son el mismo
   * producto de otro proveedor), los destacados primero y luego los mejor calificados.
   */
  async relacionados(
    base: Pick<ProductoConAliadoDto, 'id' | 'categoriaId' | 'grupoComparacion'>,
    limite: number,
  ): Promise<ProductoConAliadoDto[]> {
    const consulta = this.armar({}, { soloAprobados: true });
    const n = consulta.parametros.length;
    const filas = await this.db.filas<FilaProducto>(
      `SELECT ${consulta.columnas} ${consulta.desde}
        WHERE ${consulta.donde} AND p.categoria_id = $${n + 1}::uuid AND p.grupo_comparacion <> $${n + 2} AND p.id <> $${n + 3}::uuid
        ORDER BY p.destacado DESC, p.calificacion DESC, p.num_calificaciones DESC, p.nombre, p.id
        LIMIT $${n + 4}::int`,
      [...consulta.parametros, base.categoriaId, base.grupoComparacion, base.id, limite],
    );
    const productos = filas.map((f) => this.aProducto(f, false));
    await this.hidratarUnidades(productos);
    return productos;
  }

  /**
   * Vitrina de una tienda: hasta `porSeccion` productos visibles de CADA sección (y de los que no tienen sección), en el
   * mismo orden de relevancia del catálogo. Una sola consulta (ventana por sección) y una hidratación.
   */
  async muestraPorSeccion(aliadoId: string, porSeccion: number): Promise<ProductoConAliadoDto[]> {
    if (porSeccion <= 0) return [];
    const consulta = this.armar({ aliadoId }, { soloAprobados: false });
    const n = consulta.parametros.length;
    const filas = await this.db.filas<FilaProducto & { puesto: number }>(
      `SELECT x.* FROM (
         SELECT ${consulta.columnas},
                row_number() OVER (PARTITION BY p.seccion_id ORDER BY ${this.ordenSql({}, consulta)}) AS puesto
         ${consulta.desde} WHERE ${consulta.donde}
       ) x
       WHERE x.puesto <= $${n + 1}::int
       ORDER BY x.seccion_id NULLS LAST, x.puesto`,
      [...consulta.parametros, porSeccion],
    );
    const productos = filas.map((f) => this.aProducto(f, false));
    await this.hidratarUnidades(productos);
    return productos;
  }

  // ───────────── construcción de la consulta ─────────────

  private armar(filtro: FiltroListadoProductos, opciones: OpcionesVisibilidad): ConsultaArmada {
    const parametros: unknown[] = [];
    const p = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const conMunicipio = !!filtro.municipioId;
    let desde = DESDE;
    let columnas = COLUMNAS;
    let distancia = 'NULL';

    if (conMunicipio) {
      const m = p(filtro.municipioId);
      desde += `
        LEFT JOIN municipios dest ON dest.id = ${m}::uuid
        LEFT JOIN aliado_cobertura cob ON cob.aliado_id = a.id AND cob.municipio_id = ${m}::uuid`;
      columnas += COLUMNAS_LOGISTICA;
      distancia = 'distancia_km(am.lat, am.lng, dest.lat, dest.lng)';
    }

    const donde: string[] = ['p.activo'];
    let rangoTexto: string | undefined;
    if (opciones.soloAprobados) donde.push(`a.estado = 'aprobado'`, 'membresia_expone(a.usuario_id)');
    const terminos = terminosDeBusqueda(filtro.q);
    if (terminos.length) {
      const texto = condicionTerminos(TEXTO_PRODUCTO, terminos, p);
      donde.push(texto.sql);
      rangoTexto = `(${empiezaPor(NOMBRE_PRODUCTO, texto.marcadores[0])}) DESC, (${contieneTodos(NOMBRE_PRODUCTO, texto.marcadores)}) DESC`;
    }
    if (filtro.categoria) donde.push(`c.slug = ${p(filtro.categoria)}`);
    if (filtro.departamentoId) donde.push(`am.departamento_id = ${p(filtro.departamentoId)}::uuid`);
    if (filtro.municipioProveedorId) donde.push(`a.municipio_id = ${p(filtro.municipioProveedorId)}::uuid`);
    if (filtro.aliadoId) donde.push(`p.aliado_id = ${p(filtro.aliadoId)}::uuid`);
    if (filtro.aliadoIds?.length) donde.push(`p.aliado_id = ANY(${p(filtro.aliadoIds)}::uuid[])`);
    if (filtro.marca?.trim()) donde.push(`unaccent(lower(p.marca)) = unaccent(lower(${p(filtro.marca.trim())}))`);
    if (filtro.precioMin !== undefined) donde.push(`${PRECIO_DESDE} >= ${p(filtro.precioMin)}`);
    if (filtro.precioMax !== undefined) donde.push(`${PRECIO_DESDE} <= ${p(filtro.precioMax)}`);
    if (filtro.ids) donde.push(`p.id = ANY(${p(filtro.ids)}::uuid[])`);
    if (filtro.destacados) donde.push('(p.destacado OR membresia_destacada(a.usuario_id))');
    if (filtro.soloDisponibles) donde.push(`${STOCK_TOTAL} > 0`);
    if (conMunicipio && filtro.soloCobertura) donde.push('cob.id IS NOT NULL');
    if (conMunicipio && filtro.distanciaMaxKm) donde.push(`${distancia} <= ${p(filtro.distanciaMaxKm)}`);
    if (filtro.seccion === 'otros') donde.push('p.seccion_id IS NULL');
    else if (filtro.seccion) donde.push(`p.seccion_id = ${p(filtro.seccion)}::uuid`);
    const terminosTienda = terminosDeBusqueda(filtro.qTienda);
    if (terminosTienda.length) donde.push(condicionTerminos(TEXTO_EN_TIENDA, terminosTienda, p).sql);

    return { parametros, desde, columnas, donde: donde.join(' AND '), rangoTexto };
  }

  /** Criterio de orden (siempre con desempate por id para que la paginación sea estable). */
  private ordenSql(filtro: FiltroListadoProductos, consulta?: Pick<ConsultaArmada, 'rangoTexto'>): string {
    // La prioridad del plan del proveedor manda; con texto, después van los nombres que empiezan por / contienen lo
    // buscado; luego lo que ya había (destacado, con existencias, calificación).
    const texto = consulta?.rangoTexto ? `${consulta.rangoTexto}, ` : '';
    const relevancia = `membresia_prioridad(a.usuario_id) DESC, ${texto}p.destacado DESC, (${STOCK_TOTAL} > 0) DESC, p.calificacion DESC, p.nombre ASC`;
    switch (filtro.orden ?? 'relevancia') {
      case 'costo_total':
        // Precio desde + envío hasta el municipio de entrega; los que no llegan, al final (sin municipio: por precio).
        return filtro.municipioId
          ? `(cob.id IS NULL) ASC, (${PRECIO_DESDE} + COALESCE(cob.costo_envio, 0)) ASC, p.nombre ASC, p.id`
          : `${PRECIO_DESDE} ASC, p.nombre ASC, p.id`;
      case 'precio_asc':
        return `${PRECIO_DESDE} ASC, p.nombre ASC, p.id`;
      case 'precio_desc':
        return `${PRECIO_DESDE} DESC, p.nombre ASC, p.id`;
      case 'calificacion':
        return 'p.calificacion DESC, p.num_calificaciones DESC, p.nombre ASC, p.id';
      case 'cercania':
        return filtro.municipioId
          ? `distancia_km(am.lat, am.lng, dest.lat, dest.lng) ASC NULLS LAST, p.nombre ASC, p.id`
          : `${relevancia}, p.id`;
      default:
        return `${relevancia}, p.id`;
    }
  }

  // ───────────── mapeo ─────────────

  private aProducto(f: FilaProducto, conMunicipio: boolean): ProductoConAliadoDto {
    const producto: ProductoConAliadoDto = {
      id: f.id,
      slug: f.slug,
      aliadoId: f.aliadoId,
      categoriaId: f.categoriaId,
      grupoComparacion: f.grupoComparacion,
      nombre: f.nombre,
      marca: f.marca,
      descripcion: f.descripcion,
      imagen: f.imagen,
      unidades: [],
      activo: f.activo,
      destacado: f.destacado,
      calificacion: f.calificacion,
      numCalificaciones: f.numCalificaciones,
      creadoEn: f.creadoEn,
      actualizadoEn: f.actualizadoEn,
      seccionId: f.seccionId,
      aliado: {
        id: f.aliadoId,
        slug: f.aliadoSlug,
        nombre: f.aliadoNombre,
        logo: f.aliadoLogo,
        verificado: f.aliadoVerificado,
        municipioId: f.aliadoMunicipioId,
        municipioNombre: f.aliadoMunicipioNombre,
        departamentoNombre: f.aliadoDepartamentoNombre,
        calificacion: f.aliadoCalificacion,
        numCalificaciones: f.aliadoNumCalificaciones,
        destacado: f.aliadoDestacado,
      },
      categoriaSlug: f.categoriaSlug,
      categoriaNombre: f.categoriaNombre,
    };
    if (conMunicipio) {
      if (f.distanciaKm != null) producto.distanciaKm = f.distanciaKm;
      producto.cubreMunicipio = !!f.cubreMunicipio;
      if (f.costoEnvioEstimado != null) producto.costoEnvioEstimado = f.costoEnvioEstimado;
    }
    return producto;
  }

  /** Carga en dos consultas (no una por producto) las unidades, sus precios por volumen y su inventario. */
  private async hidratarUnidades(productos: ProductoConAliadoDto[]): Promise<void> {
    if (!productos.length) return;
    const ids = productos.map((p) => p.id);
    const [unidades, precios] = await Promise.all([
      this.db.filas<FilaUnidad>(
        `SELECT u.id, u.producto_id, u.nombre, u.abreviatura, u.precio, u.es_principal,
                COALESCE(i.cantidad, 0) AS cantidad, COALESCE(i.umbral_bajo, 0) AS umbral_bajo,
                COALESCE(i.actualizado_en, u.updated_at) AS inventario_actualizado_en
           FROM producto_unidades u
           LEFT JOIN inventarios i ON i.producto_unidad_id = u.id
          WHERE u.producto_id = ANY($1::uuid[])
          ORDER BY u.es_principal DESC, u.precio, u.nombre`,
        [ids],
      ),
      this.db.filas<FilaPrecioVolumen>(
        `SELECT pv.id, pv.producto_unidad_id, pv.cantidad_minima, pv.precio
           FROM producto_precios_volumen pv
           JOIN producto_unidades u ON u.id = pv.producto_unidad_id
          WHERE u.producto_id = ANY($1::uuid[])
          ORDER BY pv.cantidad_minima`,
        [ids],
      ),
    ]);

    for (const producto of productos) {
      producto.unidades = unidades
        .filter((u) => u.productoId === producto.id)
        .map((u): ProductoUnidadDto => {
          const inventario: InventarioDto = {
            cantidad: u.cantidad,
            umbralBajo: u.umbralBajo,
            actualizadoEn: u.inventarioActualizadoEn,
          };
          return {
            id: u.id,
            nombre: u.nombre,
            abreviatura: u.abreviatura,
            precio: u.precio,
            esPrincipal: u.esPrincipal,
            preciosVolumen: precios
              .filter((v) => v.productoUnidadId === u.id)
              .map((v): PrecioVolumenDto => ({ id: v.id, cantidadMinima: v.cantidadMinima, precio: v.precio })),
            inventario,
          };
        });
    }
  }
}
