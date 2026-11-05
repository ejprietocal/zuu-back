import { SetMetadata } from '@nestjs/common';

export const ES_PUBLICA = 'esPublica';

/**
 * Ruta sin autenticación obligatoria. Si la petición trae un token válido igual se identifica al usuario
 * (p. ej. para que el dueño de una tienda pendiente la vea en `GET /aliados/:id`).
 */
export const Publica = () => SetMetadata(ES_PUBLICA, true);
