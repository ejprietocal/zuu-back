import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  CANALES_CONTACTO,
  DIAS_SEMANA,
  ESPECIALIDADES,
  MODALIDADES_ATENCION,
  UNIDADES_SERVICIO,
  type CanalContacto,
  type DiaSemana,
  type Especialidad,
  type ModalidadAtencion,
  type UnidadServicio,
} from '../../../common/types/dominio.js';

/*
 * DTO de entrada de profesionales. Forma definida por el contrato (docs/contrato-profesionales.md); el front la espeja en
 * `core/models/profesionales.ts`. Aquí solo se garantiza la FORMA (tipos, vocabularios y topes de tamaño que protegen al
 * servidor); las reglas de negocio con sus mensajes exactos (largos, rangos, hora fin > hora inicio…) las valida
 * `domain/ficha.ts`. Con `whitelist: true` TODO campo debe llevar al menos un decorador de class-validator o se descarta
 * en silencio: así se ignoran `verificado`, `activo`, `calificacion`, `estadoFicha`, etc. aunque el cliente los envíe.
 */

const vacioEsAusente = ({ value }: { value: unknown }): unknown => (value === '' ? undefined : value);
/** Quita los bytes NUL (U+0000), que PostgreSQL no acepta en un texto, y recorta los espacios. */
const recortarSinNul = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.replaceAll('\u0000', '').trim() : value;

/** Query de `GET /profesionales`. Todos opcionales; los vacíos se ignoran. */
export class FiltroProfesionalesDto {
  @ApiPropertyOptional({
    enum: ESPECIALIDADES,
    description: 'Especialidad exacta. «todas» NO es válido: se omite el parámetro.',
  })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsIn(ESPECIALIDADES, { message: 'Valor no permitido' })
  especialidad?: Especialidad;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Municipio del catálogo (`GET /municipios`). Coincide el municipio base O uno de atención.',
  })
  @IsOptional()
  @Transform(vacioEsAusente)
  @IsUUID('all', { message: 'Identificador no válido' })
  municipio?: string;

  @ApiPropertyOptional({
    maxLength: 80,
    description:
      'Busca (sin tildes ni mayúsculas) en nombre, título, descripción, municipio base, especialidad y enfoques.',
  })
  @IsOptional()
  @Transform(recortarSinNul)
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(80, { message: 'Máximo 80 caracteres' })
  q?: string;
}

export class ServicioEntradaDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Solo al editar un servicio que ya existe (o reactivar uno dado de baja). Sin `id` el servidor genera uno.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(40, { message: 'Identificador no válido' })
  id?: string;

  @ApiProperty({ example: 'Visita de nutrición a la finca', minLength: 2, maxLength: 60 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Máximo 60 caracteres' })
  nombre: string;

  @ApiProperty({ example: 'Evaluación del manejo alimenticio en sitio.', maxLength: 160 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(1000, { message: 'Máximo 160 caracteres' })
  descripcion: string;

  @ApiProperty({ example: 190000, description: 'Pesos colombianos enteros, de 0 a 50.000.000.' })
  @IsNumber({}, { message: 'Debe ser un número entero' })
  precio: number;

  @ApiProperty({ enum: UNIDADES_SERVICIO })
  @IsIn(UNIDADES_SERVICIO, { message: 'Valor no permitido' })
  unidad: UnidadServicio;
}

export class DisponibilidadEntradaDto {
  @ApiProperty({
    enum: DIAS_SEMANA,
    isArray: true,
    description: 'De 1 a 7 días. El servidor quita repetidos y los ordena.',
  })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(14, { message: 'Máximo 7 días' })
  @IsIn(DIAS_SEMANA, { each: true, message: 'Valor no permitido' })
  dias: DiaSemana[];

  @ApiProperty({ example: '08:00', description: 'HH:MM de 24 horas.' })
  @IsString({ message: 'Usa el formato HH:MM' })
  @MaxLength(10, { message: 'Usa el formato HH:MM' })
  horaInicio: string;

  @ApiProperty({ example: '17:00', description: 'HH:MM de 24 horas, posterior a `horaInicio`.' })
  @IsString({ message: 'Usa el formato HH:MM' })
  @MaxLength(10, { message: 'Usa el formato HH:MM' })
  horaFin: string;

  @ApiProperty({ description: 'Si es `false`, no se registran contactos nuevos (`NO_RECIBE_CONSULTAS`).' })
  @IsBoolean({ message: 'Debe ser verdadero o falso' })
  recibeConsultas: boolean;

  @ApiProperty({ enum: MODALIDADES_ATENCION, isArray: true, description: 'De 1 a 2 modalidades.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(4, { message: 'Máximo 2 modalidades' })
  @IsIn(MODALIDADES_ATENCION, { each: true, message: 'Valor no permitido' })
  modalidades: ModalidadAtencion[];
}

/** Cuerpo de `PUT /profesionales/mi-perfil`: reemplazo total de los campos editables (`CambiosPerfilProfesional`). */
export class CambiosPerfilDto {
  @ApiPropertyOptional({
    nullable: true,
    maxLength: 500,
    example: 'https://ejemplo.co/fotos/camila.jpg',
    description:
      'Enlace (http o https, hasta 500 caracteres) a la foto de perfil. Si la clave no viaja, la foto no cambia; `null` o vacío la quita.',
  })
  @IsOptional()
  @IsString({ message: 'Debe ser un enlace http o https de hasta 500 caracteres' })
  @MaxLength(2000, { message: 'Debe ser un enlace http o https de hasta 500 caracteres' })
  foto?: string | null;

  @ApiProperty({ example: 'Zootecnista', minLength: 3, maxLength: 60 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(200, { message: 'Máximo 60 caracteres' })
  titulo: string;

  @ApiProperty({ enum: ESPECIALIDADES })
  @IsIn(ESPECIALIDADES, { message: 'Elige una especialidad' })
  especialidad: Especialidad;

  @ApiProperty({ type: [String], example: ['Nutrición animal'], description: 'Hasta 6 áreas de 2 a 40 caracteres.' })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(50, { message: 'Máximo 6 áreas' })
  @IsString({ each: true, message: 'Debe ser texto' })
  enfoques: string[];

  @ApiProperty({ minLength: 20, maxLength: 400 })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(5000, { message: 'Máximo 400 caracteres' })
  descripcion: string;

  @ApiProperty({ example: 9, description: 'Entero de 0 a 60.' })
  @IsNumber({}, { message: 'Debe ser un número entero entre 0 y 60' })
  experienciaAnios: number;

  @ApiProperty({ format: 'uuid', description: 'Municipio base (catálogo).' })
  @IsString({ message: 'Elige un municipio' })
  @MaxLength(40, { message: 'Elige un municipio' })
  municipioId: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Hasta 20 municipios del catálogo donde atiende visitas. Si atiende visitas y la lista llega vacía, se guarda solo el municipio base.',
  })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 20 municipios' })
  @IsString({ each: true, message: 'Identificador no válido' })
  municipiosAtencionIds: string[];

  @ApiProperty({ example: 90000, description: 'Pesos enteros, de 0 a 5.000.000.' })
  @IsNumber({}, { message: 'Debe ser un valor en pesos entre 0 y 5.000.000' })
  tarifaConsulta: number;

  @ApiProperty({ example: '+57 315 555 0401' })
  @IsString({ message: 'Debe ser texto' })
  @MaxLength(60, { message: 'Escribe un teléfono válido, por ejemplo +57 315 555 0401' })
  telefono: string;

  @ApiProperty({
    type: [ServicioEntradaDto],
    description:
      'Reemplazo total: los servicios con `id` propio se actualizan (o reactivan), los demás se crean y los que no llegan se dan de baja (`activo = false`). El orden del arreglo es el orden que luego se devuelve.',
  })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Máximo 20 servicios' })
  @IsObject({ each: true, message: 'Debe ser un objeto' })
  @ValidateNested({ each: true })
  @Type(() => ServicioEntradaDto)
  servicios: ServicioEntradaDto[];

  @ApiProperty({ type: DisponibilidadEntradaDto })
  @IsDefined({ message: 'Obligatorio' })
  @IsObject({ message: 'Debe ser un objeto' })
  @ValidateNested()
  @Type(() => DisponibilidadEntradaDto)
  disponibilidad: DisponibilidadEntradaDto;
}

/** Cuerpo de `POST /profesionales/:id/contactos`. */
export class RegistrarContactoDto {
  @ApiProperty({ enum: CANALES_CONTACTO, description: 'Canal que el usuario pulsó: llamada, correo o WhatsApp.' })
  @IsIn(CANALES_CONTACTO, { message: 'Valor no permitido' })
  canal: CanalContacto;
}
