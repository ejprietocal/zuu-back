import { Module } from '@nestjs/common';
import { CodigosRepository } from './codigos.repository.js';
import { PedidosController } from './pedidos.controller.js';
import { PedidosCreacionRepository } from './pedidos-creacion.repository.js';
import { PedidosRepository } from './pedidos.repository.js';
import { PedidosService } from './pedidos.service.js';

@Module({
  controllers: [PedidosController],
  providers: [PedidosRepository, PedidosCreacionRepository, CodigosRepository, PedidosService],
  exports: [PedidosService, CodigosRepository],
})
export class PedidosModule {}
