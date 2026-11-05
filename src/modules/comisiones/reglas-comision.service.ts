import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { esUuid } from '../../common/utils/texto.js';
import { ErroresComisiones } from './comisiones.errores.js';
import {
  hayReglaActivaIgual,
  normalizarRegla,
  objetivoFaltante,
  porcentajeValido,
  quedaGlobalActiva,
} from './domain/reglas.js';
import type { ReglaComisionDto, ReglaComisionEntradaDto } from './dto/comision.dto.js';
import { ReglasComisionRepository } from './reglas-comision.repository.js';

/** Configuración de comisiones (`comision_config`). Solo la usa el administrador (`/admin/comisiones/config`). */
@Injectable()
export class ReglasComisionService {
  constructor(
    private readonly repo: ReglasComisionRepository,
    private readonly db: DatabaseService,
  ) {}

  /** Todas las reglas, activas e inactivas. */
  listar(): Promise<ReglaComisionDto[]> {
    return this.repo.todas();
  }

  /**
   * Crea (sin `id`) o actualiza (con `id`) una regla. Aplica a los pedidos nuevos: las comisiones ya calculadas
   * guardan su porcentaje «congelado» y no cambian.
   */
  async guardar(entrada: ReglaComisionEntradaDto): Promise<ReglaComisionDto> {
    if (!porcentajeValido(entrada.porcentaje)) throw ErroresComisiones.porcentajeInvalido();
    const falta = objetivoFaltante(entrada);
    if (falta) throw ErroresComisiones.objetivoRequerido(falta.campo, falta.mensaje);
    const regla = normalizarRegla(entrada);

    return this.db.transaccion(async (tx) => {
      await this.repo.bloquear(tx);

      if (regla.aliadoId && !(esUuid(regla.aliadoId) && (await this.repo.existeAliado(tx, regla.aliadoId)))) {
        throw ErroresComisiones.objetivoRequerido('aliadoId', 'Elige el aliado al que aplica la regla.');
      }
      if (
        regla.categoriaId &&
        !(esUuid(regla.categoriaId) && (await this.repo.existeCategoria(tx, regla.categoriaId)))
      ) {
        throw ErroresComisiones.objetivoRequerido('categoriaId', 'Elige la categoría a la que aplica la regla.');
      }

      const todas = await this.repo.existentes(tx);
      if (entrada.id && (!esUuid(entrada.id) || !todas.some((r) => r.id === entrada.id))) {
        throw ErroresComisiones.reglaNoEncontrada();
      }
      const resto = todas.filter((r) => r.id !== entrada.id);
      if (hayReglaActivaIgual(resto, regla)) throw ErroresComisiones.reglaDuplicada();
      if (!quedaGlobalActiva(resto, regla)) throw ErroresComisiones.globalRequerida();

      return entrada.id ? this.repo.actualizar(tx, entrada.id, regla) : this.repo.insertar(tx, regla);
    });
  }
}
