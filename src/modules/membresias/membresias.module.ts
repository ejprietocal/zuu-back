import { Module } from '@nestjs/common';
import { GestionMembresiasService } from './gestion-membresias.service.js';
import { MembresiasPublicoController } from './membresias-publico.controller.js';
import { MembresiasRepository } from './membresias.repository.js';
import { MembresiasService } from './membresias.service.js';
import { MiMembresiaController } from './mi-membresia.controller.js';

/**
 * Membresías: el único ingreso de Zu-Agroo (no hay comisión por pedido). Planes públicos (`/membresias/planes`) y «Mi
 * membresía» de cada usuario con oferta (`/membresias/*`). La administración (`/admin/membresias/*`, ingresos y resumen)
 * vive en `AdminModule`, que importa este módulo para reutilizar `GestionMembresiasService`. La visibilidad, la prioridad
 * y la insignia las aplican los demás módulos con las funciones SQL de la migración 0005, y los límites con
 * `common/membresias/limites.ts`. Contrato: docs/contrato-membresias.md.
 */
@Module({
  controllers: [MembresiasPublicoController, MiMembresiaController],
  providers: [MembresiasRepository, MembresiasService, GestionMembresiasService],
  exports: [MembresiasRepository, GestionMembresiasService],
})
export class MembresiasModule {}
