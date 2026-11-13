import { Injectable } from '@nestjs/common';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { DatabaseService } from '../../database/database.service.js';
import { faltantesDeFicha } from '../profesionales/domain/ficha.js';
import { ErroresProfesionales } from '../profesionales/profesionales.errores.js';
import { ErroresAdmin } from './admin.errores.js';
import type { CambioProfesionalAdminDto, FiltroAdminProfesionalesDto } from './dto/admin.dto.js';
import type { ProfesionalAdminDto } from './dto/admin-respuestas.dto.js';
import { ProfesionalesAdminRepository } from './profesionales-admin.repository.js';

/** Verificación y activación de fichas de profesionales por el administrador. */
@Injectable()
export class ProfesionalesAdminService {
  constructor(
    private readonly repo: ProfesionalesAdminRepository,
    private readonly db: DatabaseService,
  ) {}

  async listar(filtro: FiltroAdminProfesionalesDto): Promise<Pagina<ProfesionalAdminDto>> {
    const ventana = resolverPagina(filtro, 50);
    const { fichas, total } = await this.repo.listar(
      { estado: filtro.estado, verificado: filtro.verificado, activo: filtro.activo, q: filtro.q },
      ventana,
    );
    return armarPagina(fichas, total, ventana);
  }

  /**
   * Verifica, quita la verificación, activa o desactiva. `verificado` y `activo` son independientes y se aplican juntos
   * o ninguno (una transacción con la ficha bloqueada). Un valor igual al actual es válido (idempotente). Verificar una
   * ficha incompleta falla con `FICHA_INCOMPLETA` y la lista de lo que falta.
   */
  async actualizar(id: string, cambio: CambioProfesionalAdminDto): Promise<ProfesionalAdminDto> {
    // `null` llega si el cliente manda `{"verificado": null}`: se trata como ausente.
    const verificado = cambio.verificado ?? undefined;
    const activo = cambio.activo ?? undefined;
    if (!esUuid(id)) throw ErroresProfesionales.noEncontrado();
    if (verificado === undefined && activo === undefined) throw ErroresAdmin.sinCambios();

    await this.db.transaccion(async (tx) => {
      const ficha = await this.repo.bloquear(tx, id);
      if (!ficha) throw ErroresProfesionales.noEncontrado();
      if (verificado === true && !ficha.verificado) {
        const faltantes = faltantesDeFicha(ficha);
        if (!ficha.fichaCompleta || Object.keys(faltantes).length) {
          throw ErroresProfesionales.fichaIncompleta(
            Object.keys(faltantes).length ? faltantes : { ficha: 'La ficha no está marcada como completa' },
          );
        }
      }
      await this.repo.moderar(tx, ficha.id, { verificado, activo });
    });
    const actualizada = await this.repo.buscar(id);
    if (!actualizada) throw ErroresProfesionales.noEncontrado();
    return actualizada;
  }
}
