import { Module } from '@nestjs/common';
import { ComisionesModule } from '../comisiones/comisiones.module.js';
import { ProfesionalesModule } from '../profesionales/profesionales.module.js';
import { AdminController } from './admin.controller.js';
import { AliadosAdminRepository } from './aliados-admin.repository.js';
import { AliadosAdminService } from './aliados-admin.service.js';
import { OperacionesAdminRepository } from './operaciones-admin.repository.js';
import { OperacionesAdminService } from './operaciones-admin.service.js';
import { ProfesionalesAdminRepository } from './profesionales-admin.repository.js';
import { ProfesionalesAdminService } from './profesionales-admin.service.js';
import { ReportesAdminRepository } from './reportes-admin.repository.js';
import { ReportesAdminService } from './reportes-admin.service.js';
import { UsuariosAdminRepository } from './usuarios-admin.repository.js';
import { UsuariosAdminService } from './usuarios-admin.service.js';

/** Administración (`/admin/*`). Las comisiones y liquidaciones las gobierna `ComisionesModule`; aquí solo se exponen. */
@Module({
  imports: [ComisionesModule, ProfesionalesModule],
  controllers: [AdminController],
  providers: [
    UsuariosAdminRepository,
    UsuariosAdminService,
    AliadosAdminRepository,
    AliadosAdminService,
    ProfesionalesAdminRepository,
    ProfesionalesAdminService,
    OperacionesAdminRepository,
    OperacionesAdminService,
    ReportesAdminRepository,
    ReportesAdminService,
  ],
})
export class AdminModule {}
