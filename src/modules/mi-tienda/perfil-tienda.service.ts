import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { esUuid } from '../../common/utils/texto.js';
import { limpiarPerfil, validarPerfil, type PerfilEntrada } from './domain/perfil.js';
import type { PerfilEntradaDto } from './dto/mi-tienda.dto.js';
import type { PerfilTiendaDto } from './dto/mi-tienda-respuestas.dto.js';
import { ErroresTienda } from './mi-tienda.errores.js';
import { PerfilTiendaRepository } from './perfil-tienda.repository.js';

@Injectable()
export class PerfilTiendaService {
  constructor(
    private readonly repo: PerfilTiendaRepository,
    private readonly db: DatabaseService,
  ) {}

  async obtener(aliadoId: string): Promise<PerfilTiendaDto> {
    const perfil = await this.repo.perfil(aliadoId);
    if (!perfil) throw ErroresTienda.tiendaNoEncontrada();
    return perfil;
  }

  /** Reemplaza logo, datos comerciales, formas de pago, categorías y cobertura de la tienda. */
  async guardar(aliadoId: string, dto: PerfilEntradaDto): Promise<PerfilTiendaDto> {
    const perfil: PerfilEntrada = limpiarPerfil(dto);
    const detalles = validarPerfil(perfil);
    if (Object.keys(detalles).length) throw ErroresTienda.validacion('Revisa los datos de tu tienda.', detalles);

    await this.db.transaccion(async (tx) => {
      const municipios = perfil.cobertura.map((c) => c.municipioId);
      if (municipios.some((id) => !esUuid(id))) throw ErroresTienda.municipioNoEncontrado();
      const conocidos = await this.repo.existentes('municipios', municipios, tx);
      if (municipios.some((id) => !conocidos.has(id))) throw ErroresTienda.municipioNoEncontrado();

      if (perfil.categoriaIds.some((id) => !esUuid(id))) throw ErroresTienda.categoriasNoEncontradas();
      const categorias = await this.repo.existentes('categorias', perfil.categoriaIds, tx);
      if (perfil.categoriaIds.some((id) => !categorias.has(id))) throw ErroresTienda.categoriasNoEncontradas();

      await this.repo.guardar(tx, aliadoId, perfil);
    });
    return this.obtener(aliadoId);
  }
}
