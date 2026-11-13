import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Publica } from '../../common/decorators/public.decorator.js';
import { UsuarioActual } from '../../common/decorators/usuario-actual.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import type { UsuarioAutenticado } from '../../common/types/usuario-autenticado.js';
import { UsuarioDto } from '../usuarios/dto/usuario.dto.js';
import { AuthService } from './auth.service.js';
import {
  ActualizarPerfilDto,
  LoginDto,
  MensajeDto,
  RecuperarClaveDto,
  RefreshDto,
  RegistroDto,
  SesionDto,
} from './dto/auth.dto.js';

/**
 * Límite estricto contra fuerza bruta: intentos por minuto y por IP en las rutas que reciben credenciales.
 * Se lee al atender cada petición (no al cargar el archivo) para respetar el `.env` ya cargado por ConfigModule.
 */
const LIMITE_CREDENCIALES = () => Number(process.env.THROTTLE_LOGIN_LIMIT ?? 10);

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Publica()
  @Throttle({ default: { limit: LIMITE_CREDENCIALES, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión', description: 'Devuelve el JWT de acceso, el de refresco y el usuario.' })
  @ApiOkResponse({ type: SesionDto })
  @ApiUnauthorizedResponse({ description: 'CREDENCIALES_INVALIDAS', type: ErrorApiDto })
  @ApiTooManyRequestsResponse({ description: 'DEMASIADAS_SOLICITUDES', type: ErrorApiDto })
  login(@Body() dto: LoginDto): Promise<SesionDto> {
    return this.auth.login(dto);
  }

  @Publica()
  @Throttle({ default: { limit: LIMITE_CREDENCIALES, ttl: 60_000 } })
  @Post('register')
  @ApiOperation({
    summary: 'Registrarse',
    description:
      'Crea una cuenta de comprador, de vendedor o de anfitrión de experiencias. El vendedor recibe además una tienda y el anfitrión un establecimiento, ambos en estado `pendiente` hasta que un administrador los apruebe.',
  })
  @ApiCreatedResponse({ type: SesionDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA o CLAVE_DEBIL', type: ErrorApiDto })
  @ApiConflictResponse({ description: 'EMAIL_EN_USO', type: ErrorApiDto })
  registrar(@Body() dto: RegistroDto): Promise<SesionDto> {
    return this.auth.registrar(dto);
  }

  @Publica()
  @Throttle({ default: { limit: LIMITE_CREDENCIALES, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renovar la sesión',
    description: 'Cambia un token de refresco válido por una sesión nueva.',
  })
  @ApiOkResponse({ type: SesionDto })
  @ApiUnauthorizedResponse({ description: 'SESION_EXPIRADA', type: ErrorApiDto })
  refrescar(@Body() dto: RefreshDto): Promise<SesionDto> {
    return this.auth.refrescar(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Usuario de la sesión', description: 'Datos actualizados del usuario dueño del token.' })
  @ApiOkResponse({ type: UsuarioDto })
  @ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
  me(@UsuarioActual() usuario: UsuarioAutenticado): Promise<UsuarioDto> {
    return this.auth.me(usuario.id);
  }

  @ApiBearerAuth()
  @Patch('me')
  @ApiOperation({
    summary: 'Actualizar mi perfil',
    description:
      'Edita nombre (mínimo 3 letras), teléfono, finca y municipio del usuario de la sesión. Lo que no se envía no cambia; ' +
      '`finca` vacía la quita. Devuelve el usuario actualizado.',
  })
  @ApiOkResponse({ type: UsuarioDto })
  @ApiBadRequestResponse({ description: 'VALIDACION_FALLIDA, NOMBRE_INVALIDO o MUNICIPIO_INVALIDO', type: ErrorApiDto })
  @ApiUnauthorizedResponse({ description: 'NO_AUTENTICADO o SESION_EXPIRADA', type: ErrorApiDto })
  actualizarPerfil(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() dto: ActualizarPerfilDto,
  ): Promise<UsuarioDto> {
    return this.auth.actualizarPerfil(usuario.id, dto);
  }

  @Publica()
  @Throttle({ default: { limit: LIMITE_CREDENCIALES, ttl: 60_000 } })
  @Post('recuperar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recuperar contraseña',
    description:
      'Siempre responde lo mismo, exista o no el correo. El envío del enlace por correo queda pendiente (no hay servicio de correo en esta fase).',
  })
  @ApiOkResponse({ type: MensajeDto })
  recuperar(@Body() _dto: RecuperarClaveDto): MensajeDto {
    return this.auth.recuperarClave();
  }
}
