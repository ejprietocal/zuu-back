# CONTRATO · Catálogo propio por aliado (tienda) · v1.0

Rama `identidad-y-mejoras` en `zuu-back` y `zuu-front` · Base: `/api/v1`. Copia idéntica en `zuu-front/docs/contrato-catalogo.md`.

**Qué es.** Cada aliado vendedor administra su propio catálogo según su plan: organiza sus productos en **secciones propias** de su
tienda («Concentrados», «Medicamentos», «Empaques»…), los **carga en bloque desde un archivo CSV** (con plantilla), **exporta** lo que
tiene y su **vitrina pública** se ve organizada por esas secciones, con buscador y enlace para compartir por WhatsApp. Las
**categorías globales del marketplace no cambian**: la sección es solo de la tienda y no altera la búsqueda, los filtros ni el
comparador. Las formas exactas de los objetos viven en `zuu-front/src/app/core/models/vendedor.ts` (panel) y `aliado.ts` (vitrina);
los contratos de servicio en `zuu-front/src/app/core/api/mi-tienda.service.ts` y `aliados.service.ts`. Si algo choca, gana este
documento y se corrige aquí.

Convenciones: las de los demás contratos (camelCase, la clave nula siempre viaja, COP entero, instantes con `-05:00`, errores
`{ codigo, mensaje, detalles? }`, español de Colombia). Todo `/mi-tienda/*` sale de la tienda del token (`aliadoId`), nunca de la URL.

## 0. Decisiones

1. **Secciones por tienda, opcionales.** Un producto está en una sección o en ninguna (`seccionId: null`, «Otros productos»). Máximo
   **30 secciones** por tienda; nombre de **2 a 40** caracteres, recortado y con los espacios internos colapsados; **no se repite** en
   la misma tienda sin distinguir mayúsculas **ni tildes** (la base impone mayúsculas con un índice sobre `lower(nombre)`; las tildes,
   el servicio). Otra tienda puede usar el mismo nombre.
2. **Borrar una sección no borra productos**: quedan sin sección (FK `ON DELETE SET NULL`).
3. **Integridad en la base:** la FK compuesta `(seccion_id, aliado_id) → catalogo_secciones (id, aliado_id)` impide que un producto
   quede en una sección de otra tienda.
4. **Importación = solo crear.** Cada fila válida crea un producto con **una** unidad (la de la fila), sin precios por volumen,
   inventario inicial = `existencias` y umbral de bajo inventario **10** (el del formulario). Si ya existe en la tienda un producto con
   el mismo nombre (sin tildes ni mayúsculas) y la misma abreviatura de unidad principal, la fila se informa como error («Ya tienes…»):
   volver a subir el mismo archivo no duplica. Actualizar precios o existencias en bloque queda pendiente.
5. **Límite del plan (contrato de membresías, R7):** los productos importados cuentan como publicaciones activas. Si los válidos no
   caben, por defecto **no se crea nada** y se explica con cifras; el vendedor puede pedir `excedente: 'ocultar'`: los que caben se
   crean visibles y el resto **ocultos** (inactivos, no cuentan). Sin membresía vigente, sin exigir membresía o sin dueño no se limita.
6. **El archivo lo lee el front** (Excel → «Guardar como CSV UTF-8»; acepta `;` o `,`, comillas y, si no es UTF-8, Windows-1252). El
   front muestra la vista previa con los errores de cada fila y envía **solo las filas válidas**, en lotes de hasta **200** filas y unos
   90 KB (la API acepta cuerpos de hasta 100 KB). El servidor **valida otra vez** cada fila con las mismas reglas y mensajes.
7. **Exportar** devuelve JSON (una fila por producto con su unidad principal) y el front arma el CSV con las mismas columnas de la
   plantilla más `visible`.

## 1. Modelo de datos

**Migración `0007_catalogo_secciones`** (esquema, aditiva; corre antes de la 0100 congelada):

- **`catalogo_secciones`**: `id uuid`, `aliado_id` (FK `aliados` `ON DELETE CASCADE`), `nombre text` (`CHECK` recortado y de 2 a 40),
  `orden integer ≥ 0` (posición en la vitrina; se lee `ORDER BY orden, lower(nombre), id`), `created_at`, `updated_at` (trigger
  `catalogo_secciones_set_updated_at`). Índice único `(aliado_id, lower(nombre))`; `UNIQUE (id, aliado_id)` para la FK de productos.
- **`productos.seccion_id uuid NULL`** con `productos_seccion_fk FOREIGN KEY (seccion_id, aliado_id) REFERENCES catalogo_secciones
  (id, aliado_id) ON DELETE SET NULL (seccion_id)` (PostgreSQL 15+) e índice parcial `productos_seccion_idx`.
- Reversión: quita la columna (los productos quedan como antes) y la tabla. La `0100.down` incluye `catalogo_secciones` en su
  `TRUNCATE` (tiene FK a `aliados`), así la reversión encadenada sigue funcionando.

**Migración `0108_catalogo_datos_demo`** (datos de demostración; se omite con `INCLUIR_DATOS_DEMO=false`): ver §5.

## 2. Reglas

- **C1 Crear sección:** queda al final (`orden = máx + 1`). `VALIDACION_FALLIDA` (`detalles.nombre`), `SECCION_DUPLICADA` (409,
  `detalles.nombre`), `LIMITE_SECCIONES` (409). Crear, ordenar e importar bloquean la fila de la tienda hasta el COMMIT: dos
  peticiones simultáneas no pasan del máximo.
- **C2 Renombrar:** mismas reglas (puede cambiar solo mayúsculas de su propio nombre). Una sección de otra tienda o un id que no es
  UUID es `404 SECCION_NO_ENCONTRADA`.
- **C3 Ordenar:** `ids` trae **todas** las secciones de la tienda, cada una una vez; si no, `400 VALIDACION_FALLIDA` (`detalles.ids`).
  `orden` queda en 1, 2, 3…
- **C4 Asignar:** hasta 500 productos de la tienda por petición, a una sección de la tienda o a ninguna (`null`). Todo o nada: un
  producto ajeno es `404 PRODUCTO_NO_ENCONTRADO` y una sección ajena `404 SECCION_NO_ENCONTRADA`; no se mueve nada. Los ids repetidos
  cuentan una vez.
- **C5 Formulario de producto:** `POST`/`PUT /mi-tienda/productos` aceptan `seccionId` opcional (UUID o `null`). En el `PUT`, si
  `seccionId` **no viaja**, la sección no cambia (el formulario anterior sigue funcionando). Una sección ajena es `404`.
- **C6 Importar (cada fila):**

  | Columna | Regla | Mensaje |
  |---|---|---|
  | `nombre` | obligatoria, 3 a 80 | «Escribe el nombre del producto (mínimo 3 letras).» / «El nombre es muy largo (máximo 80 letras).» |
  | `categoria` | obligatoria; nombre o slug de una categoría del marketplace, sin tildes ni mayúsculas | «Escribe la categoría (su nombre o su código).» / «No existe la categoría «X». Usa una de estas: …» |
  | `seccion` | opcional, 2 a 40; si no existe se crea (una vez, con el nombre de la primera fila que la usa) | «Usa entre 2 y 40 letras. Ejemplo: Concentrados.» / «Ya tienes 30 secciones: usa una que exista o deja la sección vacía.» |
  | `unidad` | obligatoria, hasta 40; la abreviatura es su primera palabra sin tildes («Bulto 40 kg» → `bulto`) | «Escribe la unidad de venta. Ejemplo: Bulto 40 kg.» / «La unidad es muy larga (máximo 40 letras).» / «La unidad debe empezar con una palabra. Ejemplo: Bulto 40 kg.» |
  | `precio` | entero > 0 (el front acepta `98000`, `98.000`, `$ 98.000`, `98.000,00`) | «Escribe el precio en pesos enteros, mayor a cero.» |
  | `existencias` | entero ≥ 0 | «Las existencias deben ser un número entero, desde 0.» |
  | `marca` | opcional, hasta 60 | «La marca es muy larga (máximo 60 letras).» |
  | `descripcion` | opcional, hasta 500 | «La descripción pasa de 500 letras.» |
  | `imagen` | opcional, enlace `http(s)` de hasta 500 | «Usa un enlace completo que empiece por http:// o https://.» |

  Además: «Repite el producto de la fila N.» (mismo nombre y abreviatura en el archivo) y «Ya tienes «X» (unidad) en tu catálogo.».
  Los límites de largo son los del formulario del panel, así lo importado se puede editar después sin errores. El slug y el grupo del
  comparador salen como en el alta normal (`nombre unidad tienda` y `nombre-abreviatura`).
- **C7 Límite del plan al importar:** con `usadas` = productos activos de la tienda y `limite` = `limitePublicaciones` del plan vigente,
  caben `max(0, limite − usadas)`. Si los válidos no caben y `excedente` es `rechazar` (por defecto): `409 LIMITE_MEMBRESIA`, nada se
  crea (ni secciones), con mensaje «Tu membresía permite 20 publicaciones activas: ya tienes 15 y este archivo trae 12 productos
  válidos, así que solo caben 5 más. Importa el resto como ocultos (no cuentan para el límite) o mejora tu nivel.» y
  `detalles: { limite, usadas, validos, cupo }` (texto). Con `ocultar`: en el orden del archivo, los primeros `cupo` quedan visibles y
  el resto ocultos (`estado: 'oculto'`).
- **C8 Vitrina:** solo productos activos de una tienda visible (aprobada y con membresía, como `GET /aliados/:idOSlug`; el dueño y el
  admin la ven aunque no lo esté). Las secciones sin productos visibles no salen. El orden dentro de cada sección es el de
  «relevancia» del catálogo. La búsqueda `q` dentro de la tienda usa la regla del buscador (cada palabra, sin tildes, plurales
  sencillos) sobre nombre, marca, descripción, categoría y **nombre de la sección**, y no sobre el nombre de la tienda.

## 3. Endpoints

| # | Método y ruta | Quién | Éxito |
|---|---|---|---|
| S1 | `GET /mi-tienda/catalogo/secciones` | vendedor | 200 `SeccionCatalogo[]` (en orden; `productos` y `activos` cuentan los de cada una) |
| S2 | `POST /mi-tienda/catalogo/secciones` `{ nombre }` | vendedor | 201 `SeccionCatalogo` |
| S3 | `PATCH /mi-tienda/catalogo/secciones/:id` `{ nombre }` | vendedor | 200 `SeccionCatalogo` |
| S4 | `DELETE /mi-tienda/catalogo/secciones/:id` | vendedor | 204 (sus productos quedan sin sección) |
| S5 | `PUT /mi-tienda/catalogo/secciones/orden` `{ ids: uuid[] }` | vendedor | 200 `SeccionCatalogo[]` |
| S6 | `PUT /mi-tienda/catalogo/asignacion` `{ seccionId: uuid \| null, productoIds: uuid[] }` (1 a 500) | vendedor | 200 `{ actualizados }` |
| S7 | `POST /mi-tienda/catalogo/importar` `{ filas: FilaImportacion[] (1 a 200), excedente?: 'rechazar' \| 'ocultar' }` | vendedor | 200 `ResultadoImportacion` |
| S8 | `GET /mi-tienda/catalogo/exportar` | vendedor | 200 `FilaCatalogoExportada[]` (todos, activos e inactivos; por sección y nombre) |
| S9 | `GET /mi-tienda/productos?seccion=<uuid\|otros>` (además de los filtros de siempre) | vendedor | 200 `Paginado<Producto>` |
| V1 | `GET /aliados/:idOSlug/catalogo?muestra=0..12` (defecto 4) | público (token opcional) | 200 `CatalogoTienda` |
| V2 | `GET /aliados/:idOSlug/productos?seccion=<uuid\|otros>&q=&page=&perPage=` | público (token opcional) | 200 `Paginado<ProductoConAliado>` (sin `seccion` ni `q`, el catálogo completo de siempre) |

`Producto` y `ProductoConAliado` traen ahora `seccionId: uuid | null` (en `/productos`, `/aliados/:id/productos`, `/mi-tienda/productos`…).
Todo `/mi-tienda/catalogo/*` responde `401 NO_AUTENTICADO` sin token y `403 SIN_PERMISO` a quien no es vendedor con tienda.

### Formas

```ts
interface SeccionCatalogo { id; nombre; orden: number; productos: number; activos: number; creadoEn; actualizadoEn }

interface FilaImportacion {
  fila: number;               // número de fila en el archivo (la 1 es el encabezado), ≥ 1
  nombre: string; categoria: string; seccion?: string | null; unidad: string;
  precio: number | null; existencias: number | null;
  marca?: string | null; descripcion?: string | null; imagen?: string | null;
}
interface ResultadoImportacion {
  creados: number; ocultos: number; conError: number; seccionesCreadas: string[];
  filas: { fila: number; nombre: string; estado: 'creado' | 'oculto' | 'error'; productoId?: uuid; errores?: Record<string, string> }[];
}
interface FilaCatalogoExportada {
  nombre; categoria /* nombre */; seccion /* '' si no tiene */; unidad; abreviatura; precio: number; existencias: number;
  marca; descripcion; imagen: string | null; activo: boolean; unidades: number /* cuántas tiene (el archivo lleva la principal) */;
}
interface CatalogoTienda {
  total: number;                                                        // productos visibles
  secciones: { id; nombre; orden; total: number; productos: ProductoConAliado[] }[];  // solo las que tienen productos
  otros: { nombre: 'Otros productos'; total: number; productos: ProductoConAliado[] };
}
```

### Errores nuevos

| Código | HTTP | Cuándo |
|---|---|---|
| `SECCION_NO_ENCONTRADA` | 404 | La sección no existe o es de otra tienda (también al asignar o en el formulario) |
| `SECCION_DUPLICADA` | 409 | Ya hay una sección con ese nombre en la tienda (sin mayúsculas ni tildes) |
| `LIMITE_SECCIONES` | 409 | La tienda ya tiene 30 secciones |
| `LIMITE_MEMBRESIA` | 409 | La importación no cabe en el límite del plan (con `detalles` `{ limite, usadas, validos, cupo }`) |

Con forma inválida (más de 200 filas, `fila` < 1, `excedente` desconocido, `seccion` que no es UUID ni `otros`, `muestra` > 12):
`400 VALIDACION_FALLIDA`. Los errores de contenido de cada fila **no** son 400: vienen en `filas[].errores`.

## 4. Archivo CSV

- Columnas, en el orden de la plantilla: `nombre;categoria;seccion;unidad;precio;existencias;marca;descripcion;imagen`. Obligatorias:
  `nombre`, `categoria`, `unidad`, `precio`, `existencias`. El orden no importa y se aceptan encabezados con tildes, mayúsculas y
  sinónimos (`producto`, `unidad de venta`, `stock`, `foto`…); las columnas desconocidas se ignoran (p. ej. `visible` de la exportación).
- La plantilla y la exportación llevan BOM UTF-8 y `;` (lo que Excel abre bien en Colombia). Hasta 2.000 productos y 2 MB por
  archivo; las filas vacías se saltan.
- Las filas con error se pueden descargar con una columna `errores` para corregirlas y volver a subirlas.

## 5. Datos de demostración (`0108_catalogo_datos_demo`)

Generada (`npm run db:sql-catalogo`) desde `src/database/seeds/data/catalogo-demo.json` (copia idéntica en
`zuu-front/src/app/mocks/data/catalogo-demo.json`): **30 secciones en 6 tiendas** (`san-isidro`, `la-esperanza`, `la-cuchilla`,
`rio-bravo`, `granja-cundi`, `maquiagro`). Ids fijos `md5('zuagro-catalogo-demo:' || slug || ':' || nombre)::uuid`. Cada producto de
esas tiendas va a la **primera sección, en su orden, que tenga un prefijo** con el que empiece su nombre en minúsculas y sin tildes
(`starts_with(unaccent(lower(nombre)), prefijo)`); el resto queda en «Otros productos». No pisa nada (`ON CONFLICT DO NOTHING` y solo
productos sin sección). Su `.down` borra solo esas secciones por id. El mock del front aplica el mismo algoritmo a su semilla
(`mocks/data/catalogo-semilla.ts`).

## 6. Front: rutas y pantallas

- **`/vendedor/catalogo`** (menú «Catálogo»): secciones (agregar con ideas para empezar, renombrar en línea, subir y bajar, eliminar con
  confirmación) y «Organizar productos» (chips por sección con conteo, «Sin sección», buscador, selección por página y «Mover a…» en
  bloque, o la sección de cada producto desde su fila). Botones «Importar productos» y «Exportar CSV» y enlace a la vitrina.
- **`/vendedor/catalogo/importar`**: plantilla, instrucciones (Excel → CSV UTF-8), columnas, subida (elegir o arrastrar), vista previa con
  errores por fila (tabla en escritorio, tarjetas en el celular, «solo con errores»), aviso del límite del plan con la opción de importar
  el excedente oculto, envío en lotes con progreso y resultado (con descarga de las filas con error).
- **Formulario de producto**: campo opcional «Sección de tu tienda». **Productos**: botón «Importar».
- **Vitrina `/tienda/:slug`**: buscador dentro de la tienda, chips de secciones (con conteo) fijos bajo el encabezado al hacer scroll,
  vista agrupada por sección (4 productos y «Ver N») con «Otros productos» al final, lista paginada por sección o búsqueda, y botones
  «Compartir catálogo» (WhatsApp, `https://wa.me/?text=…`) y copiar enlace. `?seccion=<id|otros>` abre la vitrina en esa sección (lo
  usa el enlace compartido).

## 7. Pruebas

- Back, unitarias: `modules/mi-tienda/domain/catalogo.spec.ts` (nombres, repetidos, orden, filas, plan del archivo, cupo y mensaje),
  `modules/aliados/domain/vitrina.spec.ts` y `database/seeds/datos-catalogo.spec.ts` (dataset, SQL generado al día, orden de las
  migraciones, reversiones).
- Back, e2e: `test/catalogo-tienda.e2e-spec.ts` (permisos, secciones con carrera por el máximo, asignación todo o nada, FK compuesta,
  formulario, importación con repetidos y límite del plan, exportación, vitrina y búsqueda) y `test/migraciones-catalogo.e2e-spec.ts`
  (0007 sobre una base ya desplegada, 0108 igual al algoritmo del mock, base sin demostración, reversión de la 0108 y encadenada hasta
  la 0007).
- Front: `features/vendedor/utils/catalogo.spec.ts` (lectura del CSV, números, encabezados, plantilla, exportación, lotes),
  `mocks/catalogo-tienda-logica.spec.ts` (mock y semilla) y los casos nuevos de `mi-tienda.http.spec.ts` y `aliados.http.spec.ts`.

## 8. Pendientes

- Actualizar productos existentes en bloque (precios, existencias) desde el archivo; hoy la importación solo crea.
- Importar varias unidades o precios por volumen por producto (hoy una unidad por fila).
- Arrastrar y soltar para ordenar secciones (hoy subir y bajar).
- Imagen o ícono propio por sección.
