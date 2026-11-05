import { Module } from '@nestjs/common';
import { MiTiendaController } from './mi-tienda.controller.js';
import { PerfilTiendaRepository } from './perfil-tienda.repository.js';
import { PerfilTiendaService } from './perfil-tienda.service.js';
import { ProductosTiendaRepository } from './productos-tienda.repository.js';
import { ProductosTiendaService } from './productos-tienda.service.js';
import { ResumenTiendaRepository } from './resumen-tienda.repository.js';
import { ResumenTiendaService } from './resumen-tienda.service.js';

/** Panel del aliado vendedor (`/mi-tienda/*`): resumen, productos, inventario y perfil de SU tienda. */
@Module({
  controllers: [MiTiendaController],
  providers: [
    ResumenTiendaRepository,
    ResumenTiendaService,
    ProductosTiendaRepository,
    ProductosTiendaService,
    PerfilTiendaRepository,
    PerfilTiendaService,
  ],
})
export class MiTiendaModule {}
