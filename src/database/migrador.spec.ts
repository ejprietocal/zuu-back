import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { esMigracionDeDatosDemo, leerMigraciones } from './migrador.js';
import { esRetiroDeComisiones, excluirDelEsquemaDeDemo } from './datos-demo/base-temporal.js';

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

describe('migraciones de la Entrega 2A (profesionales)', () => {
  const directorio = join(import.meta.dirname, 'migrations');
  const leer = (archivo: string): string => readFileSync(join(directorio, archivo), 'utf8');
  /** Tablas que crea un script (`CREATE TABLE nombre (`). */
  const tablasDe = (sql: string): string[] => [...sql.matchAll(/^CREATE TABLE (\w+) \(/gm)].map((m) => m[1]);
  /** El bloque entre los marcadores `-- >>> NOMBRE` y `-- <<< NOMBRE`. */
  const bloque = (sql: string, nombre: string): string => {
    const m = new RegExp(`-- >>> ${nombre}[^\\n]*\\n([\\s\\S]*?)-- <<< ${nombre}`).exec(sql);
    expect(m, `bloque ${nombre}`).not.toBeNull();
    return m![1];
  };

  it('0001, 0002 y 0100 están congeladas (sha256 del .up.sql): no regeneres la 0100 con db:sql-demo', () => {
    // Si falla: restaura el archivo con `git checkout -- <archivo>`. Para cambiar datos de demostración agrega una
    // migración nueva `NNNN_*_datos_demo` (las bases ya desplegadas no vuelven a aplicar una migración editada).
    const sha = (archivo: string): string =>
      createHash('sha256')
        .update(readFileSync(join(directorio, archivo)))
        .digest('hex');
    expect(sha('0001_inicial.up.sql')).toBe('ee01ef26511ee4906e0c3d9c367556a4fa7bf717dcbb699a7cfe8e9fc922d8a7');
    expect(sha('0002_aliados_auditoria.up.sql')).toBe(
      'd73c72f744e19c1e04866b9bf9edf01043cf9807154eaea94f17a192cfe1a7c6',
    );
    expect(sha('0100_datos_demo.up.sql')).toBe('8995022dbe6a23db6902dc61f092e9b264b5d6bb3b1e379e77392ca81d206f4e');
  });

  it('la 0100.down vacía TODAS las tablas de negocio de las migraciones de esquema (si no, TRUNCATE falla por las FK)', async () => {
    const migraciones = await leerMigraciones(directorio, () => false);
    const esquema = migraciones.filter((m) => !esMigracionDeDatosDemo(`${m.version}_${m.nombre}.up.sql`));
    // `membresia_config` es la configuración general (una sola fila): la 0100.down no la vacía. Tampoco la configuración ni
    // las diapositivas del carrusel de la portada (0011: no tienen FK a tablas de negocio); sí sus fotos subidas (FK a usuarios).
    const referencia = ['roles', 'permisos', 'roles_permisos', 'membresia_config', 'portada_config', 'portada_slides'];
    const tablas = esquema.flatMap((m) => tablasDe(m.up)).filter((t) => !referencia.includes(t));
    const truncadas = [...leer('0100_datos_demo.down.sql').matchAll(/public\.(\w+)/g)].map((m) => m[1]);
    expect(tablas).toEqual(expect.arrayContaining(['profesional_municipios', 'profesional_contactos']));
    expect(tablas.filter((t) => !truncadas.includes(t))).toEqual([]);
  });

  it('el relleno de fichas heredadas es idéntico en la 0003 y en la 0101', () => {
    const en0003 = bloque(leer('0003_profesionales_ficha.up.sql'), 'RELLENO_DE_FICHAS_HEREDADAS');
    const en0101 = bloque(leer('0101_profesionales_datos_demo.up.sql'), 'RELLENO_DE_FICHAS_HEREDADAS');
    expect(en0003.trim().length).toBeGreaterThan(500);
    expect(en0101).toBe(en0003);
  });

  it('la 0101 es una migración de datos de demostración (el migrador la omite con INCLUIR_DATOS_DEMO=false) y la 0003 no', () => {
    expect(esMigracionDeDatosDemo('0101_profesionales_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0003_profesionales_ficha.up.sql')).toBe(false);
  });

  it('la 0003 corre antes que la 0100 congelada y la 0101 después', async () => {
    const v = (await leerMigraciones(directorio, () => false)).map((m) => m.version);
    expect(v.indexOf('0003')).toBeGreaterThan(v.indexOf('0002'));
    expect(v.indexOf('0003')).toBeLessThan(v.indexOf('0100'));
    expect(v.indexOf('0101')).toBeGreaterThan(v.indexOf('0100'));
  });

  it('toda columna NOT NULL que agrega la 0003 tiene DEFAULT (la 0100 inserta sin ellas en una base nueva)', () => {
    const up = leer('0003_profesionales_ficha.up.sql');
    const agregadas = [...up.matchAll(/^\s*ADD COLUMN (\w+)\s+([^\n]*?),?\s*$/gm)].map((m) => ({
      nombre: m[1],
      definicion: m[2],
    }));
    expect(agregadas.length).toBeGreaterThan(15);
    for (const c of agregadas.filter((x) => /NOT NULL/.test(x.definicion)))
      expect(c.definicion, c.nombre).toMatch(/DEFAULT/);
  });

  it('toda tabla con updated_at creada por una migración de esquema posterior a la 0001 tiene su trigger *_set_updated_at', async () => {
    // El bloque DO de la 0001 solo recorrió las tablas que existían entonces: las nuevas deben crear el suyo.
    const migraciones = await leerMigraciones(directorio, () => false);
    const posteriores = migraciones.filter(
      (m) => m.version !== '0001' && !esMigracionDeDatosDemo(`${m.version}_${m.nombre}.up.sql`),
    );
    expect(posteriores.map((m) => m.version)).toContain('0003');
    for (const m of posteriores) {
      for (const tabla of tablasDe(m.up)) {
        const cuerpo = new RegExp(`CREATE TABLE ${tabla} \\(([\\s\\S]*?)\\n\\);`).exec(m.up)?.[1] ?? '';
        if (/\bupdated_at\b/.test(cuerpo))
          expect(m.up, `${m.version} ${tabla}`).toMatch(new RegExp(`${tabla}_set_updated_at`));
      }
    }
  });

  it('las reversiones de la 0003 quitan lo que ella crea', () => {
    const down = leer('0003_profesionales_ficha.down.sql');
    for (const tabla of ['profesional_contactos', 'profesional_municipios']) {
      expect(down).toMatch(new RegExp(`DROP TABLE IF EXISTS ${tabla};`));
    }
    expect(down).toMatch(/DROP TRIGGER IF EXISTS profesionales_invariantes/);
    expect(down).toMatch(/DROP FUNCTION IF EXISTS profesionales_invariantes\(\)/);
    for (const columna of ['especialidad_codigo', 'ficha_completa', 'verificado_en']) {
      expect(down).toMatch(new RegExp(`DROP COLUMN IF EXISTS ${columna}`));
    }
  });
});

describe('migraciones de Experiencias (0004 esquema y 0102 datos de demostración)', () => {
  const directorio = join(import.meta.dirname, 'migrations');
  const leer = (archivo: string): string => readFileSync(join(directorio, archivo), 'utf8');

  it('la 0102 es una migración de datos de demostración (el migrador la omite con INCLUIR_DATOS_DEMO=false) y la 0004 no', () => {
    expect(esMigracionDeDatosDemo('0102_experiencias_datos_demo.up.sql')).toBe(true);
    expect(esMigracionDeDatosDemo('0004_experiencias.up.sql')).toBe(false);
  });

  it('la 0004 corre antes que la 0100 congelada y la 0102 después de la 0100 y la 0101', async () => {
    const v = (await leerMigraciones(directorio, () => false)).map((m) => m.version);
    expect(v.indexOf('0004')).toBeGreaterThan(v.indexOf('0003'));
    expect(v.indexOf('0004')).toBeLessThan(v.indexOf('0100'));
    expect(v.indexOf('0102')).toBeGreaterThan(v.indexOf('0101'));
  });

  it('la 0004 solo crea tablas nuevas y agrega el rol anfitrion: no toca columnas de tablas existentes', () => {
    const up = leer('0004_experiencias.up.sql');
    const creadas = [...up.matchAll(/^CREATE TABLE (\w+) \(/gm)].map((m) => m[1]);
    expect(creadas).toEqual(['establecimientos', 'experiencias', 'experiencia_solicitudes', 'establecimiento_eventos']);
    expect(up).not.toMatch(/ALTER TABLE (usuarios|aliados|municipios|profesionales|productos)\b/);
    expect(up).toMatch(/'anfitrion'/);
  });

  it('las reversiones quitan lo que la 0004 crea y la 0102 solo borra por id', () => {
    const down = leer('0004_experiencias.down.sql');
    for (const tabla of ['establecimiento_eventos', 'experiencia_solicitudes', 'experiencias', 'establecimientos'])
      expect(down).toMatch(new RegExp(`DROP TABLE IF EXISTS ${tabla};`));
    expect(down).toMatch(/DELETE FROM roles WHERE codigo = 'anfitrion'/);
    expect(down).toMatch(/roles_codigo_check/);
    expect(leer('0102_experiencias_datos_demo.down.sql')).not.toMatch(/TRUNCATE/i);
  });

  it('el rol anfitrion existe en el CHECK de roles y en la lista de roles del código', async () => {
    const { ROLES } = await import('../common/types/rol.js');
    expect(ROLES).toContain('anfitrion');
    expect(leer('0004_experiencias.up.sql')).toMatch(/CHECK \(codigo IN \([^)]*'anfitrion'\)\)/);
  });
});

describe('retiro de comisiones (migración 0103)', () => {
  const directorio = join(import.meta.dirname, 'migrations');
  const leer = (archivo: string): string => readFileSync(join(directorio, archivo), 'utf8');

  it('corre DESPUÉS de la 0100 congelada (que aún inserta en las tablas de comisiones) y no es de datos de demostración', async () => {
    const v = (await leerMigraciones(directorio, () => false)).map((m) => m.version);
    expect(v.indexOf('0103')).toBeGreaterThan(v.indexOf('0100'));
    expect(v.indexOf('0103')).toBeGreaterThan(v.indexOf('0102'));
    expect(esMigracionDeDatosDemo('0103_retirar_comisiones.up.sql')).toBe(false);
  });

  it('el .up borra las tres tablas (comisiones antes que liquidaciones), los permisos y los textos de rol', () => {
    const up = leer('0103_retirar_comisiones.up.sql');
    const drops = [...up.matchAll(/^DROP TABLE IF EXISTS (\w+);/gm)].map((m) => m[1]);
    expect(drops).toEqual(['comisiones', 'liquidaciones', 'comision_config']);
    expect(up).toMatch(/DELETE FROM roles_permisos[\s\S]*comisiones\.%/);
    expect(up).toMatch(/DELETE FROM permisos WHERE codigo LIKE 'comisiones\.%'/);
    // no hay BEGIN/COMMIT (corre dentro de la transacción del migrador) ni se toca ninguna otra tabla de negocio
    expect(up).not.toMatch(/^\s*(BEGIN|COMMIT)\b/im);
    expect(up).not.toMatch(/DROP TABLE IF EXISTS (pedidos|pagos|aliados|usuarios)\b/);
  });

  it('el .down recrea las tres tablas que la 0100.down necesita para su TRUNCATE (reversión encadenada)', () => {
    const down = leer('0103_retirar_comisiones.down.sql');
    const creadas = [...down.matchAll(/^CREATE TABLE (\w+) \(/gm)].map((m) => m[1]);
    expect(creadas.sort()).toEqual(['comision_config', 'comisiones', 'liquidaciones']);
    const truncadas = [...leer('0100_datos_demo.down.sql').matchAll(/public\.(\w+)/g)].map((m) => m[1]);
    for (const tabla of creadas) expect(truncadas, tabla).toContain(tabla);
  });

  it('el generador histórico del SQL de demostración omite la 0103 y las migraciones de datos al preparar su esquema', () => {
    expect(esRetiroDeComisiones('0103_retirar_comisiones.up.sql')).toBe(true);
    expect(esRetiroDeComisiones('0100_datos_demo.up.sql')).toBe(false);
    for (const omitida of [
      '0100_datos_demo.up.sql',
      '0101_profesionales_datos_demo.up.sql',
      '0103_retirar_comisiones.up.sql',
    ])
      expect(excluirDelEsquemaDeDemo(omitida), omitida).toBe(true);
    for (const aplicada of ['0001_inicial.up.sql', '0002_aliados_auditoria.up.sql', '0004_experiencias.up.sql'])
      expect(excluirDelEsquemaDeDemo(aplicada), aplicada).toBe(false);
  });

  it('el código de la aplicación ya no menciona las tablas de comisiones (solo el generador histórico y la migración)', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const raiz = join(import.meta.dirname, '..');
    const archivos: string[] = [];
    const recorrer = (dir: string): void => {
      for (const nombre of readdirSync(dir)) {
        const ruta = join(dir, nombre);
        if (statSync(ruta).isDirectory()) recorrer(ruta);
        else if (ruta.endsWith('.ts') && !ruta.endsWith('.spec.ts')) archivos.push(ruta);
      }
    };
    recorrer(raiz);
    const permitidos = [
      join(raiz, 'database', 'datos-demo'), // generador histórico: su esquema temporal conserva las tablas
      join(raiz, 'database', 'seeds'), // el seed las omite si no existen (la 0103 las borra)
    ];
    const infractores = archivos
      .filter((a) => !permitidos.some((p) => a.startsWith(p)))
      .filter((a) =>
        /FROM comisiones|INTO comisiones|FROM liquidaciones|INTO liquidaciones|comision_config/.test(
          readFileSync(a, 'utf8'),
        ),
      );
    expect(infractores).toEqual([]);
  });
});
