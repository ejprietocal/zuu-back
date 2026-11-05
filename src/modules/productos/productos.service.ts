import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import { armarPagina, resolverPagina, type Pagina, type VentanaPagina } from '../../common/utils/paginacion.js';
import { CatalogoRepository } from '../catalogo/catalogo.repository.js';
import { armarComparacion, type CandidatoOferta } from './domain/comparador.js';
import type {
  CompararProductoDto,
  ComparacionDto,
  FiltroProductosDto,
  ProductoConAliadoDto,
} from './dto/producto.dto.js';
import { ProductosRepository } from './productos.repository.js';

const PUBLICO = { soloAprobados: true } as const;

@Injectable()
export class ProductosService {
  constructor(
    private readonly repo: ProductosRepository,
    private readonly catalogo: CatalogoRepository,
  ) {}

  async listar(filtro: FiltroProductosDto): Promise<Pagina<ProductoConAliadoDto>> {
    const ventana = resolverPagina(filtro, 12);
    const { productos, total } = await this.repo.listar(
      {
        q: filtro.q,
        categoria: filtro.categoria,
        departamentoId: filtro.departamento,
        aliadoId: filtro.aliado,
        ids: filtro.ids,
        destacados: filtro.destacados,
        soloDisponibles: filtro.soloDisponibles,
        municipioId: filtro.municipio,
        soloCobertura: filtro.soloCobertura,
        distanciaMaxKm: filtro.distanciaMaxKm,
        orden: filtro.orden,
      },
      ventana,
      PUBLICO,
    );
    return armarPagina(productos, total, ventana);
  }

  /** Catálogo de una tienda ya validada por quien llama (incluye tiendas pendientes si el dueño las consulta). */
  listarDeAliado(aliadoId: string, ventana: VentanaPagina) {
    return this.repo.listar({ aliadoId }, ventana, { soloAprobados: false });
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
