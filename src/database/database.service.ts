import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool } from 'pg';
import type { Entorno } from '../config/entorno.js';
import { Consulta } from './consulta.js';
import { crearPool } from './pool.js';

/**
 * Acceso a PostgreSQL. Se comporta como `Consulta` (filas / fila / ejecutar sobre el pool) y añade transacciones.
 * El pool se abre en perezoso: la app arranca aunque la base no esté arriba y `GET /health` lo informa.
 */
@Injectable()
export class DatabaseService extends Consulta implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);

  constructor(config: ConfigService<Entorno, true>) {
    super(
      crearPool({
        DB_HOST: config.get('DB_HOST', { infer: true }),
        DB_PORT: config.get('DB_PORT', { infer: true }),
        DB_USER: config.get('DB_USER', { infer: true }),
        DB_PASSWORD: config.get('DB_PASSWORD', { infer: true }),
        DB_NAME: config.get('DB_NAME', { infer: true }),
      }),
    );
    this.pool.on('error', (e) => this.logger.error(`Error en una conexión inactiva del pool: ${e.message}`));
  }

  private get pool(): Pool {
    return this.origen as Pool;
  }

  /** Ejecuta `fn` dentro de una transacción: COMMIT si termina, ROLLBACK si lanza. */
  async transaccion<T>(fn: (tx: Consulta) => Promise<T>): Promise<T> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query('BEGIN');
      const resultado = await fn(new Consulta(cliente));
      await cliente.query('COMMIT');
      return resultado;
    } catch (e) {
      await cliente.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      cliente.release();
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
