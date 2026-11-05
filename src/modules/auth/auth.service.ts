import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Entorno } from '../../config/entorno.js';
import { Errores } from '../../common/exceptions/api-error.js';
import type { PayloadAcceso, PayloadRefresco } from '../../common/types/usuario-autenticado.js';
import type { UsuarioDto } from '../usuarios/dto/usuario.dto.js';
import { UsuariosService } from '../usuarios/usuarios.service.js';
import type { LoginDto, MensajeDto, RegistroDto, SesionDto } from './dto/auth.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Entorno, true>,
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
