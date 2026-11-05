import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Forma de TODOS los errores de la API. El `codigo` es estable (para el front); el `mensaje` está en español. */
export class ErrorApiDto {
  @ApiProperty({ description: 'Código estable del error.', example: 'TRANSICION_INVALIDA' })
  codigo: string;

  @ApiProperty({
    description: 'Mensaje legible en español.',
    example: 'No puedes pasar este pedido de «Creado» a «Entregado».',
  })
  mensaje: string;

  @ApiPropertyOptional({
    description: 'Detalle por campo cuando el error es de validación.',
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { email: 'Correo no válido' },
  })
  detalles?: Record<string, string>;
}
