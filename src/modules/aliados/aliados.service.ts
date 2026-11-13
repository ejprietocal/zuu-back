import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { armarPagina, type Pagina } from '../../common/utils/paginacion.js';
import { resolverPagina } from '../../common/utils/paginacion.js';
import type { PaginacionDto } from '../../common/dto/paginacion.dto.js';
import type { ProductoConAliadoDto } from '../productos/dto/producto.dto.js';
import { ProductosService } from '../productos/productos.service.js';
import { AliadosRepository } from './aliados.repository.js';
import type { AliadoDto, CalificacionDto, FiltroAliadosDto } from './dto/aliado.dto.js';

@Injectable()
export class AliadosService {
  constructor(
    private readonly repo: AliadosRepository,
    private readonly productos: ProductosService,
  ) {}

  listar(filtro: FiltroAliadosDto): Promise<AliadoDto[]> {
    return this.repo.listar({
      q: filtro.q,
      categoria: filtro.categoria,
      departamentoId: filtro.departamento,
      municipioId: filtro.municipio,
      destacados: filtro.destacados,
    });
  }

  async obtener(idOSlug: string, usuario?: UsuarioAutenticado): Promise<AliadoDto> {
    return this.exigirVisible(idOSlug, usuario);
  }

  async productosDe(
    idOSlug: string,
    paginacion: PaginacionDto,
    usuario?: UsuarioAutenticado,
  ): Promise<Pagina<ProductoConAliadoDto>> {
    const aliado = await this.exigirVisible(idOSlug, usuario);
    const ventana = resolverPagina(paginacion, 12);
    const { productos, total } = await this.productos.listarDeAliado(aliado.id, ventana);
    return armarPagina(productos, total, ventana);
  }

  async calificaciones(idOSlug: string, usuario?: UsuarioAutenticado): Promise<CalificacionDto[]> {
    const aliado = await this.exigirVisible(idOSlug, usuario);
    return this.repo.calificaciones(aliado.id);
  }

  /**
   * Pública solo si está aprobada y se expone por su membresía (contrato de membresías, R7); el dueño y el
   * administrador pueden ver su tienda aunque esté pendiente, suspendida o sin membresía vigente.
   */
  private async exigirVisible(idOSlug: string, usuario?: UsuarioAutenticado): Promise<AliadoDto> {
    const aliado = await this.repo.buscar(idOSlug);
    const esDuenoOAdmin = !!usuario && (usuario.roles.includes('admin') || usuario.aliadoId === aliado?.id);
    if (!aliado) throw Errores.aliadoNoEncontrado();
    if (!esDuenoOAdmin && (aliado.estado !== 'aprobado' || !(await this.repo.estaExpuesta(aliado.id)))) {
      throw Errores.aliadoNoEncontrado();
    }
    return aliado;
  }
}
