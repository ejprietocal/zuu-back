/**
 * Pruebas e2e del catálogo propio de cada tienda (docs/contrato-catalogo.md): secciones, asignación de productos,
 * importación por archivo (con el límite de publicaciones del plan), exportación y la vitrina pública por secciones.
 * Escriben datos, así que corren contra una BASE DESECHABLE (ver `helpers/base-desechable.ts`), sembrada con el juego
 * pequeño y sin la 0108 (las secciones de demostración tienen su propia prueba en `migraciones-catalogo.e2e-spec.ts`).
 *
 *   docker compose up -d && npm run test:e2e -- test/catalogo-tienda.e2e-spec.ts
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { API, iniciarSesion, levantarApp } from './helpers/app-e2e.js';
import { crearBaseDesechable } from './helpers/base-desechable.js';
import { crearPlan, darMembresia, exigirMembresia } from './helpers/membresias.js';

const base = await crearBaseDesechable('catalogo');
if (!base) {
  // oxlint-disable-next-line no-console
  console.warn('\n[e2e] No se pudo crear la base desechable: se omiten las pruebas e2e del catálogo por tienda.\n');
}

interface Seccion {
  id: string;
  nombre: string;
  orden: number;
  productos: number;
  activos: number;
  creadoEn: string;
  actualizadoEn: string;
}
interface Producto {
  id: string;
  slug: string;
  nombre: string;
  aliadoId: string;
  activo: boolean;
  imagen: string | null;
  seccionId: string | null;
  categoriaId: string;
  grupoComparacion: string;
  unidades: {
    nombre: string;
    abreviatura: string;
    precio: number;
    inventario: { cantidad: number; umbralBajo: number };
  }[];
}
interface FilaImportada {
  fila: number;
  nombre: string;
  estado: 'creado' | 'oculto' | 'error';
  productoId?: string;
  errores?: Record<string, string>;
}

describe.skipIf(!base)('Catálogo por tienda (e2e, base desechable)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tokens: Record<string, string> = {};
  const conToken = (quien: string) => ({ Authorization: `Bearer ${tokens[quien]}` });
  const ids: Record<string, string> = {};
  const secciones: Record<string, string> = {};

  const sql = async <T>(texto: string, parametros: unknown[] = []): Promise<T[]> =>
    (await base!.pool.query(texto, parametros)).rows as T[];
  const misSecciones = async (quien = 'ricardo'): Promise<Seccion[]> =>
    (await http.get(`${API}/mi-tienda/catalogo/secciones`).set(conToken(quien)).expect(200)).body as Seccion[];
  const productoDe = async (id: string): Promise<Producto> =>
    (await http.get(`${API}/mi-tienda/productos/${id}`).set(conToken('ricardo')).expect(200)).body as Producto;

  const fila = (n: number, extra: Record<string, unknown> = {}) => ({
    fila: n,
    nombre: `Producto importado ${n}`,
    categoria: 'Avicultura',
    seccion: 'Importados',
    unidad: 'Bulto 40 kg',
    precio: 50_000 + n,
    existencias: 10,
    marca: 'Marca prueba',
    descripcion: 'Cargado desde un archivo.',
    imagen: null,
    ...extra,
  });

  beforeAll(async () => {
    app = await levantarApp(base!.nombre);
    http = request(app.getHttpServer());
    tokens.ricardo = await iniciarSesion(app, 'ricardo@san-isidro.demo.zuagroo.test');
    tokens.sandra = await iniciarSesion(app, 'sandra@rio-bravo.demo.zuagroo.test');
    tokens.comprador = await iniciarSesion(app, 'carlos@demo.zuagroo.test');
    tokens.admin = await iniciarSesion(app, 'admin@demo.zuagroo.test');
    ids.sanIsidro = (await sql<{ id: string }>(`SELECT id FROM aliados WHERE slug = 'san-isidro'`))[0].id;
    ids.ricardo = (
      await sql<{ id: string }>(`SELECT id FROM usuarios WHERE email = 'ricardo@san-isidro.demo.zuagroo.test'`)
    )[0].id;
    const [huevo] = await sql<{ id: string }>(`SELECT id FROM productos WHERE aliado_id = $1 AND nombre = 'Huevo AA'`, [
      ids.sanIsidro,
    ]);
    ids.huevoAA = huevo.id;
    ids.huevoA = (
      await sql<{ id: string }>(`SELECT id FROM productos WHERE aliado_id = $1 AND nombre = 'Huevo A'`, [ids.sanIsidro])
    )[0].id;
    ids.bandeja = (
      await sql<{ id: string }>(`SELECT id FROM productos WHERE aliado_id = $1 AND nombre LIKE 'Bandeja%'`, [
        ids.sanIsidro,
      ])
    )[0].id;
    ids.alevino = (
      await sql<{ id: string }>(
        `SELECT p.id FROM productos p JOIN aliados a ON a.id = p.aliado_id WHERE a.slug = 'rio-bravo' LIMIT 1`,
      )
    )[0].id;
    ids.avicultura = (await sql<{ id: string }>(`SELECT id FROM categorias WHERE slug = 'avicultura'`))[0].id;
  });

  afterAll(async () => {
    await app?.close();
    await base?.destruir();
  });

  // ───────────────────────── permisos ─────────────────────────

  describe('permisos', () => {
    const rutas: [string, string][] = [
      ['get', '/mi-tienda/catalogo/secciones'],
      ['post', '/mi-tienda/catalogo/secciones'],
      ['put', '/mi-tienda/catalogo/secciones/orden'],
      ['patch', '/mi-tienda/catalogo/secciones/algo'],
      ['delete', '/mi-tienda/catalogo/secciones/algo'],
      ['put', '/mi-tienda/catalogo/asignacion'],
      ['post', '/mi-tienda/catalogo/importar'],
      ['get', '/mi-tienda/catalogo/exportar'],
    ];
    const llamar = (metodo: string, ruta: string) =>
      (http as unknown as Record<string, (r: string) => request.Test>)[metodo](`${API}${ruta}`);

    it.each(rutas)('%s %s sin token responde NO_AUTENTICADO (401)', async (metodo, ruta) => {
      expect((await llamar(metodo, ruta).expect(401)).body.codigo).toBe('NO_AUTENTICADO');
    });

    it.each(rutas)('%s %s con un comprador o un administrador responde SIN_PERMISO (403)', async (metodo, ruta) => {
      for (const quien of ['comprador', 'admin']) {
        const res = await llamar(metodo, ruta).set(conToken(quien)).send({}).expect(403);
        expect(res.body.codigo).toBe('SIN_PERMISO');
      }
    });
  });

  // ───────────────────────── secciones ─────────────────────────

  describe('secciones', () => {
    it('una tienda sin secciones devuelve la lista vacía', async () => {
      expect(await misSecciones()).toEqual([]);
    });

    it('crea secciones al final del orden, con el nombre limpio', async () => {
      const a = await http
        .post(`${API}/mi-tienda/catalogo/secciones`)
        .set(conToken('ricardo'))
        .send({ nombre: '  Huevos  ' })
        .expect(201);
      expect(a.body).toMatchObject({ nombre: 'Huevos', orden: 1, productos: 0, activos: 0 });
      secciones.huevos = a.body.id;
      for (const nombre of ['Concentrados   y sales', 'Empaques']) {
        const r = await http
          .post(`${API}/mi-tienda/catalogo/secciones`)
          .set(conToken('ricardo'))
          .send({ nombre })
          .expect(201);
        secciones[nombre.split(' ')[0].toLowerCase()] = r.body.id;
      }
      expect((await misSecciones()).map((s) => [s.nombre, s.orden])).toEqual([
        ['Huevos', 1],
        ['Concentrados y sales', 2],
        ['Empaques', 3],
      ]);
    });

    it('no repite nombres (sin distinguir mayúsculas ni tildes): SECCION_DUPLICADA (409)', async () => {
      for (const nombre of ['HUEVOS', 'Huévos', 'empaques']) {
        const r = await http
          .post(`${API}/mi-tienda/catalogo/secciones`)
          .set(conToken('ricardo'))
          .send({ nombre })
          .expect(409);
        expect(r.body).toEqual({
          codigo: 'SECCION_DUPLICADA',
          mensaje: 'Ya tienes una sección con ese nombre.',
          detalles: { nombre: 'Ya existe en tu tienda' },
        });
      }
      // Otra tienda sí puede usar el mismo nombre.
      await http
        .post(`${API}/mi-tienda/catalogo/secciones`)
        .set(conToken('sandra'))
        .send({ nombre: 'Huevos' })
        .expect(201);
    });

    it('valida el nombre con detalles por campo (VALIDACION_FALLIDA)', async () => {
      for (const nombre of ['', ' a ', 'x'.repeat(41)]) {
        const r = await http
          .post(`${API}/mi-tienda/catalogo/secciones`)
          .set(conToken('ricardo'))
          .send({ nombre })
          .expect(400);
        expect(r.body.codigo).toBe('VALIDACION_FALLIDA');
        expect(Object.keys(r.body.detalles)).toEqual(['nombre']);
      }
      await http.post(`${API}/mi-tienda/catalogo/secciones`).set(conToken('ricardo')).send({}).expect(400);
    });

    it('renombra, sin chocar con otra sección y solo las propias (SECCION_NO_ENCONTRADA)', async () => {
      const r = await http
        .patch(`${API}/mi-tienda/catalogo/secciones/${secciones.concentrados}`)
        .set(conToken('ricardo'))
        .send({ nombre: 'Concentrados' })
        .expect(200);
      expect(r.body).toMatchObject({ id: secciones.concentrados, nombre: 'Concentrados', orden: 2 });
      // Cambiar solo mayúsculas del propio nombre está permitido.
      await http
        .patch(`${API}/mi-tienda/catalogo/secciones/${secciones.concentrados}`)
        .set(conToken('ricardo'))
        .send({ nombre: 'CONCENTRADOS' })
        .expect(200);
      await http
        .patch(`${API}/mi-tienda/catalogo/secciones/${secciones.concentrados}`)
        .set(conToken('ricardo'))
        .send({ nombre: 'Concentrados' })
        .expect(200);
      expect(
        (
          await http
            .patch(`${API}/mi-tienda/catalogo/secciones/${secciones.concentrados}`)
            .set(conToken('ricardo'))
            .send({ nombre: 'huevos' })
            .expect(409)
        ).body.codigo,
      ).toBe('SECCION_DUPLICADA');
      for (const id of ['no-es-uuid', '00000000-0000-4000-8000-000000000000']) {
        const n = await http
          .patch(`${API}/mi-tienda/catalogo/secciones/${id}`)
          .set(conToken('ricardo'))
          .send({ nombre: 'Otra' })
          .expect(404);
        expect(n.body.codigo).toBe('SECCION_NO_ENCONTRADA');
      }
      // La sección de otra tienda tampoco existe para ricardo.
      const [deSandra] = await misSecciones('sandra');
      await http
        .patch(`${API}/mi-tienda/catalogo/secciones/${deSandra.id}`)
        .set(conToken('ricardo'))
        .send({ nombre: 'Robada' })
        .expect(404);
      await http.delete(`${API}/mi-tienda/catalogo/secciones/${deSandra.id}`).set(conToken('ricardo')).expect(404);
    });

    it('ordena: exige todas las secciones una sola vez', async () => {
      const nuevo = [secciones.empaques, secciones.huevos, secciones.concentrados];
      const r = await http
        .put(`${API}/mi-tienda/catalogo/secciones/orden`)
        .set(conToken('ricardo'))
        .send({ ids: nuevo })
        .expect(200);
      expect((r.body as Seccion[]).map((s) => [s.nombre, s.orden])).toEqual([
        ['Empaques', 1],
        ['Huevos', 2],
        ['Concentrados', 3],
      ]);
      for (const ids of [[secciones.huevos], [secciones.huevos, secciones.huevos, secciones.empaques], ['x']]) {
        const mal = await http
          .put(`${API}/mi-tienda/catalogo/secciones/orden`)
          .set(conToken('ricardo'))
          .send({ ids })
          .expect(400);
        expect(mal.body.codigo).toBe('VALIDACION_FALLIDA');
      }
      const [deSandra] = await misSecciones('sandra');
      await http
        .put(`${API}/mi-tienda/catalogo/secciones/orden`)
        .set(conToken('ricardo'))
        .send({ ids: [secciones.empaques, secciones.huevos, deSandra.id] })
        .expect(400);
      // Vuelve al orden original para el resto de las pruebas.
      await http
        .put(`${API}/mi-tienda/catalogo/secciones/orden`)
        .set(conToken('ricardo'))
        .send({ ids: [secciones.huevos, secciones.concentrados, secciones.empaques] })
        .expect(200);
    });

    it('no deja pasar de 30 secciones por tienda (LIMITE_SECCIONES), ni con creaciones simultáneas', async () => {
      const crear = (nombre: string) =>
        http.post(`${API}/mi-tienda/catalogo/secciones`).set(conToken('sandra')).send({ nombre });
      const respuestas = await Promise.all(Array.from({ length: 31 }, (_, i) => crear(`Lote ${i + 1}`)));
      const creadas = respuestas.filter((r) => r.status === 201).length;
      const rechazadas = respuestas.filter((r) => r.status === 409);
      expect(creadas).toBe(29); // ya tenía «Huevos»
      expect(rechazadas).toHaveLength(2);
      expect(rechazadas[0].body).toEqual({
        codigo: 'LIMITE_SECCIONES',
        mensaje: 'Puedes tener hasta 30 secciones. Une o elimina alguna para crear otra.',
      });
      expect(await misSecciones('sandra')).toHaveLength(30);
    });
  });

  // ───────────────────────── asignación ─────────────────────────

  describe('asignación de productos', () => {
    it('mueve productos de la tienda a una sección y la lista lo cuenta', async () => {
      const r = await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: secciones.huevos, productoIds: [ids.huevoAA, ids.huevoA, ids.huevoA] })
        .expect(200);
      expect(r.body).toEqual({ actualizados: 2 });
      expect((await productoDe(ids.huevoAA)).seccionId).toBe(secciones.huevos);
      expect((await misSecciones()).find((s) => s.id === secciones.huevos)).toMatchObject({ productos: 2, activos: 2 });
      await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: secciones.empaques, productoIds: [ids.bandeja] })
        .expect(200);
    });

    it('filtra mis productos por sección y por «otros» (sin sección)', async () => {
      const en = await http
        .get(`${API}/mi-tienda/productos?seccion=${secciones.huevos}`)
        .set(conToken('ricardo'))
        .expect(200);
      expect((en.body.data as Producto[]).map((p) => p.nombre).sort()).toEqual(['Huevo A', 'Huevo AA']);
      const otros = await http.get(`${API}/mi-tienda/productos?seccion=otros`).set(conToken('ricardo')).expect(200);
      expect((otros.body.data as Producto[]).every((p) => p.seccionId === null)).toBe(true);
      expect(otros.body.meta.total).toBe(2);
      await http.get(`${API}/mi-tienda/productos?seccion=cualquiera`).set(conToken('ricardo')).expect(400);
    });

    it('todo o nada: un producto de otra tienda (404 PRODUCTO_NO_ENCONTRADO) o una sección ajena (404) no mueve nada', async () => {
      const ajeno = await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: secciones.concentrados, productoIds: [ids.huevoAA, ids.alevino] })
        .expect(404);
      expect(ajeno.body.codigo).toBe('PRODUCTO_NO_ENCONTRADO');
      expect((await productoDe(ids.huevoAA)).seccionId).toBe(secciones.huevos);
      const [deSandra] = await misSecciones('sandra');
      const seccionAjena = await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: deSandra.id, productoIds: [ids.huevoAA] })
        .expect(404);
      expect(seccionAjena.body.codigo).toBe('SECCION_NO_ENCONTRADA');
      await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: secciones.huevos, productoIds: [] })
        .expect(400);
    });

    it('la base impide que un producto quede en una sección de otra tienda (FK compuesta)', async () => {
      const [deSandra] = await misSecciones('sandra');
      await expect(
        sql('UPDATE productos SET seccion_id = $1 WHERE id = $2', [deSandra.id, ids.huevoAA]),
      ).rejects.toMatchObject({
        code: '23503',
      });
    });

    it('el formulario de producto acepta la sección: al crear, al editar sin enviarla (no cambia) y con null', async () => {
      const payload = {
        nombre: 'Huevo rojo AA',
        categoriaId: ids.avicultura,
        marca: '',
        descripcion: '',
        grupoComparacion: '',
        activo: true,
        seccionId: secciones.huevos,
        unidades: [
          {
            nombre: 'Cubeta x30',
            abreviatura: 'cubeta',
            precio: 17_000,
            esPrincipal: true,
            cantidad: 5,
            umbralBajo: 1,
            preciosVolumen: [],
          },
        ],
      };
      const creado = (await http.post(`${API}/mi-tienda/productos`).set(conToken('ricardo')).send(payload).expect(201))
        .body as Producto;
      expect(creado.seccionId).toBe(secciones.huevos);
      const { seccionId: _omitida, ...sinSeccion } = payload;
      const editado = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send(sinSeccion)
        .expect(200);
      expect(editado.body.seccionId).toBe(secciones.huevos);
      const sinNada = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send({ ...payload, seccionId: null })
        .expect(200);
      expect(sinNada.body.seccionId).toBeNull();
      const [deSandra] = await misSecciones('sandra');
      const ajena = await http
        .put(`${API}/mi-tienda/productos/${creado.id}`)
        .set(conToken('ricardo'))
        .send({ ...payload, seccionId: deSandra.id })
        .expect(404);
      expect(ajena.body.codigo).toBe('SECCION_NO_ENCONTRADA');
      await http.delete(`${API}/mi-tienda/productos/${creado.id}`).set(conToken('ricardo')).expect(204);
    });

    it('eliminar una sección deja sus productos sin sección (no los borra)', async () => {
      const temporal = await http
        .post(`${API}/mi-tienda/catalogo/secciones`)
        .set(conToken('ricardo'))
        .send({ nombre: 'Temporal' })
        .expect(201);
      await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: temporal.body.id, productoIds: [ids.bandeja] })
        .expect(200);
      await http.delete(`${API}/mi-tienda/catalogo/secciones/${temporal.body.id}`).set(conToken('ricardo')).expect(204);
      expect((await productoDe(ids.bandeja)).seccionId).toBeNull();
      await http.delete(`${API}/mi-tienda/catalogo/secciones/${temporal.body.id}`).set(conToken('ricardo')).expect(404);
      await http.delete(`${API}/mi-tienda/catalogo/secciones/no-es-uuid`).set(conToken('ricardo')).expect(404);
      await http
        .put(`${API}/mi-tienda/catalogo/asignacion`)
        .set(conToken('ricardo'))
        .send({ seccionId: secciones.empaques, productoIds: [ids.bandeja] })
        .expect(200);
    });
  });

  // ───────────────────────── importación ─────────────────────────

  describe('importación por archivo', () => {
    it('crea los productos válidos, las secciones que faltan y responde el resultado por fila', async () => {
      const r = await http
        .post(`${API}/mi-tienda/catalogo/importar`)
        .set(conToken('ricardo'))
        .send({
          filas: [
            fila(2, {
              nombre: 'Vacuna Newcastle',
              categoria: 'avicultura',
              seccion: 'Sanidad',
              unidad: 'Frasco 1000 dosis',
              imagen: 'https://upload.wikimedia.org/vacuna.jpg',
            }),
            fila(3, { nombre: 'Concentrado iniciación', categoria: 'AVICULTURA', seccion: 'concentrados' }),
            fila(4, { nombre: 'Huevo AA', unidad: 'Cubeta x30' }),
            fila(5, { nombre: 'Ab', precio: 0, categoria: 'Peces' }),
            fila(6, { nombre: 'Concentrado iniciación', seccion: 'Concentrados' }),
            fila(7, { nombre: 'Bebedero de niple', seccion: '', existencias: 0 }),
            fila(8, { nombre: 'Desinfectante 5 L', seccion: 'sanidad', marca: null, descripcion: null }),
          ],
        })
        .expect(200);
      expect(r.body.creados).toBe(4);
      expect(r.body.ocultos).toBe(0);
      expect(r.body.conError).toBe(3);
      expect(r.body.seccionesCreadas).toEqual(['Sanidad']);
      const filas = r.body.filas as FilaImportada[];
      expect(filas.map((f) => [f.fila, f.estado])).toEqual([
        [2, 'creado'],
        [3, 'creado'],
        [4, 'error'],
        [5, 'error'],
        [6, 'error'],
        [7, 'creado'],
        [8, 'creado'],
      ]);
      expect(filas[2].errores).toEqual({ nombre: 'Ya tienes «Huevo AA» (Cubeta x30) en tu catálogo.' });
      expect(Object.keys(filas[3].errores!).sort()).toEqual(['categoria', 'nombre', 'precio']);
      expect(filas[4].errores).toEqual({ nombre: 'Repite el producto de la fila 3.' });

      const vacuna = await productoDe(filas[0].productoId!);
      const sanidad = (await misSecciones()).find((s) => s.nombre === 'Sanidad')!;
      expect(vacuna).toMatchObject({
        nombre: 'Vacuna Newcastle',
        activo: true,
        imagen: 'https://upload.wikimedia.org/vacuna.jpg',
        seccionId: sanidad.id,
        categoriaId: ids.avicultura,
        grupoComparacion: 'vacuna-newcastle-frasco',
      });
      expect(vacuna.unidades).toEqual([
        expect.objectContaining({
          nombre: 'Frasco 1000 dosis',
          abreviatura: 'frasco',
          precio: 50_002,
          inventario: expect.objectContaining({ cantidad: 10, umbralBajo: 10 }),
        }),
      ]);
      expect((await productoDe(filas[1].productoId!)).seccionId).toBe(secciones.concentrados);
      expect((await productoDe(filas[5].productoId!)).seccionId).toBeNull();
      expect(sanidad).toMatchObject({ productos: 2, activos: 2, orden: 4 });
    });

    it('reimportar el mismo archivo no duplica: las filas ya creadas salen como «ya tienes»', async () => {
      const r = await http
        .post(`${API}/mi-tienda/catalogo/importar`)
        .set(conToken('ricardo'))
        .send({ filas: [fila(2, { nombre: 'Vacuna Newcastle', unidad: 'Frasco 1000 dosis' })] })
        .expect(200);
      expect(r.body).toMatchObject({ creados: 0, conError: 1 });
    });

    it('valida la forma del lote: sin filas, más de 200 o un número de fila inválido es 400', async () => {
      await http.post(`${API}/mi-tienda/catalogo/importar`).set(conToken('ricardo')).send({ filas: [] }).expect(400);
      const muchas = Array.from({ length: 201 }, (_, i) => fila(i + 2));
      await http
        .post(`${API}/mi-tienda/catalogo/importar`)
        .set(conToken('ricardo'))
        .send({ filas: muchas })
        .expect(400);
      await http
        .post(`${API}/mi-tienda/catalogo/importar`)
        .set(conToken('ricardo'))
        .send({ filas: [fila(0)] })
        .expect(400);
      await http
        .post(`${API}/mi-tienda/catalogo/importar`)
        .set(conToken('ricardo'))
        .send({ filas: [fila(2)], excedente: 'ignorar' })
        .expect(400);
    });

    describe('con el límite de publicaciones del plan', () => {
      let usadas = 0;

      beforeAll(async () => {
        const plan = await crearPlan(base!.pool, { codigo: 'catalogo-prueba', limitePublicaciones: 1_000 });
        await darMembresia(base!.pool, ids.ricardo, plan);
        usadas = (
          await sql<{ n: number }>(`SELECT count(*)::int AS n FROM productos WHERE aliado_id = $1 AND activo`, [
            ids.sanIsidro,
          ])
        )[0].n;
        await sql(`UPDATE membresia_planes SET limite_publicaciones = $1 WHERE codigo = 'catalogo-prueba'`, [
          usadas + 2,
        ]);
        await exigirMembresia(base!.pool, true);
      });

      afterAll(async () => {
        await exigirMembresia(base!.pool, false);
      });

      const lote = () => [10, 11, 12, 13, 14].map((n) => fila(n, { seccion: 'Lote limitado' }));

      it('si el lote no cabe, por defecto no crea nada y lo explica (LIMITE_MEMBRESIA con cifras)', async () => {
        const r = await http
          .post(`${API}/mi-tienda/catalogo/importar`)
          .set(conToken('ricardo'))
          .send({ filas: lote() })
          .expect(409);
        expect(r.body).toEqual({
          codigo: 'LIMITE_MEMBRESIA',
          mensaje:
            `Tu membresía permite ${usadas + 2} publicaciones activas: ya tienes ${usadas} y este archivo trae 5 productos válidos, ` +
            'así que solo caben 2 más. Importa el resto como ocultos (no cuentan para el límite) o mejora tu nivel.',
          detalles: { limite: String(usadas + 2), usadas: String(usadas), validos: '5', cupo: '2' },
        });
        const creados = await sql(`SELECT 1 FROM productos WHERE nombre LIKE 'Producto importado 1_'`);
        expect(creados).toHaveLength(0);
        expect((await misSecciones()).some((s) => s.nombre === 'Lote limitado')).toBe(false);
      });

      it('con excedente «ocultar» crea visibles los que caben y ocultos los demás', async () => {
        const r = await http
          .post(`${API}/mi-tienda/catalogo/importar`)
          .set(conToken('ricardo'))
          .send({ filas: lote(), excedente: 'ocultar' })
          .expect(200);
        expect(r.body).toMatchObject({ creados: 2, ocultos: 3, conError: 0, seccionesCreadas: ['Lote limitado'] });
        expect((r.body.filas as FilaImportada[]).map((f) => f.estado)).toEqual([
          'creado',
          'creado',
          'oculto',
          'oculto',
          'oculto',
        ]);
        const activos = (
          await sql<{ n: number }>(`SELECT count(*)::int AS n FROM productos WHERE aliado_id = $1 AND activo`, [
            ids.sanIsidro,
          ])
        )[0].n;
        expect(activos).toBe(usadas + 2);
        // Ya en el límite, un lote sin cupo con «rechazar» explica que no cabe ninguno.
        const sinCupo = await http
          .post(`${API}/mi-tienda/catalogo/importar`)
          .set(conToken('ricardo'))
          .send({ filas: [fila(20)] })
          .expect(409);
        expect(sinCupo.body.mensaje).toMatch(/ya no cabe ninguno más/);
      });
    });
  });

  // ───────────────────────── exportación ─────────────────────────

  describe('exportación', () => {
    it('devuelve todo el catálogo (activos e inactivos) con su sección, ordenado por sección', async () => {
      const r = await http.get(`${API}/mi-tienda/catalogo/exportar`).set(conToken('ricardo')).expect(200);
      const filas = r.body as {
        nombre: string;
        seccion: string;
        activo: boolean;
        unidad: string;
        abreviatura: string;
        categoria: string;
        unidades: number;
      }[];
      const total = (
        await sql<{ n: number }>('SELECT count(*)::int AS n FROM productos WHERE aliado_id = $1', [ids.sanIsidro])
      )[0].n;
      expect(filas).toHaveLength(total);
      expect(filas.find((f) => f.nombre === 'Huevo AA')).toMatchObject({
        seccion: 'Huevos',
        categoria: 'Avicultura',
        unidad: 'Cubeta x30',
        abreviatura: 'cubeta',
        activo: true,
      });
      expect(filas.some((f) => !f.activo)).toBe(true);
      const ordenSecciones = [...new Set(filas.map((f) => f.seccion))];
      expect(ordenSecciones).toEqual(['Huevos', 'Concentrados', 'Empaques', 'Sanidad', 'Lote limitado', '']);
    });
  });

  // ───────────────────────── vitrina pública ─────────────────────────

  describe('vitrina pública por secciones', () => {
    it('GET /aliados/:slug/catalogo agrupa por sección, en el orden de la tienda, con «Otros productos» al final', async () => {
      const r = await http.get(`${API}/aliados/san-isidro/catalogo?muestra=1`).expect(200);
      const visibles = (
        await sql<{ n: number }>('SELECT count(*)::int AS n FROM productos WHERE aliado_id = $1 AND activo', [
          ids.sanIsidro,
        ])
      )[0].n;
      expect(r.body.total).toBe(visibles);
      const resumen = (r.body.secciones as { nombre: string; total: number; productos: Producto[] }[]).map((s) => [
        s.nombre,
        s.total,
        s.productos.length,
      ]);
      // «Lote limitado» tiene 2 visibles (los ocultos no cuentan); las secciones vacías no salen.
      expect(resumen).toEqual([
        ['Huevos', 2, 1],
        ['Concentrados', 1, 1],
        ['Empaques', 1, 1],
        ['Sanidad', 2, 1],
        ['Lote limitado', 2, 1],
      ]);
      expect(r.body.otros.nombre).toBe('Otros productos');
      expect(r.body.otros.total).toBe(visibles - 8);
      for (const s of r.body.secciones as { id: string; productos: Producto[] }[]) {
        for (const p of s.productos) expect(p.seccionId).toBe(s.id);
      }
      const conMuestra = await http.get(`${API}/aliados/san-isidro/catalogo`).expect(200);
      expect(conMuestra.body.secciones[0].productos).toHaveLength(2);
      const sinMuestra = await http.get(`${API}/aliados/san-isidro/catalogo?muestra=0`).expect(200);
      expect(sinMuestra.body.secciones[0].productos).toEqual([]);
      await http.get(`${API}/aliados/san-isidro/catalogo?muestra=13`).expect(400);
    });

    it('una tienda sin secciones: todo queda en «Otros productos»', async () => {
      const r = await http.get(`${API}/aliados/la-cuchilla/catalogo`).expect(200);
      expect(r.body.secciones).toEqual([]);
      expect(r.body.otros.total).toBe(r.body.total);
      expect(r.body.total).toBeGreaterThan(0);
    });

    it('GET /aliados/:slug/productos filtra por sección, por «otros» y busca dentro de la tienda', async () => {
      const huevos = await http.get(`${API}/aliados/san-isidro/productos?seccion=${secciones.huevos}`).expect(200);
      expect((huevos.body.data as Producto[]).map((p) => p.nombre).sort()).toEqual(['Huevo A', 'Huevo AA']);
      const otros = await http.get(`${API}/aliados/san-isidro/productos?seccion=otros&perPage=100`).expect(200);
      expect((otros.body.data as Producto[]).every((p) => p.seccionId === null && p.activo)).toBe(true);
      // Busca en la sección también («sanidad» encuentra la vacuna y el desinfectante) y no en el nombre de la tienda.
      const sanidad = await http.get(`${API}/aliados/san-isidro/productos?q=sanidad`).expect(200);
      expect((sanidad.body.data as Producto[]).map((p) => p.nombre).sort()).toEqual([
        'Desinfectante 5 L',
        'Vacuna Newcastle',
      ]);
      // «Avícola» está en el nombre de la tienda (Avícola San Isidro), no en sus productos: dentro de la tienda no cuenta.
      const tienda = await http.get(`${API}/aliados/san-isidro/productos?q=avicola`).expect(200);
      expect(tienda.body.meta.total).toBe(0);
      expect((await http.get(`${API}/productos?q=avicola`).expect(200)).body.meta.total).toBeGreaterThan(0);
      const huevo = await http
        .get(`${API}/aliados/san-isidro/productos?q=huevos&seccion=${secciones.huevos}`)
        .expect(200);
      expect(huevo.body.meta.total).toBe(2);
      await http.get(`${API}/aliados/san-isidro/productos?seccion=no-es-uuid`).expect(400);
      // Sin filtros sigue siendo el catálogo completo de siempre.
      const todo = await http.get(`${API}/aliados/san-isidro/productos?perPage=100`).expect(200);
      expect(todo.body.meta.total).toBe((await http.get(`${API}/aliados/san-isidro/catalogo`)).body.total);
    });

    it('el catálogo público de productos trae seccionId y las categorías del marketplace no cambian', async () => {
      const r = await http.get(`${API}/productos/${ids.huevoAA}`).expect(200);
      expect(r.body.seccionId).toBe(secciones.huevos);
      expect(r.body.categoriaSlug).toBe('avicultura');
      expect((await http.get(`${API}/categorias`).expect(200)).body).toHaveLength(7);
    });

    it('una tienda pendiente no muestra su vitrina al público (404) pero sí a su dueño', async () => {
      await http.get(`${API}/aliados/campo-verde/catalogo`).expect(404);
      const nubia = await iniciarSesion(app, 'nubia@campo-verde.demo.zuagroo.test');
      await http
        .get(`${API}/aliados/campo-verde/catalogo`)
        .set({ Authorization: `Bearer ${nubia}` })
        .expect(200);
    });
  });
});
