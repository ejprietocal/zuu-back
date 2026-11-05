import { Module } from '@nestjs/common';
import { CatalogoController } from './catalogo.controller.js';
import { CatalogoRepository } from './catalogo.repository.js';

@Module({
  controllers: [CatalogoController],
  providers: [CatalogoRepository],
  exports: [CatalogoRepository],
})
export class CatalogoModule {}
