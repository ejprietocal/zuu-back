import { Injectable } from '@nestjs/common';
import { limitesDe, publicacionesActivas, type RolConMembresia } from '../../common/membresias/limites.js';
import { Errores } from '../../common/exceptions/api-error.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import { MOTIVO_RETIRADA, ROLES_CON_MEMBRESIA } from './domain/vocabularios.js';
import { normalizarMensaje, validarMensajeSolicitud } from './domain/acciones.js';
import { aMembresia, aPago, aPlan } from './domain/mapeo.js';
import { estadoEfectivo, hoyEnBogota } from './domain/vigencia.js';
import type { SolicitarMembresiaDto } from './dto/membresias.dto.js';
import type { MembresiaDto, MiMembresiaDto, PlanMembresiaDto } from './dto/membresias-respuestas.dto.js';
import { ErroresMembresias } from './membresias.errores.js';
import { MembresiasRepository } from './membresias.repository.js';

const esViolacionUnica = (e: unknown, restriccion: string): boolean =>
  (e as { code?: string }).code === '23505' && (e as { constraint?: string }).constraint === restriccion;

/**
 * Membresías para el público y para cada usuario con oferta (`/membresias/*`). El rol y el estado de la cuenta se comprueban
 * en la base, además del JWT: a quien le quitan el rol o lo desactivan pierde el acceso de inmediato aunque su token siga
 * vigente. Contrato: docs/contrato-membresias.md (P1, U1–U3).
 */
@Injectable()
export class MembresiasService {
  constructor(
    private readonly repo: MembresiasRepository,
    private readonly db: DatabaseService,
  ) {}

  /** `USUARIO_INACTIVO` si la cuenta está desactivada y `SIN_PERMISO` si ya no tiene uno de los 4 roles con oferta. */
  private async exigirCuenta(ejecutor: Consulta, usuarioId: string): Promise<{ rol: RolConMembresia }> {
    const cuenta = await this.repo.cuenta(usuarioId, ejecutor);
    if (!cuenta) throw Errores.noAutenticado();
    if (!cuenta.activo) throw Errores.usuarioInactivo();
    const rol = ROLES_CON_MEMBRESIA.find((r) => r === cuenta.rol);
    if (!rol) throw ErroresMembresias.sinPermiso();
    return { rol };
  }

  // ───────────── P1 · planes públicos ─────────────

  async planes(rol?: RolConMembresia): Promise<PlanMembresiaDto[]> {
    return (await this.repo.planesPublicos(rol)).map(aPlan);
  }

  // ───────────── U1 · mi membresía ─────────────

  async mia(usuarioId: string): Promise<MiMembresiaDto> {
    const { rol } = await this.exigirCuenta(this.db, usuarioId);
    const hoy = hoyEnBogota();
    const [config, abiertas, pagos, visible, limites, usadas] = await Promise.all([
      this.repo.config(),
      this.repo.membresiasAbiertasDe(usuarioId),
      this.repo.pagosDeUsuario(usuarioId),
      this.repo.expone(usuarioId),
      limitesDe(this.db, usuarioId),
      publicacionesActivas(this.db, usuarioId, rol),
    ]);
    const vigente = abiertas.find((m) => m.estado === 'activa');
    const solicitud = abiertas.find((m) => m.estado === 'solicitada');
    return {
      rol,
      exigirMembresia: config.exigirMembresia,
      visible,
      vigente: vigente ? aMembresia(vigente, hoy) : null,
      solicitud: solicitud ? aMembresia(solicitud, hoy) : null,
      pagos: pagos.map(aPago),
      uso: {
        publicaciones: { usadas, limite: limites.publicaciones },
        fotos: { limite: limites.fotos },
        video: limites.video,
      },
    };
  }

  // ───────────── U2 · solicitar ─────────────

  async solicitar(usuarioId: string, dto: SolicitarMembresiaDto): Promise<MembresiaDto> {
    const mensaje = normalizarMensaje(dto.mensaje);
    const errores = validarMensajeSolicitud(mensaje);
    if (Object.keys(errores).length) throw ErroresMembresias.validacion(errores);

    const hoy = hoyEnBogota();
    try {
      return await this.db.transaccion(async (tx) => {
        const { rol } = await this.exigirCuenta(tx, usuarioId);
        await this.repo.bloquearUsuario(tx, usuarioId);

        const plan = await this.repo.plan(dto.planId, tx);
        if (!plan) throw ErroresMembresias.planNoEncontrado();
        if (!plan.activo || !plan.roles.includes(rol)) throw ErroresMembresias.planNoDisponible();

        const abiertas = await this.repo.membresiasAbiertasDe(usuarioId, tx);
        if (abiertas.some((m) => m.estado === 'solicitada')) throw ErroresMembresias.solicitudExistente();
        const activa = abiertas.find((m) => m.estado === 'activa');
        if (activa && activa.planId === plan.id && estadoEfectivo(activa.estado, activa.venceEn, hoy) === 'activa')
          throw ErroresMembresias.membresiaVigente();

        const id = await this.repo.insertarSolicitud(tx, usuarioId, plan.id, mensaje);
        const fila = await this.repo.membresia(id, tx);
        return aMembresia(fila as NonNullable<typeof fila>, hoy);
      });
    } catch (e) {
      // Dos solicitudes simultáneas del mismo usuario: gana la primera, la otra recibe el mismo error que la secuencial.
      if (esViolacionUnica(e, 'membresias_una_solicitada_uk')) throw ErroresMembresias.solicitudExistente();
      throw e;
    }
  }

  // ───────────── U3 · retirar la solicitud ─────────────

  async retirarSolicitud(usuarioId: string): Promise<void> {
    await this.db.transaccion(async (tx) => {
      await this.exigirCuenta(tx, usuarioId);
      await this.repo.bloquearUsuario(tx, usuarioId);
      const cerrada = await this.repo.cerrarSolicitudAbierta(tx, usuarioId, MOTIVO_RETIRADA);
      if (!cerrada) throw ErroresMembresias.sinSolicitud();
    });
  }
}
