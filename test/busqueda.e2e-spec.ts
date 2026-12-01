/**
 * Pruebas e2e del buscador y los filtros del marketplace: `GET /catalogo/sugerencias`, `GET /productos/facetas` y los
 * filtros nuevos de `GET /productos` (rango de precio, marca, municipio del proveedor, orden por costo total y la regla
 * de texto por palabras). Base desechable con el juego pequeño (30 productos, 7 tiendas; campo-verde está pendiente).
 * Solo lee.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { API, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';

const base = await crearBaseDesechable('busqueda');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e del buscador.\n');
}

interface Producto {
  id: string;
  slug: string;
  nombre: string;
  marca: string;
  categoriaSlug: string;
  aliado: { slug: string; municipioId: string };
  unidades: { precio: number }[];
  cubreMunicipio?: boolean;
  costoEnvioEstimado?: number;
}
interface Pagina {
  data: Producto[];
  meta: { total: number };
}

interface Tienda {
  id: string;
  slug: string;
  total: number;
  municipioNombre: string;
  departamentoNombre: string;
}

const precioDesde = (p: Producto) => Math.min(...p.unidades.map((u) => u.precio));

describe.skipIf(!base)('Buscador y filtros (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const municipios: Record<string, string> = {};
  const departamentos: Record<string, string> = {};

  const productos = async (consulta: string): Promise<Pagina> =>
    (await http.get(`${API}/productos?perPage=100&${consulta}`).expect(200)).body as Pagina;

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    for (const m of (await http.get(`${API}/municipios`).expect(200)).body as { id: string; nombre: string }[]) {
      municipios[m.nombre] = m.id;
    }
    for (const d of (await http.get(`${API}/departamentos`).expect(200)).body as { id: string; nombre: string }[]) {
      departamentos[d.nombre] = d.id;
    }
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  describe('GET /catalogo/sugerencias', () => {
    it('sugiere cada producto una vez, con sus proveedores y el menor precio, más categorías y el total', async () => {
      const res = await http.get(`${API}/catalogo/sugerencias?q=huevos`).expect(200);
      const huevoAA = res.body.productos.find((p: { nombre: string }) => p.nombre === 'Huevo AA');
      expect(huevoAA).toMatchObject({ proveedores: 3, precioDesde: 16_500, categoriaSlug: 'avicultura' });
      expect(res.body.productos.filter((p: { nombre: string }) => p.nombre === 'Huevo AA')).toHaveLength(1);
      // Los que empiezan por lo buscado van primero.
      expect(res.body.productos[0].nombre).toMatch(/^Huevo/);

      const completa = await productos('q=huevos');
      expect(res.body.totalProductos).toBe(completa.meta.total);
      expect(res.body.categorias[0]).toMatchObject({ slug: 'avicultura', coincideNombre: false });
      expect(res.body.categorias[0].total).toBeGreaterThan(0);
      expect(res.body.q).toBe('huevos');
    });

    it('encuentra tiendas por nombre y categorías por su nombre, sin tildes', async () => {
      const tiendas = await http.get(`${API}/catalogo/sugerencias?q=ESPERANZA`).expect(200);
      expect(tiendas.body.tiendas.map((t: { slug: string }) => t.slug)).toEqual(['la-esperanza']);
      expect(tiendas.body.tiendas[0]).toMatchObject({ municipioNombre: 'Medellín', departamentoNombre: 'Antioquia' });

      const categoria = await http.get(`${API}/catalogo/sugerencias?q=piscicultura`).expect(200);
      expect(categoria.body.categorias[0]).toMatchObject({ slug: 'piscicultura', coincideNombre: true });
    });

    it('no sugiere lo que el público no ve (tienda pendiente)', async () => {
      const res = await http.get(`${API}/catalogo/sugerencias?q=campo verde`).expect(200);
      expect(res.body.tiendas).toEqual([]);
    });

    it('respeta el límite y responde vacío con menos de 2 letras', async () => {
      const uno = await http.get(`${API}/catalogo/sugerencias?q=concentrado&limite=1`).expect(200);
      expect(uno.body.productos).toHaveLength(1);
      const corto = await http.get(`${API}/catalogo/sugerencias?q=h`).expect(200);
      expect(corto.body).toEqual({ q: 'h', totalProductos: 0, productos: [], categorias: [], tiendas: [] });
      const nada = await http.get(`${API}/catalogo/sugerencias`).expect(200);
      expect(nada.body.productos).toEqual([]);
    });

    it('valida la consulta', async () => {
      const res = await http.get(`${API}/catalogo/sugerencias?q=${'x'.repeat(101)}&limite=50`).expect(400);
      expect(res.body.codigo).toBe('VALIDACION_FALLIDA');
      expect(Object.keys(res.body.detalles)).toEqual(expect.arrayContaining(['q', 'limite']));
    });
  });

  describe('GET /productos: texto por palabras', () => {
    it('cada palabra en cualquier orden, sin palabras vacías y con plurales sencillos', async () => {
      const a = await productos('q=concentrado cerdo');
      const b = await productos('q=concentrados para cerdos');
      const c = await productos('q=cerdo concentrado');
      expect(a.data.map((p) => p.nombre).sort()).toEqual([
        'Concentrado cerdo ceba',
        'Concentrado cerdo levante',
        'Concentrado cerdo levante',
      ]);
      expect(b.data.map((p) => p.id).sort()).toEqual(a.data.map((p) => p.id).sort());
      expect(c.meta.total).toBe(a.meta.total);
    });

    it('con texto, la relevancia pone primero los nombres que empiezan por lo buscado', async () => {
      const res = await productos('q=huevo');
      const primeros = res.data.slice(0, 4).map((p) => p.nombre);
      expect(primeros.every((n) => n.startsWith('Huevo'))).toBe(true);
    });
  });

  describe('GET /productos: filtros nuevos', () => {
    it('rango de precio sobre el «precio desde» (un rango invertido se corrige)', async () => {
      const res = await productos('precioMin=100000&precioMax=150000');
      expect(res.meta.total).toBeGreaterThan(0);
      for (const p of res.data) expect(precioDesde(p)).toBeGreaterThanOrEqual(100_000);
      for (const p of res.data) expect(precioDesde(p)).toBeLessThanOrEqual(150_000);
      const invertido = await productos('precioMin=150000&precioMax=100000');
      expect(invertido.meta.total).toBe(res.meta.total);
    });

    it('marca exacta sin distinguir mayúsculas ni tildes', async () => {
      const res = await productos('marca=linea roja');
      expect(res.data.map((p) => p.marca)).toEqual(['Línea Roja']);
      expect((await productos('marca=AgroFert')).meta.total).toBe(3);
    });

    it('municipio del proveedor', async () => {
      const res = await productos(`municipioProveedor=${municipios['Rionegro']}`);
      expect(res.meta.total).toBeGreaterThan(0);
      expect(new Set(res.data.map((p) => p.aliado.slug))).toEqual(new Set(['san-isidro']));
    });

    it('orden por costo total hasta el municipio de entrega: los que no llegan van al final', async () => {
      const res = await productos(`q=huevo aa&municipio=${municipios['Rionegro']}&orden=costo_total`);
      const totales = res.data.map((p) => (p.cubreMunicipio ? precioDesde(p) + (p.costoEnvioEstimado ?? 0) : null));
      const llegan = totales.filter((t): t is number => t !== null);
      expect(llegan).toEqual([...llegan].sort((x, y) => x - y));
      expect(totales.indexOf(null) === -1 || totales.slice(totales.indexOf(null)).every((t) => t === null)).toBe(true);
      // San Isidro está en Rionegro (envío 8.000): 16.500 + 8.000 gana a La Esperanza (16.900 + 20.000).
      expect(res.data[0].aliado.slug).toBe('san-isidro');
    });

    it('costo_total sin municipio ordena por precio', async () => {
      const res = await productos('categoria=avicultura&orden=costo_total');
      const precios = res.data.map(precioDesde);
      expect(precios).toEqual([...precios].sort((x, y) => x - y));
    });

    it('varios proveedores: productos de cualquiera de ellos (y se suma a `aliado`)', async () => {
      const tiendas = (await http.get(`${API}/productos/facetas`).expect(200)).body.tiendas as Tienda[];
      const t = (slug: string) => tiendas.find((x) => x.slug === slug)!;
      const dos = await productos(`aliados=${t('san-isidro').id},${t('la-esperanza').id}`);
      expect(new Set(dos.data.map((p) => p.aliado.slug))).toEqual(new Set(['san-isidro', 'la-esperanza']));
      expect(dos.meta.total).toBe(t('san-isidro').total + t('la-esperanza').total);

      const mezcla = await productos(`aliado=${t('granja-cundi').id}&aliados=${t('san-isidro').id}`);
      expect(new Set(mezcla.data.map((p) => p.aliado.slug))).toEqual(new Set(['granja-cundi', 'san-isidro']));
      expect((await productos('aliados=')).meta.total).toBe((await productos('')).meta.total);

      const malo = await http.get(`${API}/productos?aliados=x,${t('san-isidro').id}`).expect(400);
      expect(Object.keys(malo.body.detalles)).toContain('aliados');
    });

    it('valida los filtros nuevos', async () => {
      const res = await http
        .get(`${API}/productos?precioMin=-5&precioMax=mucho&municipioProveedor=x&orden=barato`)
        .expect(400);
      expect(Object.keys(res.body.detalles)).toEqual(
        expect.arrayContaining(['precioMin', 'precioMax', 'municipioProveedor', 'orden']),
      );
    });
  });

  describe('GET /productos/facetas', () => {
    it('no se confunde con el slug de un producto y su total coincide con el listado', async () => {
      const res = await http.get(`${API}/productos/facetas?q=concentrado`).expect(200);
      expect(res.body.total).toBe((await productos('q=concentrado')).meta.total);
      expect(Object.keys(res.body).sort()).toEqual(
        ['categorias', 'departamentos', 'marcas', 'municipios', 'precio', 'tiendas', 'total'].sort(),
      );
    });

    it('cada faceta ignora su propio filtro y aplica los demás', async () => {
      const res = await http.get(`${API}/productos/facetas?categoria=avicultura`).expect(200);
      const total = (await productos('categoria=avicultura')).meta.total;
      expect(res.body.total).toBe(total);
      // Categorías: se ven todas (no solo avicultura), con su conteo.
      expect(res.body.categorias.length).toBeGreaterThan(1);
      expect(res.body.categorias.find((c: { slug: string }) => c.slug === 'avicultura').total).toBe(total);
      // Tiendas y marcas: solo las de avicultura.
      const tiendas = res.body.tiendas.map((t: { slug: string }) => t.slug).sort();
      expect(tiendas).toEqual(['granja-cundi', 'la-esperanza', 'san-isidro']);
      expect(res.body.tiendas.reduce((s: number, t: { total: number }) => s + t.total, 0)).toBe(total);
      expect(res.body.marcas.every((m: { nombre: string }) => m.nombre !== '')).toBe(true);
    });

    it('tiendas ignora el filtro de proveedores, dice dónde está cada una y siempre trae las elegidas', async () => {
      const libre = (await http.get(`${API}/productos/facetas`).expect(200)).body as { tiendas: Tienda[] };
      const t = (slug: string) => libre.tiendas.find((x) => x.slug === slug)!;
      const res = await http.get(`${API}/productos/facetas?aliados=${t('san-isidro').id},${t('la-esperanza').id}`).expect(200);
      expect(res.body.tiendas.map((x: Tienda) => x.slug).sort()).toEqual(libre.tiendas.map((x) => x.slug).sort());
      expect(res.body.total).toBe(t('san-isidro').total + t('la-esperanza').total);
      expect(t('san-isidro')).toMatchObject({ municipioNombre: 'Rionegro', departamentoNombre: 'Antioquia' });

      // Elegida pero sin productos con los demás filtros: viene igual, con 0, para poder quitarla.
      const vacia = await http.get(`${API}/productos/facetas?q=nada-de-esto-existe&aliados=${t('san-isidro').id}`).expect(200);
      expect(vacia.body.tiendas).toEqual([expect.objectContaining({ slug: 'san-isidro', total: 0, municipioNombre: 'Rionegro' })]);
    });

    it('ubicación del proveedor: departamentos sin su filtro y municipios del departamento elegido', async () => {
      const res = await http.get(`${API}/productos/facetas?departamento=${departamentos['Antioquia']}`).expect(200);
      expect(res.body.departamentos.map((d: { nombre: string }) => d.nombre)).toEqual(
        expect.arrayContaining(['Antioquia', 'Santander']),
      );
      const nombres = res.body.municipios.map((m: { nombre: string }) => m.nombre).sort();
      expect(nombres).toEqual(['Medellín', 'Rionegro', 'Santa Rosa de Osos']);
      expect(res.body.municipios.every((m: { departamentoId: string }) => m.departamentoId === departamentos['Antioquia'])).toBe(
        true,
      );
    });

    it('el rango de precio ignora el filtro de precio', async () => {
      const libre = await http.get(`${API}/productos/facetas`).expect(200);
      const filtrado = await http.get(`${API}/productos/facetas?precioMax=20000`).expect(200);
      expect(filtrado.body.precio).toEqual(libre.body.precio);
      expect(libre.body.precio.min).toBeLessThan(libre.body.precio.max);
      expect(filtrado.body.total).toBeLessThan(libre.body.total);
      const nada = await http.get(`${API}/productos/facetas?q=nada-de-esto-existe`).expect(200);
      expect(nada.body).toMatchObject({ total: 0, precio: { min: null, max: null }, tiendas: [], marcas: [] });
    });

    it('valida los mismos filtros que el listado; la paginación y el orden se ignoran', async () => {
      const res = await http.get(`${API}/productos/facetas?precioMin=-1&departamento=x`).expect(400);
      expect(Object.keys(res.body.detalles)).toEqual(expect.arrayContaining(['precioMin', 'departamento']));
      const libre = await http.get(`${API}/productos/facetas`).expect(200);
      const conPagina = await http.get(`${API}/productos/facetas?page=0&perPage=500&orden=barato`).expect(200);
      expect(conPagina.body.total).toBe(libre.body.total);
      // `ids=` vacío no deja pasar ninguno, como en el listado.
      expect((await http.get(`${API}/productos/facetas?ids=`).expect(200)).body.total).toBe(0);
    });

    it('Swagger documenta los endpoints nuevos', async () => {
      const res = await http.get('/api/docs-json').expect(200);
      expect(Object.keys(res.body.paths)).toEqual(
        expect.arrayContaining([`${API}/catalogo/sugerencias`, `${API}/productos/facetas`]),
      );
    });
  });
});
