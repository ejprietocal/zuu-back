import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CatalogoModule } from '../catalogo/catalogo.module.js';
import { UsuariosModule } from '../usuarios/usuarios.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PerfilRepository } from './perfil.repository.js';

/**
 * Los secretos no se fijan aquí: cada firma/verificación pasa el suyo (acceso y refresco usan secretos distintos).
 * Exporta `JwtModule` para que el guard global `JwtAuthGuard` (registrado en `AppModule`) pueda verificar tokens.
 */
@Module({
  imports: [JwtModule.register({}), UsuariosModule, CatalogoModule],
  controllers: [AuthController],
  providers: [AuthService, PerfilRepository],
  exports: [JwtModule],
})
export class AuthModule {}
