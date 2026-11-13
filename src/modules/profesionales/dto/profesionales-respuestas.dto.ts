import type {
  DiaSemana,
  Especialidad,
  EstadoFichaProfesional,
  ModalidadAtencion,
  UnidadServicio,
} from '../../../common/types/dominio.js';

/*
 * Respuestas de profesionales. Forma definida por el contrato (docs/contrato-profesionales.md); el front la espeja en
 * `core/models/profesionales.ts`. Claves en camelCase. Son clases planas sin decoradores: el plugin de Swagger
 * (nest-cli.json) las documenta con su JSDoc. NO usar `sinNulos()` con ellas: `telefono`, `email`, `especialidad`,
 * `foto` y `verificadoEn` viajan siempre, con `null` cuando corresponde (§3.2 del contrato).
 */

export class ServicioProfesionalDto {
  id: string;
  nombre: string;
  descripcion: string;
  /** Pesos colombianos enteros. */
  precio: number;
  unidad: UnidadServicio;
}

export class DisponibilidadProfesionalDto {
  /** En orden canónico (lun…dom), sin repetidos. */
  dias: DiaSemana[];
  /** `HH:MM`, 24 horas. */
  horaInicio: string;
  horaFin: string;
  recibeConsultas: boolean;
  modalidades: ModalidadAtencion[];
}

export class ContactosPorCanalDto {
  telefono: number;
  correo: number;
  whatsapp: number;
}

/** Ficha pública del directorio (`GET /profesionales`). No incluye `usuarioId`. */
export class ProfesionalDto {
  id: string;
  nombre: string;
  /** Enlace (http/https) a la foto de perfil; `null` si no tiene (el front muestra las iniciales). */
  foto: string | null;
  titulo: string;
  especialidad: Especialidad;
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  /** Nombres del catálogo, alfabéticos sin tildes; mismo largo y orden que `municipiosAtencionIds`. */
  municipiosAtencion: string[];
  municipiosAtencionIds: string[];
  /** 0 con `numCalificaciones` 0 significa «sin calificar». */
  calificacion: number;
  numCalificaciones: number;
  tarifaConsulta: number;
  /** `null` si la petición no trae una sesión válida. */
  telefono: string | null;
  /** `null` si la petición no trae una sesión válida. Es el correo de la cuenta. */
  email: string | null;
  /** En el directorio siempre es `true`. */
  verificado: boolean;
  /** Insignia «Destacado»: se deriva de la membresía vigente del profesional (plan con `destacado`). */
  destacado: boolean;
  servicios: ServicioProfesionalDto[];
  disponibilidad: DisponibilidadProfesionalDto;
}

/** Ficha propia (`GET` y `PUT /profesionales/mi-perfil`). */
export class PerfilProfesionalDto {
  id: string;
  usuarioId: string;
  nombre: string;
  /** Enlace (http/https) a la foto de perfil; `null` si no tiene. El profesional la edita con el PUT. */
  foto: string | null;
  titulo: string;
  /** `null` mientras la ficha está incompleta. */
  especialidad: Especialidad | null;
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  municipiosAtencion: string[];
  municipiosAtencionIds: string[];
  calificacion: number;
  numCalificaciones: number;
  tarifaConsulta: number;
  /** `''` si aún no lo escribió. */
  telefono: string;
  /** Correo de la cuenta (solo lectura). */
  email: string;
  verificado: boolean;
  servicios: ServicioProfesionalDto[];
  disponibilidad: DisponibilidadProfesionalDto;
  estadoFicha: EstadoFichaProfesional;
  /** Contactos de los últimos 30 días corridos. */
  contactosMes: number;
  /** Suma = `contactosMes`. */
  contactosPorCanal: ContactosPorCanalDto;
  actualizadoEn: string;
}
