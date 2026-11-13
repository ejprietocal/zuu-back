import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { armarPagina, resolverPagina, type Pagina } from '../../common/utils/paginacion.js';
import { esUuid } from '../../common/utils/texto.js';
import { ExperienciasRepository } from '../experiencias/experiencias.repository.js';
import { ProfesionalesRepository } from '../profesionales/profesionales.repository.js';
import { ErroresAdmin } from './admin.errores.js';
import { cambiaElRol, esRol, problemaDelCambio } from './domain/usuarios.js';
import type { CambioUsuarioDto, FiltroUsuariosAdminDto } from './dto/admin.dto.js';
import type { UsuarioAdminDto } from './dto/admin-respuestas.dto.js';
import { UsuariosAdminRepository } from './usuarios-admin.repository.js';

@Injectable()
export class UsuariosAdminService {
  constructor(
    private readonly repo: UsuariosAdminRepository,
    private readonly fichas: ProfesionalesRepository,
    private readonly establecimientos: ExperienciasRepository,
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

      // Ficha de profesional (Entrega 2A): quien queda con el rol `profesional` tiene ficha (vacía si es nueva; si ya la
      // tenía no se toca) y quien lo pierde conserva la ficha pero sin verificación (E1 además exige el rol vigente).
      const eraProfesional = objetivo.roles.includes('profesional');
      const seraProfesional =
        cambio.rol !== undefined && esRol(cambio.rol) ? cambio.rol === 'profesional' : eraProfesional;
      if (seraProfesional) await this.fichas.asegurarFicha(tx, id);
      else if (eraProfesional) await this.fichas.quitarVerificacion(tx, id);

      // Experiencias: quien queda con el rol `anfitrion` tiene establecimiento (vacío y en revisión si es nuevo; si ya lo
      // tenía no se toca). Quien pierde el rol conserva su establecimiento, pero deja de poder administrarlo.
      const seraAnfitrion = cambio.rol !== undefined && esRol(cambio.rol) ? cambio.rol === 'anfitrion' : objetivo.roles.includes('anfitrion');
      if (seraAnfitrion) await this.establecimientos.asegurarParaUsuario(tx, id);
    });
    const usuario = await this.repo.buscar(id);
    if (!usuario) throw ErroresAdmin.usuarioNoEncontrado();
    return usuario;
  }
}
