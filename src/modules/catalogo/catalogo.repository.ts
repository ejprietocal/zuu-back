import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type { CategoriaDto, DepartamentoDto, MunicipioDetalleDto } from './dto/catalogo.dto.js';

@Injectable()
export class CatalogoRepository {
  constructor(private readonly db: DatabaseService) {}

  categorias(): Promise<CategoriaDto[]> {
    return this.db.filas<CategoriaDto>(
      'SELECT id, slug, nombre, descripcion, icono FROM categorias ORDER BY orden, nombre',
    );
  }

  departamentos(): Promise<DepartamentoDto[]> {
    return this.db.filas<DepartamentoDto>('SELECT id, nombre, codigo_dane FROM departamentos ORDER BY nombre');
  }

  async existeMunicipio(id: string): Promise<boolean> {
    const fila = await this.db.fila('SELECT 1 FROM municipios WHERE id = $1::uuid', [id]);
    return !!fila;
  }

  municipios(departamentoId?: string): Promise<MunicipioDetalleDto[]> {
    return this.db.filas<MunicipioDetalleDto>(
      `SELECT m.id, m.departamento_id, m.nombre, m.codigo_dane, m.lat, m.lng, d.nombre AS departamento_nombre
         FROM municipios m
         JOIN departamentos d ON d.id = m.departamento_id
        WHERE ($1::uuid IS NULL OR m.departamento_id = $1::uuid)
        ORDER BY d.nombre, m.nombre`,
      [departamentoId ?? null],
    );
  }
}
