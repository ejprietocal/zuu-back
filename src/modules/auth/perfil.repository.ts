import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';

/** Cambios ya validados y limpios (sin espacios sobrantes). Lo que falta (`undefined`) no se toca. */
export interface CambiosPerfil {
  nombre?: string;
  telefono?: string;
  /** Cadena vacía = borrar la finca. */
  finca?: string;
  municipioId?: string;
}

/** Escritura del perfil del propio usuario (nombre, teléfono, finca, municipio). */
@Injectable()
export class PerfilRepository {
  constructor(private readonly db: DatabaseService) {}

  async actualizar(usuarioId: string, c: CambiosPerfil): Promise<void> {
    await this.db.ejecutar(
      `UPDATE usuarios
          SET nombre       = COALESCE($2, nombre),
              telefono     = COALESCE($3, telefono),
              finca        = CASE WHEN $4::boolean THEN NULLIF($5::text, '') ELSE finca END,
              municipio_id = COALESCE($6::uuid, municipio_id)
        WHERE id = $1::uuid`,
      [usuarioId, c.nombre ?? null, c.telefono ?? null, c.finca !== undefined, c.finca ?? null, c.municipioId ?? null],
    );
  }
}
