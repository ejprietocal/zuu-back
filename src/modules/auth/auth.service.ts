import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Entorno } from '../../config/entorno.js';
import { CatalogoRepository } from '../catalogo/catalogo.repository.js';
import { Errores } from '../../common/exceptions/api-error.js';
import type { PayloadAcceso, PayloadRefresco } from '../../common/types/usuario-autenticado.js';
import type { UsuarioDto } from '../usuarios/dto/usuario.dto.js';
import { UsuariosService } from '../usuarios/usuarios.service.js';
import { ErroresPerfil } from './auth.errores.js';
import type { ActualizarPerfilDto, LoginDto, MensajeDto, RegistroDto, SesionDto } from './dto/auth.dto.js';
import { PerfilRepository, type CambiosPerfil } from './perfil.repository.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Entorno, true>,
    private readonly perfil: PerfilRepository,
    private readonly catalogo: CatalogoRepository,
  ) {}

  async login(dto: LoginDto): Promise<SesionDto> {
    return this.emitirSesion(await this.usuarios.autenticar(dto.email, dto.password));
  }

  async registrar(dto: RegistroDto): Promise<SesionDto> {
    return this.emitirSesion(await this.usuarios.registrar(dto));
  }

  /** Cambia un refresh token válido por una sesión nueva. Revalida que el usuario siga activo. */
  async refrescar(refreshToken: string): Promise<SesionDto> {
    let payload: PayloadRefresco;
    try {
      payload = await this.jwt.verifyAsync<PayloadRefresco>(refreshToken, {
        secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
      });
    } catch {
      throw Errores.sesionExpirada();
    }
    if (payload.typ !== 'refresh') throw Errores.sesionExpirada();
    const usuario = await this.usuarios.buscarPorId(payload.sub);
    if (!usuario?.activo) throw Errores.sesionExpirada();
    return this.emitirSesion(usuario);
  }

  async me(usuarioId: string): Promise<UsuarioDto> {
    const usuario = await this.usuarios.buscarPorId(usuarioId);
    if (!usuario?.activo) throw Errores.noAutenticado();
    return usuario;
  }

  /**
   * Edita nombre, teléfono, finca y municipio del propio usuario (lo que no se envía no cambia) y devuelve el usuario
   * actualizado. El nombre del JWT en uso se renueva con el siguiente login o refresh.
   */
  async actualizarPerfil(usuarioId: string, dto: ActualizarPerfilDto): Promise<UsuarioDto> {
    // `IsOptional` deja pasar también `null`: se trata igual que un campo ausente.
    const cambios: CambiosPerfil = {};
    if (dto.nombre != null) {
      cambios.nombre = dto.nombre.trim();
      if (cambios.nombre.length < 3) throw ErroresPerfil.nombreInvalido();
    }
    if (dto.telefono != null) cambios.telefono = dto.telefono.trim();
    if (dto.finca != null) cambios.finca = dto.finca.trim();
    if (dto.municipioId != null) {
      if (!(await this.catalogo.existeMunicipio(dto.municipioId))) throw ErroresPerfil.municipioInvalido();
      cambios.municipioId = dto.municipioId;
    }
    // Verifica la sesión antes de escribir (un usuario desactivado no edita su perfil).
    await this.me(usuarioId);
    if (Object.keys(cambios).length) await this.perfil.actualizar(usuarioId, cambios);
    return this.me(usuarioId);
  }

  /** Siempre responde igual, exista o no el correo (no revela quién está registrado). El envío real queda pendiente. */
  recuperarClave(): MensajeDto {
    return { mensaje: 'Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña.' };
  }

  private async emitirSesion(usuario: UsuarioDto): Promise<SesionDto> {
    const expiraEn = this.config.get('JWT_ACCESS_TTL', { infer: true });
    const acceso: PayloadAcceso = {
      sub: usuario.id,
      typ: 'access',
      nombre: usuario.nombre,
      roles: usuario.roles,
      ...(usuario.aliadoId ? { aliadoId: usuario.aliadoId } : {}),
    };
    const refresco: PayloadRefresco = { sub: usuario.id, typ: 'refresh' };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(
        { ...acceso },
        { secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }), expiresIn: expiraEn },
      ),
      this.jwt.signAsync(
        { ...refresco },
        {
          secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }),
          expiresIn: this.config.get('JWT_REFRESH_TTL', { infer: true }),
        },
      ),
    ]);
    return { accessToken, refreshToken, expiraEn, usuario };
  }
}
