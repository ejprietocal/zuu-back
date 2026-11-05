import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { Errores } from '../../common/exceptions/api-error.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { consolidarItems, type ItemSolicitado } from '../pedidos/domain/nuevo-pedido.js';
import type { GuardarListaDto, ListaRecurrenteDto } from './dto/favoritos.dto.js';
import { ErroresFavoritos } from './favoritos.errores.js';
import { FavoritosRepository } from './favoritos.repository.js';

/** Favoritos y listas recurrentes: siempre del usuario de la sesión. */
@Injectable()
export class FavoritosService {
  constructor(
    private readonly repo: FavoritosRepository,
    private readonly db: DatabaseService,
  ) {}

  favoritos(usuario: UsuarioAutenticado): Promise<string[]> {
    return this.repo.ids(usuario.id);
  }

  /** Agrega o quita el producto de favoritos; `favorito` dice cómo quedó. */
  async alternar(usuario: UsuarioAutenticado, productoId: string): Promise<{ favorito: boolean }> {
    const favorito = await this.db.transaccion(async (tx) => {
      if (!(await this.repo.existeProducto(tx, productoId))) throw Errores.productoNoEncontrado();
      return this.repo.alternar(tx, usuario.id, productoId);
    });
    return { favorito };
  }

  listas(usuario: UsuarioAutenticado): Promise<ListaRecurrenteDto[]> {
    return this.repo.listas(usuario.id);
  }

  async crearLista(usuario: UsuarioAutenticado, dto: GuardarListaDto): Promise<ListaRecurrenteDto> {
    const { nombre, items } = this.normalizar(dto);
    return this.db.transaccion(async (tx) => {
      await this.exigirUnidades(tx, items);
      const id = await this.repo.crearLista(tx, usuario.id, nombre);
      await this.repo.reemplazarItems(tx, id, items);
      return this.leer(tx, usuario.id, id);
    });
  }

  /** Reemplaza el nombre y los renglones de una lista propia. */
  async actualizarLista(usuario: UsuarioAutenticado, id: string, dto: GuardarListaDto): Promise<ListaRecurrenteDto> {
    const { nombre, items } = this.normalizar(dto);
    return this.db.transaccion(async (tx) => {
      if (!(await this.repo.bloquearLista(tx, usuario.id, id))) throw ErroresFavoritos.listaNoEncontrada();
      await this.exigirUnidades(tx, items);
      await this.repo.renombrarLista(tx, id, nombre);
      await this.repo.reemplazarItems(tx, id, items);
      return this.leer(tx, usuario.id, id);
    });
  }

  eliminarLista(usuario: UsuarioAutenticado, id: string): Promise<void> {
    return this.repo.eliminarLista(usuario.id, id);
  }

  // ───────────── reglas ─────────────

  /** Nombre sin espacios sobrantes (obligatorio) y renglones sin repetir: un producto repetido se suma en uno solo. */
  private normalizar(dto: GuardarListaDto): { nombre: string; items: ItemSolicitado[] } {
    const nombre = dto.nombre.trim();
    if (!nombre) throw ErroresFavoritos.nombreRequerido();
    return { nombre, items: consolidarItems(dto.items) };
  }

  /** Cada renglón debe ser un producto existente con una unidad que le pertenezca. */
  private async exigirUnidades(tx: Consulta, items: readonly ItemSolicitado[]): Promise<void> {
    if (!(await this.repo.existenUnidades(tx, items))) throw Errores.productoNoEncontrado();
  }

  private async leer(tx: Consulta, usuarioId: string, id: string): Promise<ListaRecurrenteDto> {
    const lista = await this.repo.lista(usuarioId, id, tx);
    if (!lista) throw ErroresFavoritos.listaNoEncontrada();
    return lista;
  }
}
