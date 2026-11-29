import type {
  CompletitudTransporteDto,
  SolicitudFleteDto,
  TransportadorDto,
  TransportadorGestionDto,
  TransportadorResumenDto,
  ZonaTransporteDto,
} from '../dto/transporte-respuestas.dto.js';
import { estadoDePerfil, faltantesDePerfil } from './perfil.js';
import type { EstadoSolicitudFlete, TipoCarga, TipoVehiculo } from './vocabularios.js';

/*
 * De las filas de la base (ya en camelCase) a las respuestas del contrato. Puro: sin Nest ni base de datos. Las claves
 * nulas viajan siempre con `null` (no se omiten), igual que en Experiencias.
 */

export interface FilaResumen {
  id: string;
  slug: string;
  nombre: string;
  foto: string | null;
  vehiculo: TipoVehiculo | null;
  capacidadKg: number | null;
  municipioBaseId: string;
  municipioBase: string;
  departamentoBase: string;
  telefono: string | null;
  whatsapp: string | null;
  verificado: boolean;
  destacado: boolean;
  /** `json_agg` de las zonas (o `[]`). */
  zonas: ZonaTransporteDto[] | null;
}

export interface FilaDetalle extends FilaResumen {
  descripcion: string;
  vehiculoDetalle: string;
  verificadoEn: string | null;
  miembroDesde: string;
}

export interface FilaGestion extends FilaDetalle {
  placa: string | null;
  activo: boolean;
  usuarioId: string;
  propietarioNombre: string;
  propietarioEmail: string;
  propietarioTelefono: string;
  propietarioActivo: boolean;
  /** Cuenta activa y con el rol `transportador` (leído de la base). */
  cuentaVigente: boolean;
  /** `membresia_expone(usuario_id)`. */
  expuesto: boolean;
  planVigente: string | null;
  solicitudesNuevas: number;
  solicitudesTotal: number;
}

export interface FilaSolicitud {
  id: string;
  transportadorId: string;
  transportador: string;
  transportadorSlug: string;
  nombre: string;
  telefono: string;
  origenMunicipioId: string;
  origen: string;
  origenDepartamento: string;
  destinoMunicipioId: string;
  destino: string;
  destinoDepartamento: string;
  fecha: string;
  tipoCarga: TipoCarga;
  pesoKg: number | null;
  notas: string;
  estado: EstadoSolicitudFlete;
  notaInterna: string;
  creadaEn: string;
  atendidaEn: string | null;
}

export function armarResumen(f: FilaResumen): TransportadorResumenDto {
  return {
    id: f.id,
    slug: f.slug,
    nombre: f.nombre,
    foto: f.foto,
    vehiculo: f.vehiculo,
    capacidadKg: f.capacidadKg,
    municipioBaseId: f.municipioBaseId,
    municipioBase: f.municipioBase,
    departamentoBase: f.departamentoBase,
    zonas: (f.zonas ?? []).map((z) => ({
      departamentoId: z.departamentoId,
      departamento: z.departamento,
      municipioId: z.municipioId ?? null,
      municipio: z.municipio ?? null,
    })),
    telefono: f.telefono,
    whatsapp: f.whatsapp,
    verificado: f.verificado,
    destacado: f.destacado,
  };
}

export function armarDetalle(f: FilaDetalle): TransportadorDto {
  return Object.assign(armarResumen(f), {
    descripcion: f.descripcion,
    vehiculoDetalle: f.vehiculoDetalle,
    verificadoEn: f.verificadoEn,
    miembroDesde: f.miembroDesde,
  });
}

export function completitudDe(
  f: Pick<FilaGestion, 'nombre' | 'vehiculo' | 'capacidadKg' | 'zonas' | 'telefono' | 'whatsapp' | 'descripcion'>,
): CompletitudTransporteDto {
  const faltantes = faltantesDePerfil({
    nombre: f.nombre,
    vehiculo: f.vehiculo,
    capacidadKg: f.capacidadKg,
    numZonas: f.zonas?.length ?? 0,
    telefono: f.telefono,
    whatsapp: f.whatsapp,
    descripcion: f.descripcion,
  });
  return { completo: faltantes.length === 0, faltantes };
}

export function armarGestion(f: FilaGestion): TransportadorGestionDto {
  const completitud = completitudDe(f);
  return Object.assign(armarDetalle(f), {
    placa: f.placa,
    activo: f.activo,
    estado: estadoDePerfil({
      activo: f.activo,
      cuentaVigente: f.cuentaVigente,
      completo: completitud.completo,
      expuesto: f.expuesto,
    }),
    completitud,
    planVigente: f.planVigente,
    solicitudesNuevas: f.solicitudesNuevas,
    solicitudesTotal: f.solicitudesTotal,
    propietario: {
      id: f.usuarioId,
      nombre: f.propietarioNombre,
      email: f.propietarioEmail,
      telefono: f.propietarioTelefono,
      activo: f.propietarioActivo,
    },
  });
}

export function armarSolicitud(f: FilaSolicitud): SolicitudFleteDto {
  return {
    id: f.id,
    transportadorId: f.transportadorId,
    transportador: f.transportador,
    transportadorSlug: f.transportadorSlug,
    nombre: f.nombre,
    telefono: f.telefono,
    origenMunicipioId: f.origenMunicipioId,
    origen: `${f.origen}, ${f.origenDepartamento}`,
    destinoMunicipioId: f.destinoMunicipioId,
    destino: `${f.destino}, ${f.destinoDepartamento}`,
    fecha: f.fecha,
    tipoCarga: f.tipoCarga,
    pesoKg: f.pesoKg,
    notas: f.notas,
    estado: f.estado,
    notaInterna: f.notaInterna,
    creadaEn: f.creadaEn,
    atendidaEn: f.atendidaEn,
  };
}
