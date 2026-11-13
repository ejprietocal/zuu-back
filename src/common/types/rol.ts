export const ROLES = ['comprador', 'vendedor', 'admin', 'transportador', 'profesional', 'anfitrion'] as const;

export type Rol = (typeof ROLES)[number];
