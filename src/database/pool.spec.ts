import { aIsoConZona } from './pool.js';

describe('aIsoConZona', () => {
  it('convierte timestamptz de PostgreSQL a ISO 8601 con la zona de Colombia', () => {
    expect(aIsoConZona('2026-09-12 08:20:00-05')).toBe('2026-09-12T08:20:00-05:00');
  });

  it('conserva los milisegundos', () => {
    expect(aIsoConZona('2026-11-04 20:47:47.053561-05')).toBe('2026-11-04T20:47:47.053-05:00');
    expect(aIsoConZona('2026-11-04 20:47:47.5-05')).toBe('2026-11-04T20:47:47.500-05:00');
  });

  it('acepta otras zonas con minutos', () => {
    expect(aIsoConZona('2026-01-01 00:00:00+05:30')).toBe('2026-01-01T00:00:00+05:30');
  });
});
