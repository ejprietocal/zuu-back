import { Module } from '@nestjs/common';
import { ContactosController } from './contactos.controller.js';
import { MiPerfilController } from './mi-perfil.controller.js';
import { MiPerfilService } from './mi-perfil.service.js';
import { ProfesionalesPublicoController } from './profesionales-publico.controller.js';
import { ProfesionalesRepository } from './profesionales.repository.js';
import { ProfesionalesService } from './profesionales.service.js';

/**
 * Profesionales del agro: directorio público (`GET /profesionales`), ficha propia (`/profesionales/mi-perfil`) y registro de
 * contactos (`POST /profesionales/:id/contactos`). La moderación del administrador vive en `AdminModule`, que importa este
 * módulo para reutilizar `ProfesionalesRepository`. El orden de `controllers` importa: `mi-perfil` antes que cualquier `:id`.
 */
@Module({
  controllers: [ProfesionalesPublicoController, MiPerfilController, ContactosController],
  providers: [ProfesionalesRepository, ProfesionalesService, MiPerfilService],
  exports: [ProfesionalesRepository],
})
export class ProfesionalesModule {}
