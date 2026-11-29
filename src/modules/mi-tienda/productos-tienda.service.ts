import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { Consulta } from '../../database/consulta.js';
import { ErroresMembresia, limitesDe, publicacionesActivas, superaLimite } from '../../common/membresias/limites.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import {
  limpiarProducto,
  slugDisponible,
  slugificar,
  sugerirGrupo,
  unidadPrincipal,
  validarInventario,
  validarProducto,
  type ProductoEntrada,
} from './domain/productos.js';
import type {
  CambioActivoDto,
  CambioInventarioDto,
  FiltroMisProductosDto,
  ProductoEntradaDto,
} from './dto/mi-tienda.dto.js';
import type { FilaInventarioDto, ProductoTiendaDto } from './dto/mi-tienda-respuestas.dto.js';
import { ErroresTienda } from './mi-tienda.errores.js';
import { ProductosTiendaRepository, type DatosProducto } from './productos-tienda.repository.js';

/** Productos e inventario de la tienda del vendedor. Nada sale de `aliadoId`: es el de la sesión. */
@Injectable()
export class ProductosTiendaService {
  constructor(
    private readonly repo: ProductosTiendaRepository,
    private readonly db: DatabaseService,
  ) {}

  // ───────────── productos ─────────────

  async listar(aliadoId: string, filtro: FiltroMisProductosDto): Promise<Pagina<ProductoTiendaDto>> {
    const ventana = resolverPagina(filtro, 10);
    const { productos, total } = await this.repo.listar(
      aliadoId,
      {
        q: filtro.q,
        categoria: filtro.categoria ?? filtro.categoriaId,
        activo: filtro.activo,
        disponibilidad: filtro.disponibilidad,
        seccion: filtro.seccion?.toLowerCase(),
      },
      ventana,
    );
    return armarPagina(productos, total, ventana);
  }

  async obtener(aliadoId: string, idOSlug: string): Promise<ProductoTiendaDto> {
    const producto = await this.repo.buscar(aliadoId, idOSlug);
    if (!producto) throw ErroresTienda.productoNoEncontrado();
    return producto;
  }

  /** Crea el producto con sus unidades, precios por volumen e inventario inicial, todo o nada. */
  async crear(aliadoId: string, dto: ProductoEntradaDto): Promise<ProductoTiendaDto> {
    const p = this.validar(dto);
    const id = await this.db.transaccion(async (tx) => {
      await this.exigirCategoria(tx, p.categoriaId);
      await this.exigirSeccion(tx, aliadoId, p.seccionId);
      if (p.activo) await this.exigirCupo(tx, aliadoId);
      const principal = unidadPrincipal(p.unidades)!;
      const tienda = await this.repo.slugDeTienda(tx, aliadoId);
      const base = slugificar(`${p.nombre} ${principal.nombre} ${tienda}`);
      const slug = slugDisponible(base, await this.repo.slugsConPrefijo(tx, base));

      const productoId = await this.repo.insertarProducto(tx, aliadoId, slug, this.datos(p, principal.abreviatura));
      for (const u of p.unidades) {
        const unidadId = await this.repo.insertarUnidad(tx, productoId, u);
        await this.repo.reemplazarTramos(tx, unidadId, u.preciosVolumen);
        await this.repo.fijarInventario(tx, unidadId, u.cantidad, u.umbralBajo);
      }
      return productoId;
    });
    return this.obtener(aliadoId, id);
  }

  /**
   * Reemplaza los datos del producto y sus unidades: las que traen `id` se actualizan, las demás se crean y las que ya
   * no vienen se quitan (si ningún pedido ni cotización las usa). La fecha del inventario solo se renueva en las
   * unidades cuya cantidad cambia.
   */
  async actualizar(aliadoId: string, idOSlug: string, dto: ProductoEntradaDto): Promise<ProductoTiendaDto> {
    const id = await this.db.transaccion(async (tx) => {
      const producto = await this.repo.bloquear(tx, aliadoId, idOSlug);
      if (!producto) throw ErroresTienda.productoNoEncontrado();
      const p = this.validar(dto);
      await this.exigirCategoria(tx, p.categoriaId);
      await this.exigirSeccion(tx, aliadoId, p.seccionId);
      // Reactivar un producto oculto cuenta como una publicación nueva; editar uno que ya está activo, no.
      if (p.activo && !producto.activo) await this.exigirCupo(tx, aliadoId);

      const actuales = await this.repo.unidadesActuales(tx, producto.id);
      const idsActuales = new Set(actuales.map((u) => u.id));
      const idsEnviados = new Set(p.unidades.map((u) => u.id).filter((x): x is string => !!x));
      const removidas = actuales.filter((u) => !idsEnviados.has(u.id));
      for (const u of removidas) await this.exigirUnidadLibre(tx, producto.id, u.id, u.nombre);

      const principal = unidadPrincipal(p.unidades)!;
      await this.repo.actualizarProducto(tx, producto.id, this.datos(p, principal.abreviatura));
      await this.repo.eliminarUnidades(
        tx,
        removidas.map((u) => u.id),
      );
      await this.repo.aparcarUnidades(
        tx,
        actuales.filter((u) => idsEnviados.has(u.id)).map((u) => u.id),
      );
      for (const u of p.unidades) {
        // Un `id` que no es de este producto se trata como unidad nueva.
        let unidadId: string;
        if (u.id && idsActuales.has(u.id)) {
          unidadId = u.id;
          await this.repo.actualizarUnidad(tx, unidadId, u);
        } else {
          unidadId = await this.repo.insertarUnidad(tx, producto.id, u);
        }
        await this.repo.reemplazarTramos(tx, unidadId, u.preciosVolumen);
        await this.repo.fijarInventario(tx, unidadId, u.cantidad, u.umbralBajo);
      }
      return producto.id;
    });
    return this.obtener(aliadoId, id);
  }

  /** Muestra u oculta el producto en el marketplace. */
  async cambiarActivo(aliadoId: string, idOSlug: string, cambio: CambioActivoDto): Promise<ProductoTiendaDto> {
    const id = await this.db.transaccion(async (tx) => {
      const producto = await this.repo.bloquear(tx, aliadoId, idOSlug);
      if (!producto) throw ErroresTienda.productoNoEncontrado();
      if (cambio.activo && !producto.activo) await this.exigirCupo(tx, aliadoId);
      await this.repo.cambiarActivo(tx, producto.id, cambio.activo);
      return producto.id;
    });
    return this.obtener(aliadoId, id);
  }

  /**
   * Elimina el producto. No se puede si algún pedido en curso lo incluye; tampoco si aparece en pedidos o cotizaciones
   * anteriores (la trazabilidad de esas ventas depende de él): en ambos casos se puede desactivar.
   */
  async eliminar(aliadoId: string, idOSlug: string): Promise<void> {
    await this.db.transaccion(async (tx) => {
      const producto = await this.repo.bloquear(tx, aliadoId, idOSlug);
      if (!producto) throw ErroresTienda.productoNoEncontrado();

      const pedido = await this.repo.pedidoQueUsa(tx, producto.id);
      if (pedido?.enCurso) {
        throw ErroresTienda.productoConPedidos(
          `No puedes eliminarlo: el pedido ${pedido.codigo} todavía lo incluye. Puedes desactivarlo para ocultarlo.`,
        );
      }
      const historial = pedido ?? (await this.repo.cotizacionQueUsa(tx, producto.id));
      if (historial) {
        throw ErroresTienda.productoConPedidos(
          `No puedes eliminarlo: aparece en el historial (${historial.codigo}). Puedes desactivarlo para ocultarlo.`,
        );
      }
      await this.repo.eliminarProducto(tx, producto.id);
    });
  }

  // ───────────── inventario ─────────────

  /** Una fila por unidad de comercialización de la tienda. */
  inventario(aliadoId: string): Promise<FilaInventarioDto[]> {
    return this.repo.filasInventario(aliadoId);
  }

  /** Fija la cantidad (y el umbral) de una unidad. La fecha que ve el comprador solo se renueva si cambia la cantidad. */
  async actualizarInventario(
    aliadoId: string,
    unidadId: string,
    cambio: CambioInventarioDto,
  ): Promise<FilaInventarioDto> {
    const fila = esUuid(unidadId) ? (await this.repo.filasInventario(aliadoId, unidadId))[0] : undefined;
    if (!fila) throw ErroresTienda.unidadNoEncontrada();
    const detalles = validarInventario(cambio);
    if (Object.keys(detalles).length) throw ErroresTienda.validacion('Revisa la cantidad y el umbral.', detalles);

    await this.db.transaccion(async (tx) => {
      await this.repo.fijarInventario(tx, unidadId, cambio.cantidad, cambio.umbralBajo ?? null);
      await this.repo.tocarProducto(tx, fila.productoId);
    });
    return (await this.repo.filasInventario(aliadoId, unidadId))[0];
  }

  // ───────────── reglas internas ─────────────

  /** Normaliza y valida el cuerpo; si algo falla, responde `VALIDACION_FALLIDA` con el detalle por campo. */
  private validar(dto: ProductoEntradaDto): ProductoEntrada {
    const p = limpiarProducto(dto);
    const detalles = validarProducto(p);
    if (Object.keys(detalles).length) throw ErroresTienda.validacion('Revisa los datos del producto.', detalles);
    return p;
  }

  private datos(p: ProductoEntrada, abreviaturaPrincipal: string): DatosProducto {
    return {
      categoriaId: p.categoriaId,
      grupoComparacion: p.grupoComparacion || sugerirGrupo(p.nombre, abreviaturaPrincipal),
      nombre: p.nombre,
      marca: p.marca,
      descripcion: p.descripcion,
      activo: p.activo,
      seccionId: p.seccionId,
    };
  }

  /** La sección elegida debe ser de la tienda (`null` o ausente no se revisa). */
  private async exigirSeccion(tx: Consulta, aliadoId: string, seccionId: string | null | undefined): Promise<void> {
    if (seccionId && !(await this.repo.seccionEsDeTienda(tx, aliadoId, seccionId))) {
      throw ErroresTienda.seccionNoEncontrada();
    }
  }

  /**
   * Límite de publicaciones de la membresía (contrato de membresías, R7): agregar un producto activo más no puede pasar el
   * máximo del plan vigente. Sin membresía vigente, o sin exigir membresía, no se restringe nada.
   */
  private async exigirCupo(tx: Consulta, aliadoId: string): Promise<void> {
    const usuarioId = await this.repo.usuarioDeTienda(tx, aliadoId);
    if (!usuarioId) return;
    const { publicaciones } = await limitesDe(tx, usuarioId);
    if (publicaciones === null) return;
    if (superaLimite(await publicacionesActivas(tx, usuarioId, 'vendedor'), publicaciones)) {
      throw ErroresMembresia.limitePublicaciones(publicaciones);
    }
  }

  private async exigirCategoria(tx: Consulta, categoriaId: string): Promise<void> {
    if (!esUuid(categoriaId) || !(await this.repo.categoriaExiste(categoriaId, tx))) {
      throw ErroresTienda.categoriaNoEncontrada();
    }
  }

  /** Una unidad solo se puede quitar si ningún pedido ni cotización la incluye. */
  private async exigirUnidadLibre(tx: Consulta, productoId: string, unidadId: string, nombre: string): Promise<void> {
    const pedido = await this.repo.pedidoQueUsa(tx, productoId, unidadId);
    if (pedido?.enCurso) {
      throw ErroresTienda.unidadConPedidos(
        `No puedes quitar «${nombre}»: el pedido ${pedido.codigo} todavía la incluye.`,
      );
    }
    const historial = pedido ?? (await this.repo.cotizacionQueUsa(tx, productoId, unidadId));
    if (historial) {
      throw ErroresTienda.unidadConPedidos(
        `No puedes quitar «${nombre}»: aparece en el historial (${historial.codigo}). Déjala sin inventario o desactiva el producto.`,
      );
    }
  }
}
