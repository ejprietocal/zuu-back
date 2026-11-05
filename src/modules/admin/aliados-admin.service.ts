import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { AliadosAdminRepository } from './aliados-admin.repository.js';
import { ErroresAdmin } from './admin.errores.js';
import { MENSAJE_TRANSICION, motivoValido, puedeHacer, type AccionAliado } from './domain/aliados.js';
import type { FiltroAdminAliadosDto } from './dto/admin.dto.js';
import type { AliadoAdminDto } from './dto/admin-respuestas.dto.js';

@Injectable()
export class AliadosAdminService {
  constructor(
    private readonly repo: AliadosAdminRepository,
    private readonly db: DatabaseService,
  ) {}

  /** Tiendas con dueño, categorías, cobertura y desempeño; las pendientes primero. */
  async listar(filtro: FiltroAdminAliadosDto): Promise<Pagina<AliadoAdminDto>> {
    const ventana = resolverPagina(filtro, 50);
    const { aliados, total } = await this.repo.listar({ estado: filtro.estado, q: filtro.q }, ventana);
    return armarPagina(aliados, total, ventana);
  }

  /** Pendiente → aprobado y verificado: desde ahí la tienda aparece en el marketplace. */
  aprobar(id: string): Promise<AliadoAdminDto> {
    return this.cambiarEstado(id, 'aprobar');
  }

  /** Aprobado → suspendido, con motivo: la tienda sale del marketplace. */
  suspender(id: string, motivo: string | undefined): Promise<AliadoAdminDto> {
    return this.cambiarEstado(id, 'suspender', motivo);
  }

  /** Suspendido → aprobado: la tienda vuelve al marketplace. */
  reactivar(id: string): Promise<AliadoAdminDto> {
    return this.cambiarEstado(id, 'reactivar');
  }

  private async cambiarEstado(id: string, accion: AccionAliado, motivo?: string): Promise<AliadoAdminDto> {
    if (!esUuid(id)) throw ErroresAdmin.aliadoNoEncontrado();
    await this.db.transaccion(async (tx) => {
      const aliado = await this.repo.bloquear(tx, id);
      if (!aliado) throw ErroresAdmin.aliadoNoEncontrado();
      if (!puedeHacer(accion, aliado.estado)) throw ErroresAdmin.transicionInvalida(MENSAJE_TRANSICION[accion]);

      const limpio = accion === 'suspender' ? motivoValido(motivo) : undefined;
      if (accion === 'suspender' && !limpio) throw ErroresAdmin.motivoRequerido();
      await this.repo.transicionar(tx, id, accion, limpio);
    });
    const actualizado = await this.repo.buscar(id);
    if (!actualizado) throw ErroresAdmin.aliadoNoEncontrado();
    return actualizado;
  }
}
