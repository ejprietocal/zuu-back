import { Module } from '@nestjs/common';
import { ComisionesModule } from '../comisiones/comisiones.module.js';
import { AdminController } from './admin.controller.js';
import { AliadosAdminRepository } from './aliados-admin.repository.js';
import { AliadosAdminService } from './aliados-admin.service.js';
import { OperacionesAdminRepository } from './operaciones-admin.repository.js';
import { OperacionesAdminService } from './operaciones-admin.service.js';
import { ReportesAdminRepository } from './reportes-admin.repository.js';
import { ReportesAdminService } from './reportes-admin.service.js';
import { UsuariosAdminRepository } from './usuarios-admin.repository.js';
import { UsuariosAdminService } from './usuarios-admin.service.js';

/** Administración (`/admin/*`). Las comisiones y liquidaciones las gobierna `ComisionesModule`; aquí solo se exponen. */
@Module({
  imports: [ComisionesModule],
  controllers: [AdminController],
  providers: [
    UsuariosAdminRepository,
    UsuariosAdminService,
    AliadosAdminRepository,
    AliadosAdminService,
    OperacionesAdminRepository,
    OperacionesAdminService,
    ReportesAdminRepository,
    ReportesAdminService,
  ],
})
export class AdminModule {}
