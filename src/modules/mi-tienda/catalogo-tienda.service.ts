import { Injectable } from '@nestjs/common';
import { limitesDe, publicacionesActivas } from '../../common/membresias/limites.js';
import { esUuid } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { CatalogoTiendaRepository } from './catalogo-tienda.repository.js';
import {
  claveProducto,
  limpiarNombreSeccion,
  MAX_SECCIONES,
  mensajeLimiteImportacion,
  nombreSeccionRepetido,
  normalizar,
  planificarImportacion,
  repartirCupo,
  UMBRAL_IMPORTACION,
  validarNombreSeccion,
  validarOrden,
  type FilaLista,
} from './domain/catalogo.js';
import { slugDisponible, slugificar, sugerirGrupo } from './domain/productos.js';
import type {
  AsignacionSeccionDto,
  FilaCatalogoExportadaDto,
  FilaImportadaDto,
  ImportacionDto,
  OrdenSeccionesDto,
  ResultadoAsignacionDto,
  ResultadoImportacionDto,
  SeccionCatalogoDto,
  SeccionEntradaDto,
} from './dto/catalogo.dto.js';
import { ErroresTienda } from './mi-tienda.errores.js';
import { ProductosTiendaRepository } from './productos-tienda.repository.js';

/**
 * Catálogo propio de la tienda del vendedor: secciones, asignación de productos, importación por archivo y exportación.
 * Todo sale de `aliadoId`, el de la sesión. Las categorías globales del marketplace no se tocan.
 */
@Injectable()
export class CatalogoTiendaService {
  constructor(
    private readonly repo: CatalogoTiendaRepository,
    private readonly productos: ProductosTiendaRepository,
    private readonly db: DatabaseService,
  ) {}

  // ───────────── secciones ─────────────

  secciones(aliadoId: string): Promise<SeccionCatalogoDto[]> {
    return this.repo.secciones(aliadoId);
  }

  /** Crea la sección al final del orden. Máximo `MAX_SECCIONES` por tienda; el nombre no se repite (ni con otras tildes). */
  async crearSeccion(aliadoId: string, dto: SeccionEntradaDto): Promise<SeccionCatalogoDto> {
    const nombre = this.nombreValido(dto.nombre);
    const id = await this.db.transaccion(async (tx) => {
      await this.repo.bloquearTienda(tx, aliadoId);
      const actuales = await this.repo.seccionesBasicas(tx, aliadoId);
      if (nombreSeccionRepetido(nombre, actuales)) throw ErroresTienda.seccionDuplicada();
      if (actuales.length >= MAX_SECCIONES) throw ErroresTienda.limiteSecciones(MAX_SECCIONES);
      return this.repo.insertarSeccion(tx, aliadoId, nombre);
    });
    return this.obtener(aliadoId, id);
  }

  async renombrarSeccion(aliadoId: string, id: string, dto: SeccionEntradaDto): Promise<SeccionCatalogoDto> {
    if (!esUuid(id)) throw ErroresTienda.seccionNoEncontrada();
    const nombre = this.nombreValido(dto.nombre);
    await this.db.transaccion(async (tx) => {
      await this.repo.bloquearTienda(tx, aliadoId);
      const actuales = await this.repo.seccionesBasicas(tx, aliadoId);
      if (!actuales.some((s) => s.id === id)) throw ErroresTienda.seccionNoEncontrada();
      if (nombreSeccionRepetido(nombre, actuales, id)) throw ErroresTienda.seccionDuplicada();
      await this.repo.renombrarSeccion(tx, aliadoId, id, nombre);
    });
    return this.obtener(aliadoId, id);
  }

  /** Elimina la sección; sus productos quedan sin sección («Otros productos»), nunca se borran. */
  async eliminarSeccion(aliadoId: string, id: string): Promise<void> {
    if (!esUuid(id)) throw ErroresTienda.seccionNoEncontrada();
    const borradas = await this.db.transaccion((tx) => this.repo.eliminarSeccion(tx, aliadoId, id));
    if (!borradas) throw ErroresTienda.seccionNoEncontrada();
  }

  /** Reordena: `ids` trae todas las secciones de la tienda, cada una una vez, en el orden nuevo. */
  async ordenarSecciones(aliadoId: string, dto: OrdenSeccionesDto): Promise<SeccionCatalogoDto[]> {
    await this.db.transaccion(async (tx) => {
      await this.repo.bloquearTienda(tx, aliadoId);
      const actuales = await this.repo.seccionesBasicas(tx, aliadoId);
      const ids = dto.ids.map((x) => x.toLowerCase());
      const error = validarOrden(
        ids,
        actuales.map((s) => s.id),
      );
      if (error) throw ErroresTienda.validacion('Revisa el orden de las secciones.', { ids: error });
      await this.repo.ordenar(tx, aliadoId, ids);
    });
    return this.repo.secciones(aliadoId);
  }

  /** Mueve productos de la tienda a una sección (o a «Otros productos» con `null`). Todo o nada. */
  async asignar(aliadoId: string, dto: AsignacionSeccionDto): Promise<ResultadoAsignacionDto> {
    const ids = [...new Set(dto.productoIds.map((x) => x.toLowerCase()))];
    await this.db.transaccion(async (tx) => {
      if (dto.seccionId && !(await this.productos.seccionEsDeTienda(tx, aliadoId, dto.seccionId))) {
        throw ErroresTienda.seccionNoEncontrada();
      }
      if ((await this.repo.contarProductosDeTienda(tx, aliadoId, ids)) !== ids.length) {
        throw ErroresTienda.productoNoEncontrado();
      }
      await this.repo.asignar(tx, aliadoId, dto.seccionId, ids);
    });
    return { actualizados: ids.length };
  }

  // ───────────── importación y exportación ─────────────

  /**
   * Crea los productos de las filas válidas (una unidad, sin precios por volumen, inventario inicial y umbral de 10) y las
   * secciones que falten, en una transacción. Las filas con error no se crean y se informan. Si las válidas no caben en
   * el límite de publicaciones del plan: con `excedente: 'rechazar'` (por defecto) no se crea nada (`LIMITE_MEMBRESIA`);
   * con `'ocultar'`, las que caben quedan visibles y las demás ocultas.
   */
  async importar(aliadoId: string, dto: ImportacionDto): Promise<ResultadoImportacionDto> {
    return this.db.transaccion(async (tx) => {
      // Bloquea la tienda hasta el COMMIT (como el alta de un producto): dos importaciones a la vez no se saltan el límite.
      const usuarioId = await this.productos.usuarioDeTienda(tx, aliadoId);
      const secciones = await this.repo.seccionesBasicas(tx, aliadoId);
      const existentes = await this.repo.existentes(tx, aliadoId);
      const plan = planificarImportacion(dto.filas, {
        categorias: await this.repo.categorias(tx),
        existentes: new Set(existentes.map((e) => claveProducto(e.nombre, e.abreviatura))),
        secciones,
      });

      const visibles = await this.cupoParaImportar(tx, usuarioId, plan.listas.length, dto.excedente ?? 'rechazar');

      const idsSeccion = new Map(secciones.map((s) => [normalizar(s.nombre), s.id]));
      for (const nombre of plan.seccionesNuevas) {
        idsSeccion.set(normalizar(nombre), await this.repo.insertarSeccion(tx, aliadoId, nombre));
      }

      const tienda = await this.productos.slugDeTienda(tx, aliadoId);
      const creados = new Map<FilaLista, { productoId: string; activo: boolean }>();
      for (const [i, l] of plan.listas.entries()) {
        const activo = i < visibles;
        const base = slugificar(`${l.nombre} ${l.unidad} ${tienda}`);
        const slug = slugDisponible(base, await this.productos.slugsConPrefijo(tx, base));
        const productoId = await this.productos.insertarProducto(tx, aliadoId, slug, {
          categoriaId: l.categoriaId,
          grupoComparacion: sugerirGrupo(l.nombre, l.abreviatura),
          nombre: l.nombre,
          marca: l.marca,
          descripcion: l.descripcion,
          activo,
          seccionId: l.seccion ? (idsSeccion.get(normalizar(l.seccion)) ?? null) : null,
          imagen: l.imagen,
        });
        const unidadId = await this.productos.insertarUnidad(tx, productoId, {
          nombre: l.unidad,
          abreviatura: l.abreviatura,
          precio: l.precio,
          esPrincipal: true,
          preciosVolumen: [],
          cantidad: l.existencias,
          umbralBajo: UMBRAL_IMPORTACION,
        });
        await this.productos.fijarInventario(tx, unidadId, l.existencias, UMBRAL_IMPORTACION);
        creados.set(l, { productoId, activo });
      }

      const filas = plan.entradas.map((e): FilaImportadaDto => {
        if (e.error) return { fila: e.error.fila, nombre: e.error.nombre, estado: 'error', errores: e.error.errores };
        const c = creados.get(e.lista)!;
        return {
          fila: e.lista.fila,
          nombre: e.lista.nombre,
          estado: c.activo ? 'creado' : 'oculto',
          productoId: c.productoId,
        };
      });
      return {
        creados: filas.filter((f) => f.estado === 'creado').length,
        ocultos: filas.filter((f) => f.estado === 'oculto').length,
        conError: plan.errores.length,
        seccionesCreadas: plan.seccionesNuevas,
        filas,
      };
    });
  }

  exportar(aliadoId: string): Promise<FilaCatalogoExportadaDto[]> {
    return this.repo.exportar(aliadoId);
  }

  // ───────────── reglas internas ─────────────

  private nombreValido(nombre: string): string {
    const limpio = limpiarNombreSeccion(nombre ?? '');
    const error = validarNombreSeccion(limpio);
    if (error) throw ErroresTienda.validacion('Revisa el nombre de la sección.', { nombre: error });
    return limpio;
  }

  private async obtener(aliadoId: string, id: string): Promise<SeccionCatalogoDto> {
    const seccion = await this.repo.seccion(aliadoId, id);
    if (!seccion) throw ErroresTienda.seccionNoEncontrada();
    return seccion;
  }

  /**
   * Cuántas filas válidas pueden quedar visibles según el límite de publicaciones de la membresía (contrato R7). Sin
   * membresía vigente, sin exigirla o sin dueño no se limita. Con `rechazar`, si no caben todas, responde el error con la
   * explicación (cuántas permite el plan, cuántas hay y cuántas caben).
   */
  private async cupoParaImportar(
    tx: Consulta,
    usuarioId: string | undefined,
    validas: number,
    excedente: 'rechazar' | 'ocultar',
  ): Promise<number> {
    if (!usuarioId || !validas) return validas;
    const { publicaciones } = await limitesDe(tx, usuarioId);
    if (publicaciones === null) return validas;
    const usadas = await publicacionesActivas(tx, usuarioId, 'vendedor');
    const { visibles, ocultas } = repartirCupo(validas, usadas, publicaciones);
    if (ocultas > 0 && excedente === 'rechazar') {
      throw ErroresTienda.limiteImportacion(mensajeLimiteImportacion(publicaciones, usadas, validas), {
        limite: String(publicaciones),
        usadas: String(usadas),
        validos: String(validas),
        cupo: String(visibles),
      });
    }
    return visibles;
  }
}
