import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Publica } from '../../common/decorators/public.decorator.js';
import { CatalogoRepository } from './catalogo.repository.js';
import { CategoriaDto, DepartamentoDto, FiltroMunicipiosDto, MunicipioDetalleDto } from './dto/catalogo.dto.js';

@ApiTags('Catálogo')
@Publica()
@Controller()
export class CatalogoController {
  constructor(private readonly repo: CatalogoRepository) {}

  @Get('categorias')
  @ApiOperation({
    summary: 'Categorías del marketplace',
    description: 'Las 7 categorías, en el orden en que se muestran.',
  })
  @ApiOkResponse({ type: [CategoriaDto] })
  categorias(): Promise<CategoriaDto[]> {
    return this.repo.categorias();
  }

  @Get('departamentos')
  @ApiOperation({ summary: 'Departamentos' })
  @ApiOkResponse({ type: [DepartamentoDto] })
  departamentos(): Promise<DepartamentoDto[]> {
    return this.repo.departamentos();
  }

  @Get('municipios')
  @ApiOperation({
    summary: 'Municipios',
    description: 'Con el nombre de su departamento. Filtra con `?departamento=<uuid>`.',
  })
  @ApiOkResponse({ type: [MunicipioDetalleDto] })
  municipios(@Query() filtro: FiltroMunicipiosDto): Promise<MunicipioDetalleDto[]> {
    return this.repo.municipios(filtro.departamento);
  }
}
