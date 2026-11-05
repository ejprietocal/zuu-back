import { Injectable } from '@nestjs/common';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { Rol } from '../../common/types/rol.js';
import { sinNulos } from '../../common/utils/texto.js';
import type { UsuarioDto } from './dto/usuario.dto.js';

/** Lista explícita de columnas: `password_hash` NO está y por eso nunca puede filtrarse por la API. */
const COLUMNAS_PUBLICAS = `
  u.id, u.nombre, u.email, u.telefono, u.municipio_id, u.finca, u.activo, u.created_at AS creado_en, u.ultimo_acceso,
  ARRAY(SELECT r.codigo FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = u.id ORDER BY r.codigo) AS roles,
  (SELECT a.id FROM aliados a WHERE a.usuario_id = u.id) AS aliado_id`;

type FilaUsuario = Omit<UsuarioDto, 'finca' | 'aliadoId' | 'ultimoAcceso'> & {
  finca: string | null;
  aliadoId: string | null;
  ultimoAcceso: string | null;
};

const aUsuario = (fila: FilaUsuario): UsuarioDto => sinNulos(fila) as UsuarioDto;

export interface DatosNuevoUsuario {
  nombre: string;
  email: string;
  telefono: string;
  passwordHash: string;
  municipioId: string;
  finca?: string;
}

@Injectable()
export class UsuariosRepository {
  constructor(private readonly db: DatabaseService) {}

  async buscarPorId(id: string, ejecutor: Consulta = this.db): Promise<UsuarioDto | undefined> {
    const fila = await ejecutor.fila<FilaUsuario>(`SELECT ${COLUMNAS_PUBLICAS} FROM usuarios u WHERE u.id = $1::uuid`, [
      id,
    ]);
    return fila && aUsuario(fila);
  }

  /** Para el login: usuario público + hash. El hash solo viaja hasta el servicio de autenticación. */
  async buscarConCredenciales(email: string): Promise<{ usuario: UsuarioDto; passwordHash: string } | undefined> {
    const fila = await this.db.fila<FilaUsuario & { passwordHash: string }>(
      `SELECT ${COLUMNAS_PUBLICAS}, u.password_hash FROM usuarios u WHERE lower(u.email) = lower($1)`,
      [email],
    );
    if (!fila) return undefined;
    const { passwordHash, ...resto } = fila;
    return { usuario: aUsuario(resto), passwordHash };
  }

  async registrarAcceso(id: string): Promise<void> {
    await this.db.ejecutar('UPDATE usuarios SET ultimo_acceso = now() WHERE id = $1::uuid', [id]);
  }

  async existeMunicipio(id: string, ejecutor: Consulta): Promise<boolean> {
    return !!(await ejecutor.fila('SELECT 1 FROM municipios WHERE id = $1::uuid', [id]));
  }

  async insertar(datos: DatosNuevoUsuario, ejecutor: Consulta): Promise<string> {
    const fila = await ejecutor.fila<{ id: string }>(
      `INSERT INTO usuarios (nombre, email, telefono, password_hash, municipio_id, finca)
       VALUES ($1, $2, $3, $4, $5::uuid, $6) RETURNING id`,
      [datos.nombre, datos.email, datos.telefono, datos.passwordHash, datos.municipioId, datos.finca ?? null],
    );
    if (!fila) throw new Error('El INSERT de usuario no devolvió id.');
    return fila.id;
  }

  async asignarRol(usuarioId: string, rol: Rol, ejecutor: Consulta): Promise<void> {
    await ejecutor.ejecutar(
      'INSERT INTO usuarios_roles (usuario_id, rol_id) SELECT $1::uuid, r.id FROM roles r WHERE r.codigo = $2',
      [usuarioId, rol],
    );
  }
}
