import { Module } from '@nestjs/common';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { ProductosController } from './productos.controller.js';
import { ProductosRepository } from './productos.repository.js';
import { ProductosService } from './productos.service.js';

@Module({
  imports: [CatalogoModule],
  controllers: [ProductosController],
  providers: [ProductosRepository, ProductosService],
  exports: [ProductosService],
})
export class ProductosModule {}
