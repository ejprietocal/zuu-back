import type {
  CampoCompletitud,
  EstadoPerfilTransporte,
  EstadoSolicitudFlete,
  TipoCarga,
  TipoVehiculo,
} from '../domain/vocabularios.js';

/*
 * Respuestas de Transporte. Forma definida por el contrato (docs/contrato-transporte.md); el front las espeja en
 * `core/models/transporte.ts`. Claves en camelCase. Son clases planas sin decoradores: el plugin de Swagger (nest-cli.json)
 * las documenta con su JSDoc. Las claves nulas viajan siempre con `null` (no se omiten).
 */

/** Zona de servicio: un departamento completo (`municipioId` null) o un municipio de ese departamento. */
export class ZonaTransporteDto {
  departamentoId: string;
  departamento: string;
  /** `null` = todo el departamento. */
  municipioId: string | null;
  municipio: string | null;
}

/** Tarjeta del directorio (`GET /transporte/transportadores`). */
export class TransportadorResumenDto {
  id: string;
  /** Estable: no cambia si se renombra la empresa. */
  slug: string;
  /** Nombre comercial (empresa o persona). */
  nombre: string;
  /** Enlace a la foto del vehículo o del transportador; `null` si no tiene. */
  foto: string | null;
  vehiculo: TipoVehiculo | null;
  capacidadKg: number | null;
  municipioBaseId: string;
  municipioBase: string;
  departamentoBase: string;
  /** Ordenadas por departamento y municipio (el departamento completo primero). */
  zonas: ZonaTransporteDto[];
  telefono: string | null;
  /** Celular con indicativo, solo dígitos (`573001234567`). */
  whatsapp: string | null;
  /** Información validada por Zu Agro. NO es una certificación oficial. */
  verificado: boolean;
  /** Insignia «Destacado»: sale del plan de la membresía vigente. */
  destacado: boolean;
}

/** Perfil público (`GET /transporte/transportadores/:slug`). */
export class TransportadorDto extends TransportadorResumenDto {
  descripcion: string;
  /** Detalle libre del vehículo («Chevrolet NHR con furgón de estacas»). */
  vehiculoDetalle: string;
  verificadoEn: string | null;
  miembroDesde: string;
}

export class CompletitudTransporteDto {
  completo: boolean;
  /** Lo que falta para salir en el directorio, en el orden del formulario. */
  faltantes: CampoCompletitud[];
}

export class PropietarioTransporteDto {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  activo: boolean;
}

/** Vista de gestión (panel del transportador y administración). */
export class TransportadorGestionDto extends TransportadorDto {
  /** Privada: solo la ven el dueño y el admin. */
  placa: string | null;
  /** Interruptor del admin. */
  activo: boolean;
  /** Derivado: `visible`, `incompleto`, `sin_membresia` o `desactivado`. */
  estado: EstadoPerfilTransporte;
  completitud: CompletitudTransporteDto;
  /** Nombre del plan de la membresía vigente del dueño; `null` si no tiene. */
  planVigente: string | null;
  solicitudesNuevas: number;
  solicitudesTotal: number;
  propietario: PropietarioTransporteDto;
}

/** Solicitud de flete de un visitante (bandeja del transportador y vista del admin). */
export class SolicitudFleteDto {
  id: string;
  transportadorId: string;
  transportador: string;
  transportadorSlug: string;
  nombre: string;
  telefono: string;
  origenMunicipioId: string;
  /** «Rionegro, Antioquia». */
  origen: string;
  destinoMunicipioId: string;
  destino: string;
  /** Día del viaje, `AAAA-MM-DD`. */
  fecha: string;
  tipoCarga: TipoCarga;
  pesoKg: number | null;
  notas: string;
  estado: EstadoSolicitudFlete;
  /** Apuntes del transportador; el visitante nunca los ve. */
  notaInterna: string;
  creadaEn: string;
  atendidaEn: string | null;
}
