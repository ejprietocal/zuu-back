/** Datos mínimos del proveedor que acompañan a cada producto. */
export class AliadoResumenDto {
  id: string;
  /** Identificador legible: `san-isidro`. */
  slug: string;
  nombre: string;
  /** Ruta del logo (SVG ligero). */
  logo: string;
  verificado: boolean;
  municipioId: string;
  municipioNombre: string;
  departamentoNombre: string;
  /** Promedio de calificaciones, 0 a 5. */
  calificacion: number;
  numCalificaciones: number;
  /** Insignia «Destacado»: se deriva de la membresía vigente del dueño (plan con `destacado`); no se edita a mano. */
  destacado: boolean;
}
