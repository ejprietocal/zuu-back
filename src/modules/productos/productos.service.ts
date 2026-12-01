import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import { armarPagina, resolverPagina, type Pagina, type VentanaPagina } from '../../common/utils/paginacion.js';
import { CatalogoRepository } from '../catalogo/catalogo.repository.js';
import { armarComparacion, type CandidatoOferta } from './domain/comparador.js';
import type {
  CompararProductoDto,
  ComparacionDto,
  FacetasProductosDto,
  FiltroFacetasDto,
  FiltroProductosDto,
  ProductoConAliadoDto,
} from './dto/producto.dto.js';
import { ProductosRepository, type FiltroListadoProductos } from './productos.repository.js';

const PUBLICO = { soloAprobados: true } as const;

/** `aliado` y `aliados` juntos, sin repetir; `undefined` si no hay ninguno (no filtra). */
function proveedores(uno: string | undefined, varios: string[] | undefined): string[] | undefined {
  const lista = [...new Set([uno, ...(varios ?? [])].filter((id): id is string => !!id).map((id) => id.toLowerCase()))];
  return lista.length ? lista : undefined;
}

/** Traduce los query params públicos al filtro del repositorio. Un rango de precio invertido se corrige solo. */
export function aFiltroListado(filtro: FiltroFacetasDto): FiltroListadoProductos {
  let { precioMin, precioMax } = filtro;
  if (precioMin !== undefined && precioMax !== undefined && precioMin > precioMax) [precioMin, precioMax] = [precioMax, precioMin];
  return {
    q: filtro.q,
    categoria: filtro.categoria,
    departamentoId: filtro.departamento,
    municipioProveedorId: filtro.municipioProveedor,
    aliadoIds: proveedores(filtro.aliado, filtro.aliados),
    marca: filtro.marca,
    precioMin,
    precioMax,
    ids: filtro.ids,
    destacados: filtro.destacados,
    soloDisponibles: filtro.soloDisponibles,
    municipioId: filtro.municipio,
    soloCobertura: filtro.soloCobertura,
    distanciaMaxKm: filtro.distanciaMaxKm,
  };
}

@Injectable()
export class ProductosService {
  constructor(
    private readonly repo: ProductosRepository,
    private readonly catalogo: CatalogoRepository,
  ) {}

  async listar(filtro: FiltroProductosDto): Promise<Pagina<ProductoConAliadoDto>> {
    const ventana = resolverPagina(filtro, 12);
    const { productos, total } = await this.repo.listar({ ...aFiltroListado(filtro), orden: filtro.orden }, ventana, PUBLICO);
    return armarPagina(productos, total, ventana);
  }

  /** Opciones de cada filtro (categorías, ubicación del proveedor, tiendas, marcas, rango de precio) con su conteo. */
  facetas(filtro: FiltroFacetasDto): Promise<FacetasProductosDto> {
    return this.repo.facetas(aFiltroListado(filtro), PUBLICO);
  }

  /**
   * Catálogo de una tienda ya validada por quien llama (incluye tiendas pendientes si el dueño las consulta). `seccion`
   * (UUID u `otros`) y `q` filtran la vitrina por sección y buscan dentro de la tienda.
   */
  listarDeAliado(aliadoId: string, ventana: VentanaPagina, filtro: { seccion?: string; q?: string } = {}) {
    return this.repo.listar({ aliadoId, seccion: filtro.seccion, qTienda: filtro.q }, ventana, { soloAprobados: false });
  }

  /** Hasta `porSeccion` productos de cada sección de la tienda (vitrina), en orden de relevancia. */
  muestraDeAliado(aliadoId: string, porSeccion: number): Promise<ProductoConAliadoDto[]> {
    return this.repo.muestraPorSeccion(aliadoId, porSeccion);
  }

  async obtener(idOSlug: string, municipioId?: string): Promise<ProductoConAliadoDto> {
    const producto = await this.repo.buscar(idOSlug, municipioId, PUBLICO);
    if (!producto) throw Errores.productoNoEncontrado();
    return producto;
  }

  /** Otros productos de la misma categoría (de distinto grupo de comparación), destacados primero. */
  async relacionados(idOSlug: string, limite = 4): Promise<ProductoConAliadoDto[]> {
    const base = await this.repo.buscar(idOSlug, undefined, PUBLICO);
    if (!base) throw Errores.productoNoEncontrado();
    return this.repo.relacionados(base, limite);
  }

  /** Compara el producto con sus equivalentes de otros proveedores, por costo total hasta el municipio de entrega. */
  async comparar(idOSlug: string, opciones: CompararProductoDto): Promise<ComparacionDto> {
    if (!(await this.catalogo.existeMunicipio(opciones.municipio))) throw Errores.municipioNoEncontrado();
    const base = await this.repo.buscar(idOSlug, opciones.municipio, PUBLICO);
    if (!base) throw Errores.productoNoEncontrado();

    const cantidad = Math.max(1, Math.floor(opciones.cantidad ?? 1));
    const abreviatura = opciones.unidad ?? (base.unidades.find((u) => u.esPrincipal) ?? base.unidades[0]).abreviatura;

    const candidatos: CandidatoOferta[] = [];
    for (const { producto, diasEntrega } of await this.repo.delGrupo(base.grupoComparacion, opciones.municipio)) {
      const unidad = producto.unidades.find((u) => u.abreviatura === abreviatura);
      if (!unidad) continue;
      const cobertura =
        producto.cubreMunicipio && diasEntrega !== null
          ? { costoEnvio: producto.costoEnvioEstimado ?? 0, diasEntrega }
          : null;
      candidatos.push({ producto, unidad, cobertura });
    }

    return {
      grupo: base.grupoComparacion,
      productoBase: base,
      municipioId: opciones.municipio,
      cantidad,
      unidadAbreviatura: abreviatura,
      ofertas: armarComparacion(candidatos, cantidad),
    };
  }
}
