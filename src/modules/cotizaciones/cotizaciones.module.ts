import { Module } from '@nestjs/common';
import { CotizacionesController } from './cotizaciones.controller.js';

@Module({ controllers: [CotizacionesController] })
export class CotizacionesModule {}
