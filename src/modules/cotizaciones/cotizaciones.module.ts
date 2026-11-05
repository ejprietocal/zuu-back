import { Module } from '@nestjs/common';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { CotizacionesController } from './cotizaciones.controller.js';
import { CotizacionesRepository } from './cotizaciones.repository.js';
import { CotizacionesService } from './cotizaciones.service.js';

@Module({
  imports: [PedidosModule],
  controllers: [CotizacionesController],
  providers: [CotizacionesRepository, CotizacionesService],
})
export class CotizacionesModule {}
