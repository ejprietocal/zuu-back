import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsuariosModule } from '../usuarios/usuarios.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

/**
 * Los secretos no se fijan aquí: cada firma/verificación pasa el suyo (acceso y refresco usan secretos distintos).
 * Exporta `JwtModule` para que el guard global `JwtAuthGuard` (registrado en `AppModule`) pueda verificar tokens.
 */
@Module({
  imports: [JwtModule.register({}), UsuariosModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [JwtModule],
})
export class AuthModule {}
