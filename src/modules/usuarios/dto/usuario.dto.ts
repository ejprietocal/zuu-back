import type { Rol } from '../../../common/types/rol.js';

export class UsuarioDto {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  roles: Rol[];
  municipioId: string;
  /** Solo vendedores: tienda (aliado) que administran. */
  aliadoId?: string;
  /** Nombre de la finca o negocio. */
  finca?: string;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso?: string;
}
