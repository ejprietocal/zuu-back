import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import type { CanalContacto } from '../../common/types/dominio.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { esUuid } from '../../common/utils/texto.js';
import { DatabaseService } from '../../database/database.service.js';
import type { FiltroProfesionalesDto } from './dto/profesionales.dto.js';
import type { ProfesionalDto } from './dto/profesionales-respuestas.dto.js';
import { ErroresProfesionales } from './profesionales.errores.js';
import { ProfesionalesRepository } from './profesionales.repository.js';

/** Directorio público y registro de contactos. La ficha propia está en `MiPerfilService`. */
@Injectable()
export class ProfesionalesService {
  constructor(
    private readonly repo: ProfesionalesRepository,
    private readonly db: DatabaseService,
  ) {}

  /**
   * Fichas publicadas (activas, verificadas, completas, con usuario activo y rol vigente). Con una sesión válida llevan
   * teléfono y correo; sin ella (o con un token vencido, que el guard trata como anónimo) esos dos campos valen `null`.
   */
  listar(filtro: FiltroProfesionalesDto, usuario?: UsuarioAutenticado): Promise<ProfesionalDto[]> {
    return this.repo.directorio(filtro, usuario?.id ?? null);
  }

  /**
   * Registra que el usuario pulsó un canal de contacto. Orden de las reglas de E4 (contrato,
   * docs/contrato-profesionales.md): cuenta activa → ficha publicada → no es la propia → recibe consultas → inserta
   * (sin duplicar el mismo canal en la misma hora).
   */
  async registrarContacto(usuario: UsuarioAutenticado, profesionalId: string, canal: CanalContacto): Promise<void> {
    if (!esUuid(profesionalId)) throw ErroresProfesionales.noEncontrado();
    await this.db.transaccion(async (tx) => {
      const cuenta = await this.repo.cuenta(usuario.id, tx);
      if (!cuenta) throw Errores.noAutenticado();
      if (!cuenta.activo) throw Errores.usuarioInactivo();

      const ficha = await this.repo.fichaPublicada(profesionalId, tx);
      if (!ficha) throw ErroresProfesionales.noEncontrado();
      if (ficha.usuarioId === usuario.id) throw ErroresProfesionales.contactoPropio();
      if (!ficha.recibeConsultas) throw ErroresProfesionales.noRecibeConsultas();

      await this.repo.registrarContacto(tx, ficha.id, usuario.id, canal);
    });
  }
}
