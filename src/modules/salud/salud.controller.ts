import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Publica } from '../../common/decorators/public.decorator.js';
import { ErrorApiDto } from '../../common/dto/error-api.dto.js';
import { ApiError } from '../../common/exceptions/api-error.js';
import { DatabaseService } from '../../database/database.service.js';

export class SaludDto {
  estado: 'ok';
  baseDeDatos: 'ok';
  /** Hora del servidor (ISO 8601). */
  hora: string;
}

@ApiTags('Salud')
@Publica()
@SkipThrottle()
@Controller('health')
export class SaludController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  @ApiOperation({
    summary: 'Estado del servicio',
    description: 'Comprueba que la API responde y que PostgreSQL contesta.',
  })
  @ApiOkResponse({ type: SaludDto })
  @ApiServiceUnavailableResponse({ description: 'BASE_DE_DATOS_NO_DISPONIBLE', type: ErrorApiDto })
  async estado(): Promise<SaludDto> {
    if (!(await this.db.ping())) {
      throw new ApiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'BASE_DE_DATOS_NO_DISPONIBLE',
        'No hay conexión con la base de datos.',
      );
    }
    return { estado: 'ok', baseDeDatos: 'ok', hora: new Date().toISOString() };
  }
}
