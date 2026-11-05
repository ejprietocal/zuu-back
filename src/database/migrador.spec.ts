import { join } from 'node:path';
import { leerMigraciones } from './migrador.js';

describe('migraciones SQL', () => {
  it('cada migración tiene su par up/down y están numeradas en orden', async () => {
    const migraciones = await leerMigraciones(join(import.meta.dirname, 'migrations'));
    expect(migraciones.length).toBeGreaterThan(0);
    expect(migraciones.map((m) => m.version)).toEqual(migraciones.map((m) => m.version).sort());
    for (const m of migraciones) {
      expect(m.up.trim().length).toBeGreaterThan(0);
      expect(m.down.trim().length).toBeGreaterThan(0);
      expect(m.huella).toMatch(/^[0-9a-f]{16}$/);
    }
  });

  it('la migración inicial crea todas las tablas del modelo de datos (sección 8 del plan)', async () => {
    const [inicial] = await leerMigraciones(join(import.meta.dirname, 'migrations'));
    const tablas = [
      'usuarios',
      'roles',
      'usuarios_roles',
      'permisos',
      'aliados',
      'aliado_cobertura',
      'categorias',
      'productos',
      'producto_unidades',
      'producto_precios_volumen',
      'inventarios',
      'pedidos',
      'pedido_items',
      'pedido_eventos',
      'pagos',
      'comisiones',
      'liquidaciones',
      'calificaciones',
      'departamentos',
      'municipios',
      'transportadores',
      'viajes',
      'profesionales',
      'servicios',
      'lotes_avicolas',
      'registros_diarios_postura',
      'comision_config',
      'cotizaciones',
      'favoritos',
      'listas_recurrentes',
    ];
    for (const tabla of tablas) expect(inicial.up, tabla).toMatch(new RegExp(`CREATE TABLE ${tabla} \\(`));
    for (const tabla of tablas) expect(inicial.down, tabla).toMatch(new RegExp(`DROP TABLE IF EXISTS ${tabla};`));
  });

  it('pedido_eventos es solo-inserción (triggers que rechazan UPDATE, DELETE y TRUNCATE)', async () => {
    const [inicial] = await leerMigraciones(join(import.meta.dirname, 'migrations'));
    expect(inicial.up).toMatch(/BEFORE UPDATE OR DELETE ON pedido_eventos/);
    expect(inicial.up).toMatch(/BEFORE TRUNCATE ON pedido_eventos/);
  });
});
