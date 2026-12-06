import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { FiltroExcepciones } from './common/filters/excepciones.filter.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';
import { validarEntorno, type Entorno } from './config/entorno.js';
import { DatabaseModule } from './database/database.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AliadosModule } from './modules/aliados/aliados.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogoModule } from './modules/catalogo/catalogo.module.js';
import { CotizacionesModule } from './modules/cotizaciones/cotizaciones.module.js';
import { ExperienciasModule } from './modules/experiencias/experiencias.module.js';
import { FavoritosModule } from './modules/favoritos/favoritos.module.js';
import { MembresiasModule } from './modules/membresias/membresias.module.js';
import { MiTiendaModule } from './modules/mi-tienda/mi-tienda.module.js';
import { PedidosModule } from './modules/pedidos/pedidos.module.js';
import { PortadaModule } from './modules/portada/portada.module.js';
import { ProfesionalesModule } from './modules/profesionales/profesionales.module.js';
import { ProductosModule } from './modules/productos/productos.module.js';
import { SaludModule } from './modules/salud/salud.module.js';
import { TransporteModule } from './modules/transporte/transporte.module.js';
import { UsuariosModule } from './modules/usuarios/usuarios.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Entorno, true>) => [
        { name: 'default', ttl: 60_000, limit: config.get('THROTTLE_GENERAL_LIMIT', { infer: true }) },
      ],
    }),
    DatabaseModule,
    CatalogoModule,
    UsuariosModule,
    AuthModule,
    AliadosModule,
    ProductosModule,
    PedidosModule,
    CotizacionesModule,
    FavoritosModule,
    MiTiendaModule,
    ProfesionalesModule,
    ExperienciasModule,
    MembresiasModule,
    TransporteModule,
    PortadaModule,
    AdminModule,
    SaludModule,
  ],
  providers: [
    // El orden importa: límite de peticiones → identidad (JWT) → roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
    { provide: APP_FILTER, useClass: FiltroExcepciones },
  ],
})
export class AppModule {}
