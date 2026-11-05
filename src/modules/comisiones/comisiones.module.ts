import { Module } from '@nestjs/common';
import { ComisionesController } from './comisiones.controller.js';
import { ComisionesRepository } from './comisiones.repository.js';
import { ComisionesService } from './comisiones.service.js';

@Module({
  controllers: [ComisionesController],
  providers: [ComisionesRepository, ComisionesService],
  exports: [ComisionesService],
})
export class ComisionesModule {}
