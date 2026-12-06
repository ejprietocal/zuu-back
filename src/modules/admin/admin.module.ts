import { Module } from '@nestjs/common';
import { ExperienciasModule } from '../experiencias/experiencias.module.js';
import { MembresiasModule } from '../membresias/membresias.module.js';
import { ProfesionalesModule } from '../profesionales/profesionales.module.js';
import { AdminController } from './admin.controller.js';
import { AliadosAdminRepository } from './aliados-admin.repository.js';
import { AliadosAdminService } from './aliados-admin.service.js';
import { CategoriasAdminController } from './categorias-admin.controller.js';
import { CategoriasAdminRepository } from './categorias-admin.repository.js';
import { CategoriasAdminService } from './categorias-admin.service.js';
import { ExperienciasAdminController } from './experiencias-admin.controller.js';
import { ExperienciasAdminService } from './experiencias-admin.service.js';
import { MembresiasAdminController, MembresiasReporteAdminController } from './membresias-admin.controller.js';
import { OperacionesAdminRepository } from './operaciones-admin.repository.js';
import { OperacionesAdminService } from './operaciones-admin.service.js';
import { ProfesionalesAdminRepository } from './profesionales-admin.repository.js';
import { ProfesionalesAdminService } from './profesionales-admin.service.js';
import { ReportesAdminRepository } from './reportes-admin.repository.js';
import { ReportesAdminService } from './reportes-admin.service.js';
import { UsuariosAdminRepository } from './usuarios-admin.repository.js';
import { UsuariosAdminService } from './usuarios-admin.service.js';

/**
 * Administración (`/admin/*`): panel general, usuarios, tiendas, profesionales, experiencias, membresías, fotos de las
 * categorías, bitácora y reportes.
 */
@Module({
  imports: [ProfesionalesModule, ExperienciasModule, MembresiasModule],
  controllers: [
    AdminController,
    ExperienciasAdminController,
    MembresiasAdminController,
    MembresiasReporteAdminController,
    CategoriasAdminController,
  ],
  providers: [
    UsuariosAdminRepository,
    UsuariosAdminService,
    AliadosAdminRepository,
    AliadosAdminService,
    ProfesionalesAdminRepository,
    ProfesionalesAdminService,
    ExperienciasAdminService,
    OperacionesAdminRepository,
    OperacionesAdminService,
    ReportesAdminRepository,
    ReportesAdminService,
    CategoriasAdminRepository,
    CategoriasAdminService,
  ],
})
export class AdminModule {}
