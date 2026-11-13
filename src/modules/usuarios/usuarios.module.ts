import { Module } from '@nestjs/common';
import { AliadosModule } from '../aliados/aliados.module.js';
import { ExperienciasModule } from '../experiencias/experiencias.module.js';
import { UsuariosRepository } from './usuarios.repository.js';
import { UsuariosService } from './usuarios.service.js';

/** Servicios de usuarios (sin endpoints propios): los consumen `auth` y, más adelante, `admin`. */
@Module({
  imports: [AliadosModule, ExperienciasModule],
  providers: [UsuariosRepository, UsuariosService],
  exports: [UsuariosService],
})
export class UsuariosModule {}
