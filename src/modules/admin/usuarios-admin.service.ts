import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { ErroresAdmin } from './admin.errores.js';
import { cambiaElRol, esRol, problemaDelCambio } from './domain/usuarios.js';
import type { CambioUsuarioDto, FiltroUsuariosAdminDto } from './dto/admin.dto.js';
import type { UsuarioAdminDto } from './dto/admin-respuestas.dto.js';
import { UsuariosAdminRepository } from './usuarios-admin.repository.js';

@Injectable()
export class UsuariosAdminService {
  constructor(
    private readonly repo: UsuariosAdminRepository,
    private readonly db: DatabaseService,
  ) {}

  async listar(filtro: FiltroUsuariosAdminDto): Promise<Pagina<UsuarioAdminDto>> {
    const ventana = resolverPagina(filtro, 50);
    const { usuarios, total } = await this.repo.listar(
      { q: filtro.q, rol: filtro.rol, activo: filtro.activo },
      ventana,
    );
    return armarPagina(usuarios, total, ventana);
  }

  /**
   * Activa o desactiva a un usuario y/o le cambia el rol. Un administrador no puede desactivarse ni cambiarse el rol
   * a sí mismo (`NO_A_SI_MISMO`): así siempre queda al menos un administrador activo.
   */
  async actualizar(adminId: string, id: string, cambio: CambioUsuarioDto): Promise<UsuarioAdminDto> {
    if (!esUuid(id)) throw ErroresAdmin.usuarioNoEncontrado();
    await this.db.transaccion(async (tx) => {
      const objetivo = await this.repo.bloquear(tx, id);
      if (!objetivo) throw ErroresAdmin.usuarioNoEncontrado();

      switch (problemaDelCambio(adminId, objetivo, cambio)) {
        case 'SIN_CAMBIOS':
          throw ErroresAdmin.sinCambios();
        case 'ROL_INVALIDO':
          throw ErroresAdmin.rolInvalido();
        case 'NO_A_SI_MISMO_ACTIVO':
          throw ErroresAdmin.noASiMismoActivo();
        case 'NO_A_SI_MISMO_ROL':
          throw ErroresAdmin.noASiMismoRol();
        case 'ALIADO_REQUERIDO':
          throw ErroresAdmin.aliadoRequerido();
        default:
          break;
      }

      if (cambio.activo !== undefined) await this.repo.cambiarActivo(tx, id, cambio.activo);
      if (cambio.rol !== undefined && esRol(cambio.rol) && cambiaElRol(objetivo, cambio)) {
        await this.repo.reemplazarRol(tx, id, cambio.rol);
      }
    });
    const usuario = await this.repo.buscar(id);
    if (!usuario) throw ErroresAdmin.usuarioNoEncontrado();
    return usuario;
  }
}
