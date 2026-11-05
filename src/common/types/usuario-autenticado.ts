import type { Request } from 'express';
import type { Rol } from './rol.js';

/** Usuario reconstruido a partir del JWT de acceso (sin consultar la base en cada petición). */
export interface UsuarioAutenticado {
  id: string;
  nombre: string;
  roles: Rol[];
  /** Solo vendedores: tienda (aliado) que administran. */
  aliadoId?: string;
}

/** Contenido del JWT. `typ` evita que un token de refresco sirva como token de acceso (y viceversa). */
export interface PayloadAcceso {
  sub: string;
  typ: 'access';
  nombre: string;
  roles: Rol[];
  aliadoId?: string;
}

export interface PayloadRefresco {
  sub: string;
  typ: 'refresh';
}

export interface SolicitudAutenticada extends Request {
  user?: UsuarioAutenticado;
}
