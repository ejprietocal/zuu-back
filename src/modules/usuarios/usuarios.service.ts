import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcryptjs';
import type { Entorno } from '../../config/entorno.js';
import { DatabaseService } from '../../database/database.service.js';
import { Errores } from '../../common/exceptions/api-error.js';
import { AliadosRepository } from '../aliados/aliados.repository.js';
import type { RegistroDto } from '../auth/dto/auth.dto.js';
import { ExperienciasRepository } from '../experiencias/experiencias.repository.js';
import type { UsuarioDto } from './dto/usuario.dto.js';
import { hashClave, MIN_CLAVE, normalizarEmail } from './reglas-cuenta.js';
import { UsuariosRepository } from './usuarios.repository.js';

@Injectable()
export class UsuariosService implements OnModuleInit {
  private readonly rondas: number;
  /** Hash de una clave aleatoria: se compara cuando el correo no existe para que responder tarde lo mismo. */
  private hashSenuelo = '';

  constructor(
    private readonly repo: UsuariosRepository,
    private readonly aliados: AliadosRepository,
    private readonly establecimientos: ExperienciasRepository,
    private readonly db: DatabaseService,
    config: ConfigService<Entorno, true>,
  ) {
    this.rondas = config.get('BCRYPT_ROUNDS', { infer: true });
  }

  async onModuleInit(): Promise<void> {
    this.hashSenuelo = await bcrypt.hash(randomUUID(), this.rondas);
  }

  buscarPorId(id: string): Promise<UsuarioDto | undefined> {
    return this.repo.buscarPorId(id);
  }

  /** Valida correo y contraseña; deja constancia del acceso. */
  async autenticar(email: string, password: string): Promise<UsuarioDto> {
    const encontrado = await this.repo.buscarConCredenciales(email.trim());
    const coincide = await bcrypt.compare(password, encontrado?.passwordHash ?? this.hashSenuelo);
    if (!encontrado || !coincide) throw Errores.credencialesInvalidas();
    if (!encontrado.usuario.activo) throw Errores.usuarioInactivo();
    await this.repo.registrarAcceso(encontrado.usuario.id);
    return encontrado.usuario;
  }

  /**
   * Crea el usuario con su rol; si es vendedor, también su tienda en estado «pendiente», y si es anfitrión su establecimiento
   * de Experiencias en estado «pendiente» (todo en una transacción).
   */
  async registrar(dto: RegistroDto): Promise<UsuarioDto> {
    if (dto.password.length < MIN_CLAVE) throw Errores.claveDebil();
    const passwordHash = await hashClave(dto.password, this.rondas);
    const email = normalizarEmail(dto.email);
    const nombre = dto.nombre.trim();
    const telefono = dto.telefono.trim();
    const finca = dto.finca?.trim() || undefined;

    try {
      return await this.db.transaccion(async (tx) => {
        if (!(await this.repo.existeMunicipio(dto.municipioId, tx))) throw Errores.municipioNoEncontrado();
        const id = await this.repo.insertar(
          { nombre, email, telefono, passwordHash, municipioId: dto.municipioId, finca },
          tx,
        );
        await this.repo.asignarRol(id, dto.rol, tx);
        if (dto.rol === 'vendedor') {
          await this.aliados.crearPendiente(tx, {
            usuarioId: id,
            nombre: finca ?? `Tienda de ${nombre}`,
            email,
            telefono,
            municipioId: dto.municipioId,
          });
        }
        if (dto.rol === 'anfitrion') {
          await this.establecimientos.crearBase(tx, {
            usuarioId: id,
            nombre: (finca ?? `Establecimiento de ${nombre}`).slice(0, 80),
            tipo: 'finca_productiva',
            municipioId: dto.municipioId,
            telefono: telefono || null,
          });
        }
        const usuario = await this.repo.buscarPorId(id, tx);
        if (!usuario) throw new Error('El usuario recién creado no se encontró.');
        return usuario;
      });
    } catch (e) {
      // Violación del índice único de correo (carrera entre dos registros simultáneos).
      if (
        (e as { code?: string }).code === '23505' &&
        (e as { constraint?: string }).constraint === 'usuarios_email_uk'
      )
        throw Errores.emailEnUso();
      throw e;
    }
  }
}
