import { Module } from '@nestjs/common';
import { MiTiendaController } from './mi-tienda.controller.js';

@Module({ controllers: [MiTiendaController] })
export class MiTiendaModule {}
