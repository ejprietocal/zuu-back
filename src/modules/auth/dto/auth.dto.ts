import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { UsuarioDto } from '../../usuarios/dto/usuario.dto.js';
import { MAX_CLAVE, MAX_EMAIL, MAX_NOMBRE, MIN_CLAVE } from '../../usuarios/reglas-cuenta.js';

export class LoginDto {
  @ApiProperty({ description: 'Correo del usuario.', example: 'admin@demo.zuagroo.test' })
  @IsEmail({}, { message: 'Correo no válido' })
  @MaxLength(254, { message: 'Máximo 254 caracteres' })
  email: string;

  @ApiProperty({ description: 'Contraseña.', example: 'demo1234' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Obligatorio' })
  @MaxLength(128, { message: 'Máximo 128 caracteres' })
  password: string;
}

export class RegistroDto {
  @ApiProperty({ example: 'Carlos Muñoz' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Obligatorio' })
  @MaxLength(MAX_NOMBRE, { message: `Máximo ${MAX_NOMBRE} caracteres` })
  nombre: string;

  @ApiProperty({ example: 'carlos@correo.test' })
  @IsEmail({}, { message: 'Correo no válido' })
  @MaxLength(MAX_EMAIL, { message: `Máximo ${MAX_EMAIL} caracteres` })
  email: string;

  @ApiProperty({ example: '+57 300 555 0100' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(30, { message: 'Máximo 30 caracteres' })
  telefono: string;

  @ApiProperty({ description: `Mínimo ${MIN_CLAVE} caracteres.`, minLength: MIN_CLAVE, example: 'una-clave-segura' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(MAX_CLAVE, { message: `Máximo ${MAX_CLAVE} caracteres` })
  password: string;

  @ApiProperty({
    enum: ['comprador', 'vendedor', 'anfitrion', 'transportador'],
    description:
      'Un vendedor crea además su tienda y un anfitrión de experiencias su establecimiento, ambos pendientes de aprobación. ' +
      'Un transportador recibe su perfil de transporte (vacío) al abrir su panel por primera vez.',
  })
  @IsIn(['comprador', 'vendedor', 'anfitrion', 'transportador'], {
    message: 'Debe ser comprador, vendedor, anfitrion o transportador',
  })
  rol: 'comprador' | 'vendedor' | 'anfitrion' | 'transportador';

  @ApiProperty({ description: 'Municipio de la finca o de la tienda.', format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipioId: string;

  @ApiPropertyOptional({
    description: 'Comprador: nombre de la finca. Vendedor: nombre de la tienda. Anfitrión: nombre del establecimiento.',
    example: 'Finca El Roble',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  finca?: string;
}

/** Datos editables del perfil (`CambioPerfil` del front). Lo que no se envía no cambia. */
export class ActualizarPerfilDto {
  @ApiPropertyOptional({ example: 'Carlos Muñoz', description: 'Mínimo 3 letras (si no: `NOMBRE_INVALIDO`).' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  nombre?: string;

  @ApiPropertyOptional({ example: '+57 300 555 0100' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(30, { message: 'Máximo 30 caracteres' })
  telefono?: string;

  @ApiPropertyOptional({ example: 'Finca El Roble', description: 'Vacío = quitar la finca.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(120, { message: 'Máximo 120 caracteres' })
  finca?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Debe existir (si no: `MUNICIPIO_INVALIDO`).' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  municipioId?: string;
}

export class RefreshDto {
  @ApiProperty({ description: 'Token de refresco recibido en el login.' })
  @IsString({ message: 'Debe ser texto' })
  @IsNotEmpty({ message: 'Obligatorio' })
  refreshToken: string;
}

export class RecuperarClaveDto {
  @ApiProperty({ example: 'carlos@correo.test' })
  @IsEmail({}, { message: 'Correo no válido' })
  @MaxLength(254, { message: 'Máximo 254 caracteres' })
  email: string;
}

export class SesionDto {
  /** JWT de acceso: se envía como `Authorization: Bearer <token>`. */
  accessToken: string;
  /** JWT de refresco: se cambia por una sesión nueva en `POST /auth/refresh`. */
  refreshToken: string;
  /** Segundos de vigencia del `accessToken`. */
  expiraEn: number;
  usuario: UsuarioDto;
}

export class MensajeDto {
  mensaje: string;
}
