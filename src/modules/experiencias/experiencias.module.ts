import { Module } from '@nestjs/common';
import { AnfitrionController } from './anfitrion.controller.js';
import { AnfitrionService } from './anfitrion.service.js';
import { ExperienciasPublicoController } from './experiencias-publico.controller.js';
import { ExperienciasPublicoService } from './experiencias-publico.service.js';
import { ExperienciasRepository } from './experiencias.repository.js';
import { GestionExperienciasService } from './gestion-experiencias.service.js';

/**
 * Zu-Agroo Experiencias (agroturismo y turismo rural): catálogo y acciones públicas (`/experiencias/establecimientos/*`) y
 * panel del anfitrión (`/anfitrion/*`). La administración del admin (`/admin/experiencias/*`) vive en `AdminModule`, que
 * importa este módulo para reutilizar `ExperienciasRepository` y `GestionExperienciasService`; `UsuariosModule` lo importa
 * para crear el establecimiento al registrar un anfitrión. Contrato: docs/contrato-experiencias.md.
 */
@Module({
  controllers: [ExperienciasPublicoController, AnfitrionController],
  providers: [ExperienciasRepository, ExperienciasPublicoService, GestionExperienciasService, AnfitrionService],
  exports: [ExperienciasRepository, GestionExperienciasService],
})
export class ExperienciasModule {}
