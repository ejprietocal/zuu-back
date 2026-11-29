import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { ProductosController } from './productos.controller.js';
import { ProductosRepository } from './productos.repository.js';
import { ProductosService } from './productos.service.js';
import { SugerenciasController } from './sugerencias.controller.js';
import { SugerenciasRepository } from './sugerencias.repository.js';

@Module({
  imports: [CatalogoModule],
  controllers: [ProductosController, SugerenciasController],
  providers: [ProductosRepository, ProductosService, SugerenciasRepository],
  exports: [ProductosService],
})
export class ProductosModule {}
