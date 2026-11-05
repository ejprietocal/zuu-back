export const ROLES = ['comprador', 'vendedor', 'admin', 'transportador', 'profesional'] as const;

export type Rol = (typeof ROLES)[number];
