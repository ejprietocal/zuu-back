import { Module } from '@nestjs/common';
import { FavoritosController } from './favoritos.controller.js';

@Module({ controllers: [FavoritosController] })
export class FavoritosModule {}
