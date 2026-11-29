import { Module } from '@nestjs/common';
import { CatalogoTiendaController } from './catalogo-tienda.controller.js';
import { CatalogoTiendaRepository } from './catalogo-tienda.repository.js';
import { CatalogoTiendaService } from './catalogo-tienda.service.js';
import { MiTiendaController } from './mi-tienda.controller.js';
import { PerfilTiendaRepository } from './perfil-tienda.repository.js';
import { PerfilTiendaService } from './perfil-tienda.service.js';
import { ProductosTiendaRepository } from './productos-tienda.repository.js';
import { ProductosTiendaService } from './productos-tienda.service.js';
import { ResumenTiendaRepository } from './resumen-tienda.repository.js';
import { ResumenTiendaService } from './resumen-tienda.service.js';

/** Panel del aliado vendedor (`/mi-tienda/*`): resumen, productos, inventario, perfil y catálogo propio de SU tienda. */
@Module({
  controllers: [MiTiendaController, CatalogoTiendaController],
  providers: [
    CatalogoTiendaRepository,
    CatalogoTiendaService,
    ResumenTiendaRepository,
    ResumenTiendaService,
    ProductosTiendaRepository,
    ProductosTiendaService,
    PerfilTiendaRepository,
    PerfilTiendaService,
  ],
})
export class MiTiendaModule {}
