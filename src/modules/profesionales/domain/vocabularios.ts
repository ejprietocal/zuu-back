import {
  DIAS_SEMANA,
  ESPECIALIDADES,
  MODALIDADES_ATENCION,
  type DiaSemana,
  type Especialidad,
  type ModalidadAtencion,
} from '../../../common/types/dominio.js';

/** Nombre de cada especialidad tal como lo muestra el front (`INFO_ESPECIALIDAD`); la búsqueda `q` del directorio lo incluye. */
export const NOMBRE_ESPECIALIDAD: Record<Especialidad, string> = {
  zootecnia: 'Zootecnia',
  veterinaria: 'Veterinaria',
  agronomia: 'Agronomía',
  piscicultura: 'Piscicultura',
  ingenieria_agricola: 'Ingeniería agrícola',
  administracion_agropecuaria: 'Administración agropecuaria',
};

const sinTildes = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Tabla de prioridad del texto libre histórico (`profesionales.especialidad`) al código del catálogo. Primera coincidencia
 * gana: «Médica veterinaria zootecnista» contiene dos y es `veterinaria`. EL MISMO ORDEN está en el CASE del relleno SQL
 * de las migraciones 0003 y 0101; si cambia uno, cambia el otro.
 */
const REGLAS_ESPECIALIDAD: readonly { contiene: readonly string[]; codigo: Especialidad }[] = [
  { contiene: ['veterinari'], codigo: 'veterinaria' },
  { contiene: ['zootecn'], codigo: 'zootecnia' },
  { contiene: ['agronom'], codigo: 'agronomia' },
  { contiene: ['acuicult', 'piscicult'], codigo: 'piscicultura' },
  { contiene: ['agricola'], codigo: 'ingenieria_agricola' },
  { contiene: ['administra'], codigo: 'administracion_agropecuaria' },
];

/** «Zootecnista · Nutrición animal» → `zootecnia`; sin coincidencia → `null`. */
export function aCodigoEspecialidad(texto: string): Especialidad | null {
  const limpio = sinTildes(texto);
  return REGLAS_ESPECIALIDAD.find((r) => r.contiene.some((c) => limpio.includes(c)))?.codigo ?? null;
}

export const esEspecialidad = (valor: unknown): valor is Especialidad =>
  typeof valor === 'string' && (ESPECIALIDADES as readonly string[]).includes(valor);

/** Sin repetidos, solo códigos conocidos y en el orden canónico (lun…dom). */
export const ordenarDias = (dias: readonly string[]): DiaSemana[] => DIAS_SEMANA.filter((d) => dias.includes(d));

/** Sin repetidos, solo códigos conocidos y en el orden canónico (visita, virtual). */
export const ordenarModalidades = (modalidades: readonly string[]): ModalidadAtencion[] =>
  MODALIDADES_ATENCION.filter((m) => modalidades.includes(m));

/**
 * Valor de `servicios.modalidad` (columna de la 0001, no expuesta por la API) para un servicio NUEVO:
 * `virtual` si el perfil atiende solo virtual y `presencial` en cualquier otro caso. Un servicio existente no la cambia.
 */
export const modalidadDeServicioNuevo = (modalidades: readonly ModalidadAtencion[]): 'presencial' | 'virtual' =>
  modalidades.length === 1 && modalidades[0] === 'virtual' ? 'virtual' : 'presencial';
