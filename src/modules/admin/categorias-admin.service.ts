import { Injectable } from '@nestjs/common';
import { validarFoto } from '../../common/archivos/foto.js';
import { errorFoto, type ArchivoSubido } from '../../common/archivos/subida-foto.js';
import { esUuid } from '../../common/utils/texto.js';
import { DatabaseService } from '../../database/database.service.js';
import { ErroresCatalogo } from '../catalogo/catalogo.errores.js';
import { CategoriasAdminRepository } from './categorias-admin.repository.js';
import type { CategoriaAdminDto } from './dto/admin-respuestas.dto.js';

/**
 * Foto de portada de las categorías del marketplace. El administrador sube un archivo (se guarda en la base, no en disco: el
 * contenedor se recrea en cada despliegue) o la quita. La foto subida tiene prioridad sobre el enlace de `categorias.imagen`.
 */
@Injectable()
export class CategoriasAdminService {
  constructor(
    private readonly repo: CategoriasAdminRepository,
    private readonly db: DatabaseService,
  ) {}

  /** Las 7 categorías en el orden de la portada, con su foto y de dónde sale. */
  listar(): Promise<CategoriaAdminDto[]> {
    return this.repo.listar();
  }

  /**
   * Guarda o reemplaza la foto: tipo por los bytes (JPEG, PNG o WebP), máximo 2 MB. Sube la versión (la URL pública cambia).
   * Con la fila de la categoría bloqueada: dos subidas simultáneas no se pisan a medias.
   */
  async subirImagen(adminId: string, id: string, archivo: ArchivoSubido | undefined): Promise<CategoriaAdminDto> {
    if (!esUuid(id)) throw ErroresCatalogo.categoriaNoEncontrada();
    const foto = validarFoto(archivo);
    if (!foto.ok) throw errorFoto(foto.mensaje);
    return this.db.transaccion(async (tx) => {
      if (!(await this.repo.bloquear(tx, id))) throw ErroresCatalogo.categoriaNoEncontrada();
      await this.repo.guardarImagen(tx, id, foto.tipo, foto.datos, adminId);
      return this.encontrada(await this.repo.buscar(id, tx));
    });
  }

  /** Quita la foto subida Y el enlace: la categoría queda sin foto (`imagen: null`). Idempotente. */
  async quitarImagen(id: string): Promise<CategoriaAdminDto> {
    if (!esUuid(id)) throw ErroresCatalogo.categoriaNoEncontrada();
    return this.db.transaccion(async (tx) => {
      if (!(await this.repo.bloquear(tx, id))) throw ErroresCatalogo.categoriaNoEncontrada();
      await this.repo.quitarImagen(tx, id);
      return this.encontrada(await this.repo.buscar(id, tx));
    });
  }

  private encontrada(categoria: CategoriaAdminDto | undefined): CategoriaAdminDto {
    if (!categoria) throw ErroresCatalogo.categoriaNoEncontrada();
    return categoria;
  }
}
