import { Module } from '@nestjs/common';
import { ComisionesController } from './comisiones.controller.js';
import { ComisionesRepository } from './comisiones.repository.js';
import { ComisionesService } from './comisiones.service.js';
import { ReglasComisionRepository } from './reglas-comision.repository.js';
import { ReglasComisionService } from './reglas-comision.service.js';

@Module({
  controllers: [ComisionesController],
  providers: [ComisionesRepository, ComisionesService, ReglasComisionRepository, ReglasComisionService],
  // El módulo de administración usa estos servicios para pagar liquidaciones y configurar las reglas.
  exports: [ComisionesService, ReglasComisionService],
})
export class ComisionesModule {}
