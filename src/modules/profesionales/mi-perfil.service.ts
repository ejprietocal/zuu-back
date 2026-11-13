import { Injectable } from '@nestjs/common';
import { Errores } from '../../common/exceptions/api-error.js';
import { ErroresMembresia, limitesDe, publicacionesActivas } from '../../common/membresias/limites.js';
import { esUuid } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { conIdsDeServicio, normalizarFicha, validarFicha } from './domain/ficha.js';
import type { CambiosPerfilDto } from './dto/profesionales.dto.js';
import type { PerfilProfesionalDto } from './dto/profesionales-respuestas.dto.js';
import { ErroresProfesionales } from './profesionales.errores.js';
import { ProfesionalesRepository } from './profesionales.repository.js';

/**
 * Ficha propia del profesional (`/profesionales/mi-perfil`). La ficha se resuelve SIEMPRE por `usuario_id` de la sesión
 * (nunca por un id de la URL ni del cuerpo) y el rol y el estado de la cuenta se comprueban en la base, además del JWT:
 * un profesional al que le quitan el rol o lo desactivan pierde el acceso de inmediato, aunque su token siga vigente.
 */
@Injectable()
export class MiPerfilService {
  constructor(
    private readonly repo: ProfesionalesRepository,
    private readonly db: DatabaseService,
  ) {}

  /** La ficha propia; si el usuario tiene el rol y aún no tiene ficha, la crea vacía (es la única escritura de un GET). */
  async obtener(usuarioId: string): Promise<PerfilProfesionalDto> {
    await this.exigirProfesional(this.db, usuarioId);
    await this.repo.asegurarFicha(this.db, usuarioId);
    return this.leer(usuarioId);
  }

  /**
   * Reemplazo total de los campos editables. Una sola transacción con la cuenta y la ficha bloqueadas: si algo falla
   * (validación, municipio inexistente, id de servicio ajeno) no cambia nada. Devuelve la ficha re-leída de la base.
   */
  async guardar(usuarioId: string, dto: CambiosPerfilDto): Promise<PerfilProfesionalDto> {
    const ficha = normalizarFicha(dto);
    await this.db.transaccion(async (tx) => {
      await this.exigirProfesional(tx, usuarioId, true);
      await this.repo.asegurarFicha(tx, usuarioId);
      const propia = await this.repo.bloquearPropia(tx, usuarioId);
      if (!propia) throw Errores.sinPermiso();

      const errores = validarFicha(ficha);

      const ids = [ficha.municipioId, ...ficha.municipiosAtencionIds].filter(esUuid);
      const existentes = await this.repo.municipiosExistentes(ids, tx);
      if (esUuid(ficha.municipioId) && !existentes.has(ficha.municipioId))
        errores['municipioId'] = 'Ese municipio no existe';
      ficha.municipiosAtencionIds.forEach((id, i) => {
        if (esUuid(id) && !existentes.has(id)) errores[`municipiosAtencionIds.${i}`] = 'Ese municipio no existe';
      });

      const idsServicios = ficha.servicios.map((s) => s.id).filter((id): id is string => !!id && esUuid(id));
      const ajenos = await this.repo.serviciosAjenos(tx, propia.id, idsServicios);
      ficha.servicios.forEach((s, i) => {
        if (s.id && ajenos.has(s.id)) errores[`servicios.${i}.id`] = 'Identificador no válido';
      });

      if (Object.keys(errores).length) throw ErroresProfesionales.validacion(errores);
      await this.exigirCupoDeServicios(tx, usuarioId, ficha.servicios.length);
      await this.repo.guardarFicha(tx, propia.id, ficha, conIdsDeServicio(ficha.servicios));
    });
    return this.leer(usuarioId);
  }

  /**
   * Límite de publicaciones de la membresía (contrato de membresías, R7): los servicios que llegan pasan a ser TODOS los
   * activos (los que no llegan se dan de baja). Se rechaza solo si superan el límite Y son más de los que ya tenía activos:
   * bajar de plan no desactiva nada, solo impide agregar más. Sin membresía vigente no se restringe.
   */
  private async exigirCupoDeServicios(tx: Consulta, usuarioId: string, nuevos: number): Promise<void> {
    const { publicaciones } = await limitesDe(tx, usuarioId);
    if (publicaciones === null || nuevos <= publicaciones) return;
    if (nuevos > (await publicacionesActivas(tx, usuarioId, 'profesional'))) {
      throw ErroresMembresia.limitePublicaciones(publicaciones);
    }
  }

  private async leer(usuarioId: string): Promise<PerfilProfesionalDto> {
    const perfil = await this.repo.perfilDe(usuarioId);
    if (!perfil) throw ErroresProfesionales.sinPermiso();
    return perfil;
  }

  /** `USUARIO_INACTIVO` si la cuenta está desactivada y `SIN_PERMISO` si ya no tiene el rol `profesional` en la base. */
  private async exigirProfesional(ejecutor: Consulta, usuarioId: string, bloquear = false): Promise<void> {
    const cuenta = await this.repo.cuenta(usuarioId, ejecutor, bloquear);
    if (!cuenta) throw Errores.noAutenticado();
    if (!cuenta.activo) throw Errores.usuarioInactivo();
    if (!cuenta.esProfesional) throw ErroresProfesionales.sinPermiso();
  }
}
