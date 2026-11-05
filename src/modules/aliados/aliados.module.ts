import { Module } from '@nestjs/common';
import { ProductosModule } from '../productos/productos.module.js';
import { AliadosController } from './aliados.controller.js';
import { AliadosRepository } from './aliados.repository.js';
import { AliadosService } from './aliados.service.js';

@Module({
  imports: [ProductosModule],
  controllers: [AliadosController],
  providers: [AliadosRepository, AliadosService],
  exports: [AliadosRepository],
})
export class AliadosModule {}
