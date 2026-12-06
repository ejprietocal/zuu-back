import type { ResumenAdminMembresiasDto } from '../../membresias/dto/membresias-respuestas.dto.js';
import type { Especialidad, EstadoFichaProfesional, EstadoPedido } from '../../../common/types/dominio.js';
import type { Rol } from '../../../common/types/rol.js';
import type { OrigenImagenCategoria } from '../../catalogo/domain/imagen-categoria.js';
import { AliadoDto } from '../../aliados/dto/aliado.dto.js';
import { PedidoEventoDto } from '../../pedidos/dto/pedido.dto.js';
import {
  DisponibilidadProfesionalDto,
  ServicioProfesionalDto,
} from '../../profesionales/dto/profesionales-respuestas.dto.js';
import { UsuarioDto } from '../../usuarios/dto/usuario.dto.js';

/*
 * Respuestas de administración. Tienen exactamente la forma de `zuu-front/src/app/core/models/admin.ts` (camelCase).
 */

// ───────────── panel general y reportes ─────────────

/**
 * Fila de una agregación de ventas. «Venta» = pedido confirmado, entregado o en reclamación (el pago o el acuerdo ya se
 * confirmó); se cuenta el subtotal de productos, sin transporte.
 */
export class FilaVentasDto {
  /** Clave estable: `YYYY-MM` (periodo), id del aliado o id de la categoría. */
  clave: string;
  etiqueta: string;
  pedidos: number;
  ventas: number;
}

export class TotalesVentasDto {
  pedidos: number;
  ventas: number;
  ticketPromedio: number;
}

export class ConteoEstadoPedidoDto {
  estado: EstadoPedido;
  cantidad: number;
  /** Subtotal de productos de esos pedidos. */
  valor: number;
}

export class ConteoRolDto {
  rol: Rol;
  total: number;
  activos: number;
}

export class ResumenAdminVentasDto {
  /** Subtotal de los pedidos que cuentan como venta (confirmados, entregados o en reclamación). */
  total: number;
  pedidos: number;
  /** Subtotal de pedidos aún no confirmados (creados o aceptados). */
  enTramite: number;
  pedidosEnTramite: number;
}

export class ResumenAdminUsuariosDto {
  total: number;
  activos: number;
  inactivos: number;
  porRol: ConteoRolDto[];
}

export class ResumenAdminAliadosDto {
  aprobados: number;
  pendientes: number;
  suspendidos: number;
  total: number;
}

export class ResumenAdminAtencionDto {
  aliadosPorAprobar: number;
  /** Fichas de profesionales «en revisión»: completas, activas, sin verificar, de usuarios activos con el rol vigente. */
  profesionalesPorVerificar: number;
  /** Experiencias: establecimientos «pendientes» de aprobación (si tienen dueño, debe estar activo). */
  establecimientosPorAprobar: number;
  /** Membresías: solicitudes abiertas de usuarios activos esperando aprobación. */
  membresiasPorAprobar: number;
  reclamacionesAbiertas: number;
}

/** `GET /admin/resumen`: todo lo que muestra el panel general. */
export class ResumenAdminDto {
  generadoEn: string;
  ventas: ResumenAdminVentasDto;
  pedidosPorEstado: ConteoEstadoPedidoDto[];
  usuarios: ResumenAdminUsuariosDto;
  aliados: ResumenAdminAliadosDto;
  ventasPorPeriodo: FilaVentasDto[];
  ventasPorAliado: FilaVentasDto[];
  ventasPorCategoria: FilaVentasDto[];
  /** Membresías: el único ingreso de Zu Agro (no hay comisión por pedido). */
  membresias: ResumenAdminMembresiasDto;
  atencion: ResumenAdminAtencionDto;
}

/** `GET /admin/reportes/ventas` */
export class ReporteVentasDto {
  /** Mes inicial `YYYY-MM` (solo si se pidió). */
  desde?: string;
  /** Mes final `YYYY-MM` (solo si se pidió). */
  hasta?: string;
  totales: TotalesVentasDto;
  porPeriodo: FilaVentasDto[];
  porAliado: FilaVentasDto[];
  porCategoria: FilaVentasDto[];
}

// ───────────── usuarios ─────────────

/** Usuario con datos para la gestión: ubicación, tienda y actividad. */
export class UsuarioAdminDto extends UsuarioDto {
  municipioNombre: string;
  departamentoNombre: string;
  aliadoNombre?: string;
  /** Pedidos hechos (comprador) o recibidos por su tienda (vendedor). */
  numPedidos: number;
}

// ───────────── aliados ─────────────

export class CoberturaDetalleDto {
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  costoEnvio: number;
  diasEntrega: number;
}

/** Aliado con lo que necesita el administrador para decidir: dueño, categorías, cobertura y desempeño. */
export class AliadoAdminDto extends AliadoDto {
  aprobadoEn?: string;
  motivoSuspension?: string;
  suspendidoEn?: string;
  propietarioNombre: string;
  /** Nombres de las categorías en las que vende. */
  categorias: string[];
  coberturaDetalle: CoberturaDetalleDto[];
  numProductos: number;
  numProductosActivos: number;
  numPedidos: number;
  /** Ventas de productos (pedidos confirmados, entregados o en reclamación). */
  ventas: number;
}

// ───────────── operaciones ─────────────

/** Evento de la bitácora con datos del pedido. */
export class OperacionEventoDto extends PedidoEventoDto {
  pedidoCodigo: string;
  aliadoNombre: string;
  total: number;
}

// ───────────── profesionales ─────────────

/** Ficha de profesional vista por el administrador: la ficha completa más el estado de moderación. */
export class ProfesionalAdminDto {
  id: string;
  usuarioId: string;
  nombre: string;
  /** Enlace (http/https) a la foto de perfil; `null` si no tiene. */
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
  /** Correo de la cuenta. */
  email: string;
  verificado: boolean;
  servicios: ServicioProfesionalDto[];
  disponibilidad: DisponibilidadProfesionalDto;
  estadoFicha: EstadoFichaProfesional;
  /** El profesional guardó la ficha completa al menos una vez (condición para poder verificarla). */
  fichaCompleta: boolean;
  /** Interruptor del administrador (independiente de `verificado`). */
  activo: boolean;
  /** La cuenta (`usuarios.activo`) está activa. */
  usuarioActivo: boolean;
  /** `true` si hoy aparece en `GET /profesionales`. */
  visibleEnDirectorio: boolean;
  verificadoEn: string | null;
  /** Contactos de los últimos 30 días corridos. */
  contactosMes: number;
  creadoEn: string;
  actualizadoEn: string;
}

// ───────────── categorías (foto de la portada) ─────────────

/** `GET /admin/categorias`: cada categoría del marketplace con su foto de portada y de dónde sale. */
export class CategoriaAdminDto {
  id: string;
  /** Identificador legible: `avicultura`, `ganaderia`… */
  slug: string;
  nombre: string;
  /** Nombre de ícono lucide que dibuja el front. */
  icono: string;
  /** Posición en la portada (menor primero), tal como está guardada. */
  orden: number;
  /** La misma que ve el público en `GET /categorias`: ruta de la foto subida, enlace o `null` (sin foto). */
  imagen: string | null;
  /** `subida` (la subió el administrador), `enlace` (URL guardada, p. ej. las fotos de demostración) o `null`. */
  origenImagen: OrigenImagenCategoria | null;
  /** Solo con foto subida: tipo detectado por los bytes (`image/jpeg`, `image/png` o `image/webp`). */
  imagenTipo: string | null;
  /** Solo con foto subida: peso en bytes. */
  imagenBytes: number | null;
  /** Solo con foto subida: cuándo se subió (ISO 8601 con zona). */
  imagenActualizadaEn: string | null;
}
