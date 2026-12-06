import { Module } from '@nestjs/common';
import { PortadaAdminController } from './portada-admin.controller.js';
import { PortadaAdminService } from './portada-admin.service.js';
import { PortadaPublicoController } from './portada-publico.controller.js';
import { PortadaRepository } from './portada.repository.js';
import { PortadaService } from './portada.service.js';

/**
 * Carrusel de la portada del marketplace (migración 0011): lectura pública (`/portada`, con la foto de fondo subida) y su
 * administración (`/admin/portada/*`: configuración, diapositivas, orden y fotos).
 */
@Module({
  controllers: [PortadaPublicoController, PortadaAdminController],
  providers: [PortadaRepository, PortadaService, PortadaAdminService],
})
export class PortadaModule {}
