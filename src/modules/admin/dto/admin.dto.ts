import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { BooleanoQuery } from '../../../common/decorators/booleano-query.decorator.js';
import { PorPaginaMax } from '../../../common/decorators/por-pagina-max.decorator.js';
import { PaginacionDto } from '../../../common/dto/paginacion.dto.js';
import {
  ESTADOS_ALIADO,
  ESTADOS_FICHA,
  ESTADOS_PEDIDO,
  type EstadoAliado,
  type EstadoFichaProfesional,
  type EstadoPedido,
} from '../../../common/types/dominio.js';
import { ROLES, type Rol } from '../../../common/types/rol.js';

/** Quién hizo el cambio en la bitácora: un rol de usuario o el propio sistema. */
export const ACTORES_OPERACION = [...ROLES, 'sistema'] as const;
export type ActorOperacion = (typeof ACTORES_OPERACION)[number];

export class FiltroUsuariosAdminDto extends PaginacionDto {
  /** La pantalla de usuarios carga todos de una vez y filtra en el navegador. */
  @PorPaginaMax(500)
  override perPage?: number = undefined;

  @ApiPropertyOptional({ description: 'Busca en nombre, correo, teléfono, finca, tienda y municipio (tolera tildes).' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;

  @ApiPropertyOptional({ enum: ROLES })
  @IsOptional()
  @IsIn(ROLES, { message: 'Rol no permitido' })
  rol?: Rol;

  @ApiPropertyOptional({ description: 'Solo activos (`true`) o solo desactivados (`false`).' })
  @BooleanoQuery()
  activo?: boolean;
}

/** Cuerpo de `PATCH /admin/usuarios/:id`. Al menos uno de los dos campos. */
export class CambioUsuarioDto {
  @ApiPropertyOptional({ description: 'Activa o desactiva al usuario (no puede entrar si está desactivado).' })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo?: boolean;

  @ApiPropertyOptional({
    enum: ROLES,
    description:
      'Nuevo rol (reemplaza al actual: cada usuario tiene uno). Pasar a `vendedor` exige que ya tenga tienda.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  rol?: string;
}

export class FiltroAdminAliadosDto extends PaginacionDto {
  @ApiPropertyOptional({ enum: ESTADOS_ALIADO })
  @IsOptional()
  @IsIn(ESTADOS_ALIADO, { message: 'Estado no permitido' })
  estado?: EstadoAliado;

  @ApiPropertyOptional({ description: 'Busca en nombre, dueño, municipio, departamento y correo (tolera tildes).' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;
}

export class SuspenderAliadoDto {
  @ApiPropertyOptional({
    minLength: 5,
    maxLength: 500,
    description: 'Motivo de la suspensión (obligatorio, mínimo 5 caracteres). Queda registrado.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(500, { message: 'Máximo 500 caracteres' })
  motivo?: string;
}

export class FiltroOperacionesDto extends PaginacionDto {
  /** La exportación a CSV pide toda la bitácora filtrada en una sola consulta. */
  @PorPaginaMax(10_000)
  override perPage?: number = undefined;

  @ApiPropertyOptional({ enum: ESTADOS_PEDIDO, description: 'Estado al que pasó el pedido en el evento.' })
  @IsOptional()
  @IsIn(ESTADOS_PEDIDO, { message: 'Estado no permitido' })
  estado?: EstadoPedido;

  @ApiPropertyOptional({ format: 'uuid', description: 'UUID de la tienda dueña del pedido.' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un identificador válido' })
  aliadoId?: string;

  @ApiPropertyOptional({ enum: ACTORES_OPERACION, description: 'Quién hizo el cambio: un rol o `sistema`.' })
  @IsOptional()
  @IsIn(ACTORES_OPERACION, { message: 'Actor no permitido' })
  actorRol?: ActorOperacion;

  @ApiPropertyOptional({ example: '2026-10-01', description: 'Día `YYYY-MM-DD` (hora de Colombia), inclusivo.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10, { message: 'Usa el formato AAAA-MM-DD' })
  desde?: string;

  @ApiPropertyOptional({ example: '2026-10-31', description: 'Día `YYYY-MM-DD` (hora de Colombia), inclusivo.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(10, { message: 'Usa el formato AAAA-MM-DD' })
  hasta?: string;

  @ApiPropertyOptional({ description: 'Código del pedido (búsqueda parcial).', example: 'ZA-2026-0002' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(60, { message: 'Máximo 60 caracteres' })
  q?: string;
}

export class FiltroReporteDto {
  @ApiPropertyOptional({
    example: '2026-09',
    description: 'Mes inicial `YYYY-MM` (inclusivo). Sin valor = desde el principio.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(7, { message: 'Usa el formato AAAA-MM' })
  desde?: string;

  @ApiPropertyOptional({ example: '2026-10', description: 'Mes final `YYYY-MM` (inclusivo). Sin valor = hasta hoy.' })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(7, { message: 'Usa el formato AAAA-MM' })
  hasta?: string;
}

export class FiltroAdminProfesionalesDto extends PaginacionDto {
  /** La pantalla carga todas las fichas de una vez y las separa en pestañas en el navegador. */
  @PorPaginaMax(500)
  override perPage?: number = undefined;

  @ApiPropertyOptional({ enum: ESTADOS_FICHA, description: 'Estado derivado de la ficha.' })
  @IsOptional()
  @IsIn(ESTADOS_FICHA, { message: 'Estado no permitido' })
  estado?: EstadoFichaProfesional;

  @ApiPropertyOptional({ description: 'Solo verificadas (`true`) o solo sin verificar (`false`).' })
  @BooleanoQuery()
  verificado?: boolean;

  @ApiPropertyOptional({ description: 'Solo activas (`true`) o solo desactivadas (`false`) por el administrador.' })
  @BooleanoQuery()
  activo?: boolean;

  @ApiPropertyOptional({
    description: 'Busca en nombre, correo, teléfono, título, municipio, departamento y especialidad (tolera tildes).',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(100, { message: 'Máximo 100 caracteres' })
  q?: string;
}

/** Cuerpo de `PATCH /admin/profesionales/:id`. Al menos uno de los dos campos. */
export class CambioProfesionalAdminDto {
  @ApiPropertyOptional({
    description:
      '`true` verifica la ficha (exige ficha completa: `FICHA_INCOMPLETA`) y fija `verificadoEn`; `false` quita la verificación.',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  verificado?: boolean;

  @ApiPropertyOptional({
    description: '`false` desactiva la ficha (sale del directorio, no se borra nada); `true` la reactiva.',
  })
  @IsOptional()
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  activo?: boolean;
}
