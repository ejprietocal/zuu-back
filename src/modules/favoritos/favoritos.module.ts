import { Module } from '@nestjs/common';
import { FavoritosController } from './favoritos.controller.js';
import { FavoritosRepository } from './favoritos.repository.js';
import { FavoritosService } from './favoritos.service.js';

@Module({
  controllers: [FavoritosController],
  providers: [FavoritosRepository, FavoritosService],
})
export class FavoritosModule {}
