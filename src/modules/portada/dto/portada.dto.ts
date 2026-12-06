import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  DESCRIPCION_MAX,
  ENLACE_BOTON_MAX,
  INTERVALO_MAX,
  INTERVALO_MIN,
  MENSAJES_SLIDE,
  TEXTO_BOTON_MAX,
  TITULO_DESTACADO_MAX,
  TITULO_MAX,
} from '../domain/slide.js';

/*
 * DTO de entrada del carrusel de la portada. Aquí solo se garantiza la FORMA (texto, booleano, entero y topes de tamaño que
 * protegen al servidor); las reglas con sus mensajes exactos (largo, título obligatorio, formato del enlace, botón completo)
 * las valida `domain/slide.ts`. `null` o `''` en un texto opcional lo deja vacío. Con `whitelist: true` TODO campo debe llevar
 * al menos un decorador de class-validator o se descarta en silencio.
 */

/** Tope de forma de los textos (protege al servidor); el límite real con su mensaje lo aplica el dominio. */
const TOPE_TEXTO = 2000;
const TEXTO = { message: 'Debe ser texto' } as const;
const maximo = (n: number) => ({ message: MENSAJES_SLIDE.maximo(n) });
/** El campo puede faltar (`undefined`), pero si viene, `null` no vale (p. ej. `activo`, `intervaloSegundos`). */
const siViene =
  <K extends string>(campo: K) =>
  (o: Partial<Record<K, unknown>>): boolean =>
    o[campo] !== undefined;

const DOC_TITULO = 'Primera línea del título. Recortado, de 1 a 80 caracteres.';
const DOC_DESTACADO =
  'Segunda línea del título, que el front pinta resaltada (verde claro). Hasta 60 caracteres; `null` o `""` la quita.';
const DOC_DESCRIPCION = 'Hasta 240 caracteres; `null` o `""` la deja vacía.';
const DOC_TEXTO_BOTON =
  'Texto del botón (hasta 30 caracteres). Va junto con `enlaceBoton`: los dos o ninguno; `null` o `""` lo quita.';
const DOC_ENLACE_BOTON =
  'Destino del botón (hasta 300 caracteres): una ruta del front que empiece por `/` (sin `//` al inicio ni espacios; p. ej. ' +
  '`/buscar?q=huevo`, `/profesionales`) o una dirección `http://`/`https://`. Va junto con `textoBoton`; `null` o `""` lo quita.';
const DOC_ACTIVO = 'Una diapositiva inactiva no sale en la portada pública (el admin la sigue viendo).';

/** `POST /admin/portada/slides`: queda al final de la portada. */
export class NuevoSlideDto {
  @ApiProperty({ maxLength: TITULO_MAX, example: 'Asistencia técnica', description: DOC_TITULO })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(TITULO_MAX))
  titulo: string;

  @ApiPropertyOptional({
    maxLength: TITULO_DESTACADO_MAX,
    nullable: true,
    example: 'para tu finca',
    description: DOC_DESTACADO,
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(TITULO_DESTACADO_MAX))
  tituloDestacado?: string | null;

  @ApiPropertyOptional({ maxLength: DESCRIPCION_MAX, nullable: true, default: '', description: DOC_DESCRIPCION })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(DESCRIPCION_MAX))
  descripcion?: string | null;

  @ApiPropertyOptional({
    maxLength: TEXTO_BOTON_MAX,
    nullable: true,
    example: 'Ver profesionales',
    description: DOC_TEXTO_BOTON,
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(TEXTO_BOTON_MAX))
  textoBoton?: string | null;

  @ApiPropertyOptional({
    maxLength: ENLACE_BOTON_MAX,
    nullable: true,
    example: '/profesionales',
    description: DOC_ENLACE_BOTON,
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(ENLACE_BOTON_MAX))
  enlaceBoton?: string | null;

  @ApiPropertyOptional({ default: true, description: DOC_ACTIVO })
  @ValidateIf(siViene('activo'))
  @IsBoolean({ message: MENSAJES_SLIDE.booleano })
  activo?: boolean;
}

/** `PATCH /admin/portada/slides/:id`: los mismos campos, todos opcionales (al menos uno). */
export class CambiosSlideDto {
  @ApiPropertyOptional({ maxLength: TITULO_MAX, example: 'Asistencia técnica', description: DOC_TITULO })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(TITULO_MAX))
  titulo?: string | null;

  @ApiPropertyOptional({
    maxLength: TITULO_DESTACADO_MAX,
    nullable: true,
    example: 'para tu finca',
    description: DOC_DESTACADO,
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(TITULO_DESTACADO_MAX))
  tituloDestacado?: string | null;

  @ApiPropertyOptional({ maxLength: DESCRIPCION_MAX, nullable: true, description: DOC_DESCRIPCION })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(DESCRIPCION_MAX))
  descripcion?: string | null;

  @ApiPropertyOptional({
    maxLength: TEXTO_BOTON_MAX,
    nullable: true,
    example: 'Ver profesionales',
    description: DOC_TEXTO_BOTON,
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(TEXTO_BOTON_MAX))
  textoBoton?: string | null;

  @ApiPropertyOptional({
    maxLength: ENLACE_BOTON_MAX,
    nullable: true,
    example: '/profesionales',
    description: DOC_ENLACE_BOTON,
  })
  @IsOptional()
  @IsString(TEXTO)
  @MaxLength(TOPE_TEXTO, maximo(ENLACE_BOTON_MAX))
  enlaceBoton?: string | null;

  @ApiPropertyOptional({ description: DOC_ACTIVO })
  @ValidateIf(siViene('activo'))
  @IsBoolean({ message: MENSAJES_SLIDE.booleano })
  activo?: boolean;
}

/** `PATCH /admin/portada/config` (al menos uno). */
export class CambiosConfigPortadaDto {
  @ApiPropertyOptional({
    minimum: INTERVALO_MIN,
    maximum: INTERVALO_MAX,
    example: 6,
    description: 'Cada cuántos segundos pasa a la siguiente diapositiva (entero de 3 a 30).',
  })
  @ValidateIf(siViene('intervaloSegundos'))
  @IsInt({ message: MENSAJES_SLIDE.intervalo })
  @Min(INTERVALO_MIN, { message: MENSAJES_SLIDE.intervalo })
  @Max(INTERVALO_MAX, { message: MENSAJES_SLIDE.intervalo })
  intervaloSegundos?: number;

  @ApiPropertyOptional({ description: '`true`: avanza solo; `false`: solo con las flechas o los puntos.' })
  @ValidateIf(siViene('autoplay'))
  @IsBoolean({ message: MENSAJES_SLIDE.booleano })
  autoplay?: boolean;
}

/** `PUT /admin/portada/orden`. */
export class OrdenPortadaDto {
  @ApiProperty({
    type: 'string',
    format: 'uuid',
    isArray: true,
    description:
      'Los id de TODAS las diapositivas (activas e inactivas), cada uno una vez, en el orden nuevo (la primera es la 1).',
  })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMaxSize(100, { message: 'Demasiados elementos' })
  @IsUUID('all', { each: true, message: 'Identificador no válido' })
  ids: string[];
}
