import { Module } from '@nestjs/common';
import { GestionTransporteService } from './gestion-transporte.service.js';
import { PanelTransportadorController } from './panel-transportador.controller.js';
import { PanelTransportadorService } from './panel-transportador.service.js';
import { TransporteAdminController } from './transporte-admin.controller.js';
import { TransporteAdminService } from './transporte-admin.service.js';
import { TransportePublicoController } from './transporte-publico.controller.js';
import { TransportePublicoService } from './transporte-publico.service.js';
import { TransporteRepository } from './transporte.repository.js';

/**
 * Transporte y logística: directorio público y solicitudes de flete (`/transporte/transportadores/*`), panel del
 * transportador (`/transportador/*`) y su administración (`/admin/transporte/*`). Contrato: docs/contrato-transporte.md.
 */
@Module({
  controllers: [TransportePublicoController, PanelTransportadorController, TransporteAdminController],
  providers: [
    TransporteRepository,
    GestionTransporteService,
    TransportePublicoService,
    PanelTransportadorService,
    TransporteAdminService,
  ],
})
export class TransporteModule {}
