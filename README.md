# zuu-back · Zu Agro (backend)

API REST del marketplace agropecuario **Zu Agro** (Etapas 1 y 2A: marketplace y profesionales). NestJS 12 + PostgreSQL 16, autenticación JWT por roles,
Swagger en `/api/docs` y datos de demostración idénticos a los del mockup de Angular (repo hermano **zuu-front**), salvo los de
profesionales: el mockup trae su propia semilla y no coincide con la base.

Contrato REST de la Entrega 2A (directorio de profesionales, ficha propia, contactos y moderación): [`docs/contrato-profesionales.md`](docs/contrato-profesionales.md).
Catálogo propio por tienda (secciones, carga masiva por CSV, exportación y vitrina por secciones): [`docs/contrato-catalogo.md`](docs/contrato-catalogo.md).

> Todo es ficticio: usuarios, contraseñas y datos de demostración. Los secretos del `.env.example` son solo para desarrollo local.

## Levantarlo (5 comandos)

Requisitos: **Node.js ≥ 22.12** y **Docker**.

```bash
docker compose up -d          # PostgreSQL 16 en el contenedor «zuagroo-postgres» (puerto 5433 del host)
npm install
npm run migration:run         # crea las tablas y carga los datos de demostración grandes (migraciones 0100, 0101 y 0102)
npm run seed                  # opcional: restaura el juego pequeño de seeds (idempotente)
npm run start:dev             # API en http://localhost:3000/api/v1
```

Con `INCLUIR_DATOS_DEMO=false` las migraciones de datos de demostración (`0100`, `0101` y `0102`) se omiten y quedan las tablas con los datos de
referencia (roles, departamentos, municipios y categorías, migración `0009`): ahí sí hace falta `npm run seed` para tener datos de prueba, o
`npm run admin:crear` para el primer administrador de una instalación real (ver [Datos de demostración](#datos-de-demostración-migraciones-0100-y-0101)
y [`docs/lanzamiento.md`](docs/lanzamiento.md)).

- **Swagger:** <http://localhost:3000/api/docs> (JSON en `/api/docs-json`). Inicia sesión con `POST /auth/login`, copia el
  `accessToken` y pégalo en **Authorize**.
- **Salud:** `GET http://localhost:3000/api/v1/health` (comprueba también la conexión a PostgreSQL).
- La configuración sale de `.env` (hay un `.env` local de desarrollo y un `.env.example` documentado; `.env` está en `.gitignore`).

### Usuarios de prueba (contraseña `demo1234`)

Existen en los dos juegos de datos (el grande agrega más: 129 usuarios en total). Las notas de la tabla describen el juego pequeño: con el
grande, p. ej., `ricardo…` tiene 26 pedidos y no 2.

| Rol | Correo | Notas |
| --- | --- | --- |
| admin | `admin@demo.zuagroo.test` | Ve todos los pedidos y administra usuarios, tiendas, profesionales y experiencias |
| vendedor | `ricardo@san-isidro.demo.zuagroo.test` | Avícola San Isidro (2 pedidos) |
| vendedor | `patricia@la-esperanza.demo.zuagroo.test`, `hernan@la-cuchilla…`, `sandra@rio-bravo…`, `julian@granja-cundi…`, `oscar@maquiagro…` | Una tienda aprobada por correo |
| vendedor | `nubia@campo-verde.demo.zuagroo.test` | Tienda **pendiente** de aprobación (no sale en el marketplace) |
| comprador | `carlos@demo.zuagroo.test`, `luz@demo.zuagroo.test`, `jhon@demo.zuagroo.test` | Ven solo sus pedidos |
| transportador | `wilmer@demo.zuagroo.test` | Con el juego grande: «Transportes Agudelo», perfil **visible** en `/transporte` (Premium, verificado) con 6 solicitudes de flete. Con el juego pequeño el perfil se crea vacío al abrir `/transportador/perfil` |
| transportador | `fabio.londono@…`, `rodrigo.trujillo@…`, `amparo.quintana@…`, `henry.cuellar@…` (`@demo.zuagroo.test`) | Solo con el juego grande: Fletes Sabana (sin membresía vigente), Transportes Llanos, Carga Pacífico y Fletes Huila (sin membresía) |
| profesional | `camila@demo.zuagroo.test` | Con el juego grande: ficha **publicada**, sin contactos. Con el juego pequeño no tiene ficha: se crea vacía al abrir `/profesionales/mi-perfil` |
| profesional | `andres.felipe@…`, `esteban.salcedo@…`, `lucia.hurtado@…` (`@demo.zuagroo.test`) | Solo con el juego grande: las tres fichas quedan **en revisión** (completas, sin verificar) |
| anfitrion | `carolina@experiencias.demo.zuagroo.test` | Solo con el juego grande: dueña de «Finca Cacaotera Santa Teresa» (publicada, 4 experiencias, solicitudes y cifras de 30 días) |
| anfitrion | `jose.luis@…`, `daniela@…`, `marlon@…`, `valentina@…` (`@experiencias.demo.zuagroo.test`) | Solo con el juego grande: un establecimiento cada uno (publicados y en revisión) |

Caso del plan para comprobar la base: el pedido **`ZA-2026-0002`** muestra venta **$2.000.000**, comisión **3 % = $60.000**, neto del aliado **$1.940.000**.

### Probarlo con curl

```bash
B=http://localhost:3000/api/v1
curl $B/categorias                                   # 7 categorías
curl "$B/productos?categoria=avicultura"             # { data, meta } paginado
TOKEN=$(curl -s -X POST $B/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@demo.zuagroo.test","password":"demo1234"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
curl $B/auth/me -H "Authorization: Bearer $TOKEN"
curl $B/pedidos/ZA-2026-0002 -H "Authorization: Bearer $TOKEN"
curl -X PATCH $B/pedidos/ZA-2026-0005/estado -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"estado":"entregado"}'                        # 409 TRANSICION_INVALIDA (creado → entregado no existe)
```

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run start:dev` | API en modo desarrollo (recompila al guardar) |
| `npm run build` / `npm run start:prod` | Compila a `dist/` / arranca lo compilado (`node dist/main`) |
| `npm run migration:run` | Aplica las migraciones pendientes (cada una en su transacción) |
| `npm run migration:revert` | Revierte la **última** migración aplicada (usa su `.down.sql`). Con la `0100`, la `0101` y la `0102` registradas exige `INCLUIR_DATOS_DEMO` distinto de `false` (si no, falla con «La migración 0102 está registrada pero no existe en el disco») y el encadenado **vacía los datos de negocio** (ver [Datos de demostración](#datos-de-demostración-migraciones-0100-y-0101)) |
| `npm run migration:status` | Lista migraciones aplicadas y pendientes |
| `npm run migration:run:prod` | Igual que `migration:run`, desde `dist/` (sin `tsx`) |
| `npm run seed` | Siembra el juego pequeño de datos de demostración (idempotente). `seed:prod` lo corre desde `dist/`; con `--si-vacia` solo siembra si no hay usuarios |
| `npm run admin:crear` | Crea el primer administrador (o asciende a un comprador, o le cambia nombre y contraseña a un admin): pregunta nombre, correo y contraseña (oculta, con confirmación) o los toma de `ADMIN_NOMBRE`, `ADMIN_EMAIL` y `ADMIN_PASSWORD` (`ADMIN_MUNICIPIO` opcional: código DANE o nombre; por defecto Bogotá D.C.). Mismas reglas y hash que el registro, idempotente, nunca imprime la contraseña. En la imagen Docker: `node dist/database/cli/crear-admin.js` (o `npm run admin:crear:prod`). Ver [`docs/lanzamiento.md`](docs/lanzamiento.md) |
| `npm run db:reset` | Borra el esquema, migra y siembra de nuevo (**solo desarrollo**; rechaza `NODE_ENV=production`) |
| `npm run db:sql-demo` | Regenera la `0100`: **no usar** mientras esté congelada (una prueba guarda su huella). Para cambiar datos de demostración, una migración nueva `NNNN_*_datos_demo` |
| `npm run db:sql-experiencias` | Regenera la `0102_experiencias_datos_demo` (up y down) desde `src/database/seeds/data/experiencias.json`, el dataset canónico de Experiencias (copia idéntica en el mock de zuu-front). Es determinístico y una prueba exige que el SQL commiteado coincida con lo que genera |
| `npm run db:sql-membresias` | Regenera la `0104_membresias_datos_demo` (up y down) desde `src/database/seeds/data/membresias.json`, el dataset canónico de Membresías (copia idéntica en el mock de zuu-front). Determinístico: una prueba exige que los archivos estén al día con el JSON. Las fechas son relativas a hoy y se resuelven al migrar |
| `npm run db:sql-catalogo` | Regenera la `0108_catalogo_datos_demo` (up y down) desde `src/database/seeds/data/catalogo-demo.json` (copia idéntica en el mock de zuu-front): secciones de demostración del catálogo de 6 tiendas y la asignación de sus productos por prefijo del nombre. Determinístico (una prueba exige que los archivos estén al día con el JSON) |
| `npm run db:sql-fotos` | Regenera la `0106_fotos_datos_demo` y la `0110_categorias_fotos_datos_demo` (up y down) desde `src/database/seeds/data/fotos-demo.json` (copia idéntica en el mock de zuu-front): pone ENLACES a fotos libres de Wikimedia Commons en productos, establecimientos, experiencias y profesionales de la demostración, y la foto de portada de las 7 categorías. Determinístico (una prueba exige que los archivos estén al día con el JSON) y sin descargar nada; créditos en `docs/creditos-fotos.md` |
| `npm run db:sql-transporte` | Regenera la `0109_transporte_datos_demo` (up y down) desde `src/database/seeds/data/transporte.json` (copia idéntica en el mock de zuu-front): perfiles públicos, zonas y solicitudes de flete de los 5 transportadores de la `0100`. Determinístico (una prueba exige que los archivos estén al día con el JSON) |
| `npm run typecheck` | Revisa los tipos de todo el proyecto, incluidos specs y e2e (`tsc --noEmit`); la CI la corre |
| `npm run lint` | oxlint con reglas que usan tipos |
| `npm test` | Pruebas unitarias (Vitest): lógica pura, guardas, filtro de errores, configuración, migraciones, datos semilla |
| `npm run test:e2e` | Pruebas e2e con la app completa; cada archivo crea y elimina su propia base desechable en el PostgreSQL local (se omiten con aviso si no responde) |
| `npm run format` | Prettier |

## API `/api/v1`

Respuestas paginadas `{ data, meta: { page, perPage, total, totalPages } }`. Errores `{ codigo, mensaje, detalles? }` con mensaje en
español y código estable (los mismos que usa el mock del front): `CREDENCIALES_INVALIDAS`, `NO_AUTENTICADO`, `SESION_EXPIRADA`,
`SIN_PERMISO`, `PEDIDO_NO_ENCONTRADO`, `TRANSICION_INVALIDA`, `NOTA_REQUERIDA`, `PRODUCTO_NO_ENCONTRADO`, `ALIADO_NO_ENCONTRADO`,
`EMAIL_EN_USO`, `CLAVE_DEBIL`, `VALIDACION_FALLIDA`, `NO_IMPLEMENTADO`… y, al crear pedidos y cotizaciones, `SIN_STOCK` (409), `SIN_COBERTURA` (422),
`PEDIDO_VACIO`, `DIRECCION_REQUERIDA`, `CANTIDAD_INVALIDA`, `COTIZACION_NO_ENCONTRADA`, `LISTA_NO_ENCONTRADA`, `NOMBRE_REQUERIDO`,
`NOMBRE_INVALIDO` y `MUNICIPIO_INVALIDO`. Con los profesionales: `PROFESIONAL_NO_ENCONTRADO` (404), `FICHA_INCOMPLETA` (409, con `detalles` de lo que falta),
`CONTACTO_PROPIO` (409), `NO_RECIBE_CONSULTAS` (409), `SIN_CAMBIOS` (400, `PATCH` de administración sin ningún campo) y `DEMASIADAS_SOLICITUDES` (429).
Con Experiencias: `ESTABLECIMIENTO_NO_ENCONTRADO`, `EXPERIENCIA_NO_ENCONTRADA` y `SOLICITUD_NO_ENCONTRADA` (404), `PERFIL_INCOMPLETO` y `PROPIETARIO_NO_VALIDO` (409, con `detalles`),
`SIN_CAMBIOS` (400) y `DEMASIADAS_SOLICITUDES` (429, con límite propio por IP).
Las respuestas tienen exactamente la forma de los modelos de `src/app/core/models` de **zuu-front** (camelCase).

### Implementado (conectado a PostgreSQL)

| Endpoint | Acceso |
| --- | --- |
| `POST /auth/login`, `POST /auth/register`, `POST /auth/refresh`, `POST /auth/recuperar` (respuesta fija, sin correo) | público (con límite de intentos) |
| `POST /auth/register` con `rol: 'anfitrion'`: crea el usuario y, en la misma transacción, su establecimiento de Experiencias en `pendiente` (`finca` = nombre del establecimiento; sin ella, «Establecimiento de {nombre}») | público (con límite de intentos) |
| `GET /auth/me`, `PATCH /auth/me` (`nombre` ≥ 3 letras, `telefono`, `finca`, `municipioId` existente; devuelve el usuario) | autenticado |
| `GET /categorias`, `/departamentos`, `/municipios?departamento=` | público |
| `GET /categorias` trae `imagen` (foto de portada): la ruta de la foto subida por el admin (`/api/v1/categorias/{slug}/imagen?v={version}`, desde la raíz del dominio de la API), si no, el enlace guardado (http/https) tal cual, o `null`. `GET /categorias/:slug/imagen`: los bytes (JPEG, PNG o WebP) con `Cache-Control: public, max-age=31536000, immutable`, `ETag: "v{version}"` (`304` con `If-None-Match`) y `Cross-Origin-Resource-Policy: cross-origin`; sin límite de peticiones; `404` `CATEGORIA_NO_ENCONTRADA` o `IMAGEN_NO_ENCONTRADA` | público |
| `GET /portada`: carrusel de la portada: `{ intervaloSegundos, autoplay, slides }` con SOLO las diapositivas activas, por `orden`. Cada una: `id`, `titulo`, `tituloDestacado` (segunda línea del título, resaltada; o `null`), `descripcion`, `textoBoton` y `enlaceBoton` (los dos o `null`) e `imagen`: la ruta de la foto subida (`/api/v1/portada/slides/{id}/imagen?v={version}`), si no, el enlace guardado, o `null`. No lee los bytes. `GET /portada/slides/:id/imagen`: los bytes con las mismas cabeceras que la foto de una categoría (caché de un año, `ETag`/`304`, `Cross-Origin-Resource-Policy: cross-origin`, sin límite de peticiones), también de una diapositiva inactiva; `404` `SLIDE_NO_ENCONTRADO` o `IMAGEN_NO_ENCONTRADA` | público |
| `GET /productos` (`q`, `categoria`, `municipio`, `departamento`, `municipioProveedor`, `aliado`, `marca`, `precioMin`, `precioMax`, `ids=id1,id2`, `destacados`, `soloDisponibles`, `soloCobertura`, `distanciaMaxKm`, `orden` = `relevancia`\|`costo_total`\|`precio_asc`\|`precio_desc`\|`calificacion`\|`cercania`, `page`, `perPage`). `q` exige cada palabra (sin tildes, plurales sencillos, sin «de», «para»…; regla en `common/utils/busqueda.ts`, la misma del mock del front); `costo_total` = precio desde + envío al `municipio` (los que no llegan, al final) | público |
| `GET /productos/facetas` (mismos filtros, sin paginación ni orden): `total` y conteos por categoría, departamento y municipio del proveedor, tienda y marca, más el rango de precio; cada faceta ignora su propio filtro | público |
| `GET /catalogo/sugerencias?q=&limite=5`: sugerencias del buscador (un producto por grupo de comparación con `proveedores` y `precioDesde`, hasta 3 categorías y 3 tiendas, y `totalProductos`); vacío con menos de 2 letras | público |
| `GET /productos/:idOSlug?municipio=` (con `municipio` añade `distanciaKm`, `cubreMunicipio`, `costoEnvioEstimado`), `GET /productos/:idOSlug/comparar?municipio=&cantidad=&unidad=`, `GET /productos/:idOSlug/relacionados?limite=4` | público |
| `GET /aliados`, `GET /aliados/:idOSlug`, `/aliados/:idOSlug/productos` (`seccion=<uuid\|otros>`, `q` dentro de la tienda), `/aliados/:idOSlug/catalogo?muestra=` (vitrina agrupada por las secciones de la tienda), `/aliados/:idOSlug/calificaciones` | público (una tienda pendiente solo la ve su dueño o el admin) |
| `GET /profesionales` (`especialidad`, `municipio` UUID, `q`): fichas publicadas (activas, verificadas y completas, con usuario activo y rol vigente), máx. 300, `Cache-Control: no-store` y `Vary: Authorization`. Sin sesión `telefono` y `email` vienen `null`; con sesión válida (cuenta activa), llenos. Cada ficha trae `foto` (enlace a la foto de perfil, `null` si no tiene). Solo tiene el límite global de peticiones | público (la sesión es opcional y cambia la respuesta) |
| `GET /profesionales/mi-perfil`, `PUT /profesionales/mi-perfil` (reemplazo total: datos, servicios por id —los que no llegan se dan de baja, nunca se borran— y disponibilidad; devuelve la ficha guardada). La `foto` de perfil es un enlace http/https de hasta 500 caracteres: si la clave no viaja no cambia, `null` o vacía la quita. Si el usuario tiene el rol y aún no tiene ficha, `GET` y `PUT` la crean vacía | profesional (solo la propia; el rol se comprueba en la base) |
| `POST /profesionales/:id/contactos` `{canal}` → 204 (`telefono`, `correo` o `whatsapp`; el mismo canal del mismo usuario en una hora no se repite; 30 por minuto por IP, `THROTTLE_CONTACTOS_LIMIT`; `CONTACTO_PROPIO`, `NO_RECIBE_CONSULTAS`) | cualquier usuario con sesión |
| `GET /experiencias/establecimientos` (`q` sin tildes, `departamentoId`, `municipioId`, `tipo`, `categoria`, `destacado`, `orden=relevancia\|precio_asc\|recientes`, `page`, `perPage` hasta **50**): solo los **publicados**; orden por relevancia = destacado, plan (premium > básico > gratis), validado y reciente | público |
| `GET /experiencias/establecimientos/:slug`: perfil con sus experiencias **activas** (las promociones vencidas llegan `null`); un establecimiento pendiente, suspendido o inexistente es `404 ESTABLECIMIENTO_NO_ENCONTRADO` | público |
| `POST /experiencias/establecimientos/:slug/solicitudes` → 201 sin cuerpo (nombre, teléfono, correo opcional, fecha tentativa, personas, mensaje y `aceptaDatos: true`; la experiencia debe ser activa y del establecimiento; 5 por minuto por IP, `THROTTLE_SOLICITUDES_LIMIT`) y `POST …/:slug/eventos` `{tipo: vista\|whatsapp\|telefono}` → 204 (medición anónima; 60 por minuto por IP, `THROTTLE_EVENTOS_LIMIT`) | público, **sin cuenta** |
| `GET /anfitrion/establecimiento`, `PUT /anfitrion/establecimiento` (reemplazo total de los campos editables; nunca cambia estado, plan, validación, destacado, tienda ni dueño), `GET /anfitrion/resumen` (vistas y contactos de 30 días, solicitudes nuevas, completitud). Si el usuario tiene el rol y aún no tiene establecimiento, se crea vacío en `pendiente` (200, no 201) | anfitrion (solo el suyo; el rol se comprueba también en la base) |
| `GET /anfitrion/experiencias`, `POST /anfitrion/experiencias` (201), `PUT`/`PATCH {activa}`/`DELETE /anfitrion/experiencias/:id` (204; una ajena es 404), `GET /anfitrion/solicitudes` (`estado`, `experienciaId`, `page`, `perPage` hasta 100), `PATCH /anfitrion/solicitudes/:id` `{estado?, notaInterna?}` | anfitrion (solo lo suyo) |
| `POST /pedidos` (un pedido por proveedor; `SIN_STOCK`, `SIN_COBERTURA`, comisión pendiente, código `ZA-AAAA-NNNN`) | comprador |
| `GET /pedidos` (`estado=creado,aceptado` lista separada por comas, `aliadoId` solo admin, `q`, `page`, `perPage` hasta **500**), `GET /pedidos/:id`, `/pedidos/:id/eventos`, `/pedidos/:id/pagos` | comprador (los suyos), vendedor (los de su tienda), admin (todos) |
| `PATCH /pedidos/:id/estado` | comprador, vendedor, admin según la máquina de estados |
| `POST /cotizaciones` (crea también el pedido `origen: cotizacion`, pago por acuerdo; código `CT-AAAA-NNNN`, vigente 7 días) | comprador |
| `GET /cotizaciones` (arreglo, sin paginar), `GET /cotizaciones/:id` (UUID o código) | comprador (las suyas), vendedor (las de su tienda), admin (todas) |
| `GET /favoritos` (UUID de productos), `PUT /favoritos/:productoId` (alterna y responde `{ favorito }`) | comprador (los suyos) |
| `GET /listas-recurrentes`, `POST /listas-recurrentes` (crea), `PUT /listas-recurrentes/:id` (reemplaza nombre y renglones), `DELETE /listas-recurrentes/:id` (idempotente, 204) | comprador (las suyas) |
| `GET /mi-tienda/resumen?periodo=7d\|30d\|mes` (ventas = subtotal de pedidos **entregados** por día de entrega en hora de Colombia, serie diaria real, pendientes) | vendedor (solo su tienda) |
| `GET /mi-tienda/productos` (`q`, `categoria` UUID o slug, `activo`, `disponibilidad=disponible\|bajo\|agotado`, `page`, `perPage`), `GET /mi-tienda/productos/:idOSlug`, `POST /mi-tienda/productos` (producto + unidades + precios por volumen + inventario, en transacción), `PUT /mi-tienda/productos/:idOSlug` (reemplaza datos y unidades), `PATCH /mi-tienda/productos/:idOSlug` `{activo}`, `DELETE /mi-tienda/productos/:idOSlug` (204; `PRODUCTO_CON_PEDIDOS` si hay pedidos en curso o historial) | vendedor (solo su tienda) |
| `GET /mi-tienda/inventario`, `PATCH /mi-tienda/inventario/:unidadId` `{cantidad, umbralBajo?}` (`actualizadoEn` solo cambia si cambia la cantidad) | vendedor (solo su tienda) |
| `GET /mi-tienda/perfil`, `PUT /mi-tienda/perfil` (logo —ruta, URL o `data:` URL ≤ 80 000 caracteres—, descripción, contacto, horario, métodos de pago, categorías, cobertura) | vendedor (solo su tienda) |
| `GET`/`POST /mi-tienda/catalogo/secciones`, `PATCH`/`DELETE /mi-tienda/catalogo/secciones/:id`, `PUT /mi-tienda/catalogo/secciones/orden`, `PUT /mi-tienda/catalogo/asignacion`, `POST /mi-tienda/catalogo/importar` (hasta 200 filas, respeta el límite del plan: `excedente=rechazar\|ocultar`), `GET /mi-tienda/catalogo/exportar` (`SECCION_NO_ENCONTRADA`, `SECCION_DUPLICADA`, `LIMITE_SECCIONES`, `LIMITE_MEMBRESIA`; ver [`docs/contrato-catalogo.md`](docs/contrato-catalogo.md)) | vendedor (solo su tienda) |
| `GET /admin/resumen` (incluye `atencion.profesionalesPorVerificar` y `atencion.establecimientosPorAprobar`), `GET /admin/reportes/ventas?desde=&hasta=` (meses `YYYY-MM`) | admin |
| `GET /admin/usuarios` (`q`, `rol`, `activo`, `page`, `perPage` hasta **500**), `PATCH /admin/usuarios/:id` `{activo?, rol?}` (un admin no puede desactivarse ni cambiarse el rol: `NO_A_SI_MISMO`; al asignar `profesional` se crea la ficha vacía y al quitarlo se conserva sin verificación) | admin |
| `GET /admin/profesionales` (`estado`, `verificado`, `activo`, `q`, `page`, `perPage` hasta **500**), `PATCH /admin/profesionales/:id` `{verificado?, activo?}` (`FICHA_INCOMPLETA` si falta algo) | admin |
| `GET /admin/experiencias/establecimientos` (`q`, `estado`, `tipo`, `plan`, `verificado`, `destacado`, `departamentoId`, `sinPropietario`, `page`, `perPage` hasta 100; los pendientes primero), `GET`/`PUT /admin/experiencias/establecimientos/:id`, `POST /admin/experiencias/establecimientos` (nace en `pendiente` y sin dueño) | admin |
| `PATCH /admin/experiencias/establecimientos/:id` `{estado?: publicado\|suspendido, motivo?, verificado?, destacado?, plan?, aliadoId?, usuarioId?}` en una sola operación: publicar exige perfil completo (`PERFIL_INCOMPLETO`), suspender exige `motivo` (5 a 300), `aliadoId` una tienda aprobada, `usuarioId` un anfitrión activo y libre (`PROPIETARIO_NO_VALIDO`); `null` suelta tienda o dueño | admin |
| `POST /admin/experiencias/establecimientos/:id/experiencias` (201), `PUT`/`DELETE /admin/experiencias/experiencias/:id` (con `destacada`), `GET /admin/experiencias/solicitudes` (`estado`, `establecimientoId`, `experienciaId`), `PATCH /admin/experiencias/solicitudes/:id` | admin |
| `PATCH /admin/usuarios/:id` con `rol: 'anfitrion'`: crea el establecimiento vacío en `pendiente` si el usuario no tiene (no exige tienda, a diferencia de `vendedor`); quien pierde el rol conserva el establecimiento pero ya no entra al panel | admin |
| `GET /admin/aliados` (`estado`, `q`), `PATCH /admin/aliados/:id/aprobar`, `/suspender` `{motivo}`, `/reactivar` | admin |
| `GET /admin/categorias` (las 7 con `imagen`, `origenImagen` `subida`\|`enlace`\|`null`, `imagenTipo`, `imagenBytes`, `imagenActualizadaEn`), `PUT /admin/categorias/:id/imagen` (`multipart/form-data`, campo `archivo`: JPG, PNG o WebP de hasta 2 MB, tipo comprobado por los bytes; se guarda **en la base** y cambia la versión de la URL), `DELETE /admin/categorias/:id/imagen` (quita la foto subida y el enlace; idempotente). Errores `VALIDACION_FALLIDA` con `detalles.archivo` y `CATEGORIA_NO_ENCONTRADA` | admin |
| `GET /admin/portada` (configuración y TODAS las diapositivas, activas e inactivas, con `orden` 1..n, `activo`, `origenImagen`, `imagenTipo`, `imagenBytes`, `imagenActualizadaEn`, `creadoEn`, `actualizadoEn`), `PATCH /admin/portada/config` (`intervaloSegundos` entero 3..30 y/o `autoplay`), `POST /admin/portada/slides` → 201 (queda al final; máximo 10: `409 PORTADA_LLENA`), `PATCH`/`DELETE` (204, las demás quedan 1..n) `/admin/portada/slides/:id`, `PUT /admin/portada/orden` `{ ids }` (exactamente todas, sin repetidas ni extrañas), `PUT`/`DELETE /admin/portada/slides/:id/imagen` (igual que la foto de una categoría). Textos: `titulo` 1..80, `tituloDestacado` ≤ 60, `descripcion` ≤ 240, `textoBoton` ≤ 30 y `enlaceBoton` ≤ 300 (ruta del front que empieza por `/` o dirección http/https), el botón completo o sin botón. Errores `VALIDACION_FALLIDA` por campo, `SIN_CAMBIOS`, `SLIDE_NO_ENCONTRADO` | admin |
| `GET /admin/operaciones` (bitácora global de `pedido_eventos`: `estado`, `aliadoId`, `actorRol`, `desde`, `hasta` días `YYYY-MM-DD`, `q`, `page`, `perPage` hasta **10 000**, para exportar a CSV) | admin |
| `GET /transporte/transportadores` (`departamentoId`, `municipioId`, `vehiculo`, `capacidadMinKg`, `page`, `perPage` hasta 50), `GET /transporte/transportadores/:slug` y `POST /transporte/transportadores/:slug/solicitudes` → 201 (solicitud de flete; 5 por minuto por IP, `THROTTLE_SOLICITUDES_LIMIT`). Solo los visibles: cuenta activa con el rol, `activo`, perfil completo y membresía que los expone | público, **sin cuenta** |
| `GET`/`PUT /transportador/perfil` (lo crea vacío si no existe), `GET /transportador/solicitudes` (`estado`), `PATCH /transportador/solicitudes/:id` `{estado?, notaInterna?}` | transportador (solo lo suyo; el rol se comprueba en la base) |
| `GET /admin/transporte/transportadores` (`q`, `estado`, `verificado`, `activo`), `PATCH /admin/transporte/transportadores/:id` `{verificado?, activo?}` (`PERFIL_INCOMPLETO` al verificar uno incompleto), `GET /admin/transporte/solicitudes` (`estado`, `transportadorId`; solo lectura) | admin |
| `GET /health` | público |

`:id` de pedidos acepta UUID o código (`ZA-2026-0002`); `:idOSlug` de productos y tiendas acepta UUID o slug.

### Reglas de negocio ya implementadas

- **Máquina de estados del pedido** (`modules/pedidos/domain/pedido-estados.ts`): `creado → aceptado | rechazado | cancelado`,
  `aceptado → confirmado | cancelado`, `confirmado → entregado | cancelado`, `entregado → en_reclamacion | devuelto`,
  `en_reclamacion → entregado | devuelto`. Cada transición dice qué roles la pueden ejecutar y si exige nota.
- **Cada cambio de estado es una transacción** (con la fila del pedido bloqueada): actualiza el pedido, **agrega** un evento a
  `pedido_eventos` (solo-inserción), mueve el inventario (se descuenta al confirmar, se repone al cancelar/devolver), el pago y la
  comisión/liquidación del mes.
- **Crear un pedido** (`PedidosService.crearEnTransaccion`, reglas puras en `modules/pedidos/domain/nuevo-pedido.ts`): valida tienda
  aprobada, productos y unidades de esa tienda, stock suficiente (`SIN_STOCK`), cobertura del municipio (`SIN_COBERTURA`) y dirección
  (obligatoria en el carrito); valora con precio por volumen + transporte de `aliado_cobertura`; deja el evento inicial `creado`; asigna el código `ZA-AAAA-NNNN`. **Todo en una transacción.** Los renglones repetidos de la
  misma unidad se suman. El stock solo se *valida* al crear (se descuenta al confirmar, como en el mock).
- **Códigos consecutivos sin carreras** (`modules/pedidos/codigos.repository.ts`): bloqueo consultivo de transacción (`pg_advisory_xact_lock`)
  + `max(consecutivo)+1` del año, sin tabla de secuencias ni migración; un pedido que falla no consume número. `UNIQUE (codigo)` queda como red.
- **Cotización**: `POST /cotizaciones` crea el pedido (`origen: cotizacion`, `metodoPago: acuerdo`) y la
  cotización en la misma transacción.
- **Sin comisiones:** Zu Agro ya no cobra comisión por pedido (el único ingreso será la membresía mensual, ver `docs/contrato-membresias.md`). La migración `0103` borró las tablas, los permisos y los endpoints de comisiones y liquidaciones.
- **Panel del vendedor** (`modules/mi-tienda`): todo sale del `aliadoId` del token (nunca de la URL). «Venta» = subtotal de productos
  (sin transporte) de los pedidos **entregados**, contado por día de entrega (último evento «entregado») en hora de Colombia; el resumen
  solo usa datos reales. Productos, unidades, tramos de precio (cantidad creciente, precio decreciente) e inventario inicial se guardan
  en una transacción con las mismas validaciones del formulario del front (`detalles` por campo: `unidades.0.tramos.1.precio`).
- **Administración** (`modules/admin`): «venta» = pedido confirmado, entregado o en reclamación, por subtotal sin transporte, en el mes
  (hora de Colombia) de creación; las ventas por categoría suman el subtotal de cada ítem. Aprobar/suspender/
  reactivar tiendas y cambiar usuarios son transacciones con la fila bloqueada.
- **Precio por volumen** y **comparador por costo total** (precio con descuento + transporte hasta la finca): `modules/productos/domain`.
- **Profesionales** (`modules/profesionales`): el estado de la ficha se deriva de `activo`, `verificado` y `ficha_completa` (`incompleta` → `en_revision` → `publicada`, o `desactivada`); no se guarda. El directorio solo muestra fichas publicadas con usuario activo y rol vigente; el teléfono y el correo solo se devuelven con sesión. Un usuario = un rol (el admin lo reemplaza). `contactosMes` cuenta los contactos de los últimos 30 días corridos; no se guarda el mensaje. Un trigger de la base impide verificar una ficha incompleta. Detalle y vocabularios en [`docs/contrato-profesionales.md`](docs/contrato-profesionales.md).

### Experiencias (agroturismo y turismo rural)

Módulo `src/modules/experiencias` (catálogo público y panel del anfitrión) y `src/modules/admin/experiencias-admin.*` (moderación). Contrato completo,
compartido con el front: [`docs/contrato-experiencias.md`](docs/contrato-experiencias.md); las formas de los objetos están en
`zuu-front/src/app/core/models/experiencias.ts`.

- **Rol nuevo `anfitrion`** (un usuario = un rol). Se obtiene registrándose con `rol: 'anfitrion'` o porque el admin se lo asigna; en ambos casos
  se crea su establecimiento en `pendiente`. El panel `/anfitrion/*` comprueba el rol **en la base** además del JWT.
- **Estados:** `pendiente` (solo lo ven su dueño y el admin) → `publicado` (en el catálogo) ⇄ `suspendido` (con motivo). Solo el admin los cambia.
- **Completitud para publicar:** resumen, descripción (≥ 40 caracteres), teléfono o WhatsApp, condiciones (≥ 20), bioseguridad (solo fincas
  productivas) y al menos una experiencia activa. Si falta algo, `409 PERFIL_INCOMPLETO` con `detalles` por clave.
- **Invariante I1:** un establecimiento `publicado` nunca queda incompleto: guardar el perfil, ocultar o eliminar su última experiencia activa se
  rechaza con el mismo `PERFIL_INCOMPLETO` y no cambia nada (para hacerlo hay que suspenderlo antes).
- **Solicitudes sin cuenta:** el visitante deja nombre, teléfono, fecha tentativa, personas y mensaje y **autoriza el tratamiento de sus datos**
  (`aceptaDatos: true`, obligatorio). Límite por IP (`THROTTLE_SOLICITUDES_LIMIT`, 5 por minuto). Las ven el dueño y el admin; no se envía correo.
- **Visibilidad:** solo `publicado` **y con membresía vigente del dueño** está en el catálogo (el resto es 404, sin revelar que existe; lo sin dueño queda exento).
  Las promociones vencidas llegan `null`.
- **Plan y destacado ya no se editan a mano** (la `0105_experiencias_sin_plan` quitó `plan`, `destacado` y `destacada`): salen de la membresía vigente del
  dueño (ver [Efectos de las membresías](#efectos-de-las-membresías)). El orden por relevancia es la prioridad del plan, luego validado y reciente.
  «Validado» significa información validada por Zu Agro; **no** es una certificación oficial.
- **No hay** subida de fotos (las imágenes son URL), reservas ni pagos, envío de correos ni estadísticas avanzadas: ver [Pendientes](#pendientes-y-deuda-técnica).

### Transporte y logística

Módulo `src/modules/transporte` (directorio público, solicitudes de flete sin cuenta, panel del transportador y su administración en `/admin/transporte/*`).
Contrato compartido con el front: [`docs/contrato-transporte.md`](docs/contrato-transporte.md). La migración `0008_transporte_publico` amplía `transportadores` (slug,
tipo de vehículo, descripción, teléfono, WhatsApp, foto y verificación) y crea `transportador_zonas` (departamento completo o municipio) y `flete_solicitudes`; la
`0109_transporte_datos_demo` (generada) completa los 5 transportadores de la demostración. La visibilidad se deriva (cuenta activa con el rol, `activo`, perfil completo
y `membresia_expone`); verificar exige el perfil completo. Registro con `rol: 'transportador'` incluido. No hay documentos del vehículo, calificaciones ni pagos.

### Membresías (el único ingreso de Zu Agro)

Zu Agro **no cobra comisión por pedido**: lo único que se cobra es una **membresía mensual** a quienes ofrecen algo en la plataforma
(vendedores con su tienda, anfitriones con su establecimiento, profesionales con su ficha y transportadores). El admin parametriza los
niveles; el pago lo registra **a mano** (no hay pasarela). Contrato completo y decisiones: [`docs/contrato-membresias.md`](docs/contrato-membresias.md).

| Ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET /membresias/planes?rol=` | público | Planes **activos** (con `rol`, solo los que lo incluyen). Es lo que muestran `/planes` y el registro |
| `GET /membresias/mia` | los 4 roles con oferta | Estado y vigencia, si mi perfil es **visible** hoy, solicitud abierta, historial de pagos y **uso de mis límites** (publicaciones activas, fotos, video) |
| `POST /membresias/solicitudes` `{ planId, mensaje? }` | los 4 roles | Pide un plan activo que incluya mi rol. Una sola solicitud abierta (`SOLICITUD_EXISTENTE`); con el mismo plan vigente, `MEMBRESIA_VIGENTE`; con otro plan es un cambio de nivel |
| `DELETE /membresias/solicitudes/mia` | los 4 roles | Retira mi solicitud abierta (204; `SIN_SOLICITUD` si no hay) |
| `GET`/`POST /admin/membresias/planes`, `PUT`/`PATCH /admin/membresias/planes/:id` | admin | Crea, edita y activa o desactiva planes (un plan **nunca se borra**). El precio debe estar dentro del rango (`PRECIO_FUERA_DE_RANGO`) |
| `GET`/`PUT /admin/membresias/config` | admin | Rango de precios (19.900 a 39.900 al inicio) e interruptor `exigirMembresia` |
| `GET /admin/membresias?estado=&rol=&planId=&q=&porVencer=` | admin | Solicitudes (primero) y membresías, paginado; `estado` ya resuelto (`vencida` = activa con la vigencia terminada) |
| `POST /admin/membresias` | admin | **Asignación directa** (aliados fundadores, cortesías): activa de inmediato con su pago |
| `PATCH /admin/membresias/:id` `{ accion: aprobar \| rechazar \| cancelar }` | admin | `aprobar` crea el pago, activa y fija la vigencia; `rechazar` (solo solicitudes) y `cancelar` (solo aprobadas) piden `motivo` |
| `POST`/`GET /admin/membresias/:id/pagos` | admin | Registra un pago de **renovación** (extiende la vigencia) y lista el historial |
| `GET /admin/membresias/resumen`, `GET /admin/reportes/membresias?desde=&hasta=` | admin | MRR, ingresos del mes, activas, por vencer, solicitudes y serie de 12 meses; ingresos por mes, plan y rol |
| `GET /admin/resumen` | admin | Suma el bloque `membresias` y `atencion.membresiasPorAprobar` (ya sin comisiones) |

- **Modelo:** `membresia_config` (una fila), `membresia_planes`, `membresias` (estado guardado `solicitada|activa|rechazada|cancelada`; **«vencida» no se
  guarda**: es una `activa` con `vence_en` anterior a hoy, día de America/Bogota) y `membresia_pagos`. Un usuario tiene como mucho **una activa y una
  solicitada** (índices únicos parciales). La migración `0005` también deja la vista `v_membresia_vigente` y las funciones `membresia_exigida()`,
  `membresia_expone(usuario)`, `membresia_prioridad(usuario)` y `membresia_destacada(usuario)`, que usan los demás módulos en sus consultas.
- **Vigencia:** aprobar fija `inicio` = hoy y `vence` = inicio + meses − 1 día (inicio 5 de marzo y 1 mes vence el 4 de abril). Renovar extiende desde el mayor
  entre hoy y el día siguiente al vencimiento (si ya venció, cuenta desde hoy). Aprobar un cambio de nivel **cancela** la membresía anterior («Cambio de
  nivel»; sin prorrateo: el admin lo ajusta con el monto). Los periodos promocionales son pagos de método `cortesia` con monto 0.
- **Roles:** `GET /membresias/mia` y las solicitudes exigen uno de los 4 roles **leído de la base** (no del token): a quien le quitan el rol o lo desactivan
  pierde el acceso de inmediato. Un `:id` que no es UUID es 404, no un error de base de datos. Qué hace la membresía en cada módulo (visibilidad, prioridad,
  insignia y límites): [Efectos de las membresías](#efectos-de-las-membresías).
- **Datos de demostración (`0104_membresias_datos_demo`, generada):** 4 planes (Esencial $19.900, Visible $29.900, Premium $39.900 y «Fundador 2026» inactivo),
  53 membresías para todos los dueños de la demo (44 vigentes —10 por vencer—, 4 vencidas, 3 solicitadas, 1 rechazada y 1 cancelada) y 165 pagos de los últimos
  meses con todos los métodos. Las fechas son relativas al momento de migrar. Con `INCLUIR_DATOS_DEMO=false` se omite. No hay variables de entorno nuevas.
- **Pendientes:** el pago es manual (no hay pasarela ni cobro recurrente), no se envían correos de recordatorio de vencimiento ni de aprobación, no hay prorrateo
  automático al cambiar de nivel y la «vencida» se deriva al consultar (no hay un proceso que la marque).

### Efectos de las membresías

Zu Agro cobra una **membresía mensual** (sin comisión por pedido). El módulo `membresias` administra planes, solicitudes y pagos; los **efectos** sobre los
demás módulos son estos (contrato: [`docs/contrato-membresias.md`](docs/contrato-membresias.md), R7). Todos dependen del interruptor
`membresia_config.exigir_membresia` (por defecto `true`): con `false` no se filtra, ordena ni limita nada.

La regla vive en SQL, en la migración `0005_membresias`: la vista `v_membresia_vigente` (membresía `activa` no vencida, día de `America/Bogota`) y las funciones
`membresia_expone(usuario_id)`, `membresia_prioridad(usuario_id)` y `membresia_destacada(usuario_id)`. **Sin dueño** (`usuario_id` NULL: lo administra
Zu Agro) es exento: se expone, sin prioridad ni insignia. Los límites los calcula `src/common/membresias/limites.ts`.

| Efecto | Dónde |
| --- | --- |
| **Visibilidad** (`membresia_expone`) | `GET /aliados` y `/aliados/:idOSlug` (+ productos y calificaciones; el dueño y el admin sí la ven → 404 para el público), catálogo, búsqueda, detalle, relacionados y comparador de productos, directorio de profesionales (y su contacto, 404), catálogo, perfil, solicitudes y eventos de Experiencias |
| **Pedidos y cotizaciones** | Con productos de una tienda oculta → `409 ALIADO_SIN_MEMBRESIA` |
| **Prioridad** (`membresia_prioridad`, mayor primero) | `GET /aliados`, orden `relevancia` de productos (antes de destacado, existencias y calificación), `relevancia` del catálogo de Experiencias y directorio de profesionales |
| **Insignia «Destacado»** (`membresia_destacada`) | `destacado` en `Aliado`/`AliadoResumen` (y `ProductoConAliado.aliado.destacado`), `Profesional` público y `EstablecimientoResumen`; el filtro `destacado` del catálogo de Experiencias y `destacados=true` de aliados y productos lo usan |
| **Límite de publicaciones** | Productos activos (mi-tienda: crear, reactivar o editar a activo), experiencias activas (anfitrión y admin sobre el dueño), servicios activos al guardar la ficha del profesional → `409 LIMITE_MEMBRESIA` |
| **Límite de fotos y video** | `galeria` (establecimiento y experiencia) y `videoUrl` de la experiencia → `409 LIMITE_MEMBRESIA` con `detalles` por campo |

- **Bajar de plan nunca quita nada:** los límites solo frenan lo que se AGREGA (un producto o experiencia nuevos o reactivados, una galería más larga que la
  anterior, un video donde no había). Editar lo que ya estaba activo sigue funcionando.
- **Sin membresía vigente no se restringe nada** (el perfil ni siquiera se muestra) y los límites solo corren si el interruptor está activo.
- La lista del admin de Experiencias trae `planVigente` (nombre del plan vigente del dueño o `null`).
- Las pruebas e2e arrancan con `exigir_membresia = false` (ver `test/helpers/base-desechable.ts`); `test/membresias-efectos.e2e-spec.ts` lo enciende y arma las
  membresías por SQL (`test/helpers/membresias.ts`).

## Estructura

```
zuu-back/
├── docker-compose.yml          # postgres:16-alpine · contenedor zuagroo-postgres · puerto 5433 · volumen zuagroo_pgdata
├── .env / .env.example
├── src/
│   ├── main.ts                 # arranque (Swagger en /api/docs)
│   ├── app.module.ts           # módulos + guardas globales (límite → JWT → roles) + filtro + interceptor
│   ├── app.setup.ts            # prefijo /api, versión /v1, ValidationPipe, helmet, CORS, Swagger
│   ├── config/entorno.ts       # variables de entorno tipadas y validadas
│   ├── common/
│   │   ├── decorators/         # @Publica, @Roles, @UsuarioActual, @ApiPendiente, @ApiRespuestaPaginada, @BooleanoQuery
│   │   ├── guards/             # JwtAuthGuard, RolesGuard
│   │   ├── interceptors/       # LoggingInterceptor
│   │   ├── filters/            # FiltroExcepciones → { codigo, mensaje, detalles? }
│   │   ├── pipes/              # ValidationPipe global con mensajes en español
│   │   ├── dto/                # PaginacionDto, MetaPaginaDto, ErrorApiDto
│   │   ├── exceptions/         # ApiError, catálogo de errores, PendienteEtapa1Exception
│   │   └── types/, utils/
│   ├── database/
│   │   ├── migrations/         # 0001_inicial, 0002_aliados_auditoria, 0003_profesionales_ficha, 0004_experiencias, 0005_membresias, 0006_profesionales_foto, 0100_datos_demo, 0101_profesionales_datos_demo, 0102_experiencias_datos_demo, 0103_retirar_comisiones, 0104_membresias_datos_demo, 0105_experiencias_sin_plan, 0106_fotos_datos_demo (.up.sql / .down.sql)  ← SQL explícito y comentado
│   │   ├── seeds/              # seed-runner.ts + data/*.json (generados con `node tools/generar-mocks.mjs` en zuu-front; no se editan; `experiencias.json` es el dataset de Experiencias y de él sale la 0102 con `npm run db:sql-experiencias`)
│   │   ├── cli/                # migrate.ts, seed.ts, reset.ts
│   │   ├── migrador.ts         # runner de migraciones
│   │   ├── pool.ts, consulta.ts, database.service.ts   # acceso a datos con `pg`
│   └── modules/
│       ├── auth/  usuarios/  catalogo/  aliados/  productos/  pedidos/
│       ├── cotizaciones/  favoritos/                        # pedidos de cotización, favoritos y listas recurrentes
│       ├── membresias/                                      # planes públicos y «Mi membresía» (`/membresias/*`); la administración vive en `modules/admin`
│       ├── profesionales/                                   # directorio público, ficha propia y contactos (la moderación está en admin/)
│       ├── experiencias/                                    # agroturismo: catálogo público, solicitudes de visitantes y panel del anfitrión (la moderación está en admin/)
│       ├── mi-tienda/  admin/                               # panel del vendedor y administración
│       └── salud/
└── test/app.e2e-spec.ts, pedidos-escritura / mi-tienda / admin / profesionales / admin-profesionales / migraciones-profesionales / migraciones-profesionales-foto / experiencias / admin-experiencias / migraciones-experiencias / migraciones-comisiones .e2e-spec.ts   # solo lectura / escritura (base desechable)
```

Cada módulo sigue `controller → service → repository (+ domain/ con lógica pura y dto/)`.

## Base de datos

`src/database/migrations/0001_inicial.up.sql` crea **todas** las tablas de la sección 8 del plan (más `cotizaciones`,
`cotizacion_items`, `favoritos`, `listas_recurrentes`, `lista_recurrente_items`, `aliado_categorias` y `roles_permisos`) y deja los
5 roles y un catálogo de permisos. Puntos clave:

- UUID (`gen_random_uuid()`), `created_at`/`updated_at` con trigger `set_updated_at()` en toda tabla de negocio.
- Estados con `CHECK` (no ENUM nativo, más fácil de evolucionar); montos en `numeric(14,2)`; porcentajes en `numeric(5,2)`.
- Totales coherentes por restricción (`total = subtotal + costo_transporte`, `subtotal = cantidad × precio_unitario`).
- **`pedido_eventos` es solo-inserción**: triggers que rechazan `UPDATE`, `DELETE` y `TRUNCATE`; la FK al pedido es `RESTRICT`.
- **Comisiones y liquidaciones: retiradas.** La `0001` aún crea `comision_config`, `comisiones` y `liquidaciones` (está congelada) y la `0103_retirar_comisiones`
  las borra, junto con los permisos `comisiones.*`. Corre después de la `0100`, que todavía inserta en ellas. Su `.down` recrea las tres tablas VACÍAS para que la
  reversión encadenada siga funcionando (la `0100.down` hace `TRUNCATE` de ellas). Con `INCLUIR_DATOS_DEMO=false` las tablas están vacías y simplemente se eliminan.
- `profesionales` y `servicios` (con `profesional_municipios` y `profesional_contactos`, migración `0003`) están implementadas.
  `transportadores` está implementada desde la `0008_transporte_publico` (con `transportador_zonas` y `flete_solicitudes`); `viajes`, `lotes_avicolas` y
  `registros_diarios_postura` siguen solo como diseño.
- Función `distancia_km()` (haversine) y extensión `unaccent` (búsquedas sin tildes).
- `0002_aliados_auditoria` agrega a `aliados` `aprobado_en`, `suspendido_en` y `motivo_suspension` (columnas NULL): la administración deja
  constancia de cuándo aprobó una tienda y, si la suspende, desde cuándo y por qué. Aplícala con `npm run migration:run`.
- `0003_profesionales_ficha` (Entrega 2A) convierte `profesionales` y `servicios` en el modelo del directorio. Es **aditiva** (toda columna
  nueva es NULL o trae `DEFAULT`, así la `0100` congelada sigue aplicándose después en una base nueva):
  - `profesionales`: `titulo`, `especialidad_codigo` (catálogo cerrado de 6 códigos; la columna `especialidad` queda como texto histórico con
    `DEFAULT ''`), `enfoques`, `experiencia_anios`, `tarifa_consulta`, `telefono`, disponibilidad (`dias_atencion`, `hora_inicio`, `hora_fin`,
    `recibe_consultas`, `modalidades`), `calificacion`/`num_calificaciones` (0/0: aún no se pueden calificar), `activo` (interruptor del admin),
    `verificado_en` y `ficha_completa`. El estado de la ficha se **deriva** de `activo`, `verificado` y `ficha_completa`.
  - `servicios`: `unidad` y `orden`; `activo = false` es la baja lógica (el `PUT` de la ficha nunca borra ni recrea servicios: los ids sobreviven).
  - `profesional_municipios` (municipios donde atiende visitas, FK al catálogo) y `profesional_contactos` (un evento por contacto: profesional,
    usuario, canal y `created_at`; sin IP ni mensaje).
  - Un **trigger `BEFORE UPDATE`** (`profesionales_invariantes`) impone «verificado ⇒ ficha completa» y «ficha completa ⇒ datos mínimos»
    (SQLSTATE `23514`). Se usa un trigger y no un `CHECK` porque la `0100` inserta fichas verificadas sin los campos nuevos y un `CHECK` la rompería.
  - **Relleno**: las fichas que ya existían (las 8 de la `0100` en una base ya desplegada) se completan a partir de su texto histórico
    («Zootecnista · Nutrición animal» → título y enfoque; especialidad por palabra clave). Quien queda sin datos mínimos pierde la verificación.
- `0006_profesionales_foto` agrega `profesionales.foto` (texto, NULL, enlace http/https de hasta 500 caracteres con `CHECK profesionales_foto_check`): la
  foto de perfil del profesional, por enlace (sin subida de archivos). Es **aditiva** y corre antes que la `0100`; las fichas existentes quedan sin
  foto. No cuenta para la completitud de la ficha. Reversión: quita la columna y su `CHECK`.
- `0007_catalogo_secciones` crea `catalogo_secciones` (secciones propias de cada tienda: nombre de 2 a 40 único por tienda sin mayúsculas, `orden`)
  y `productos.seccion_id` (NULL = «Otros productos») con FK compuesta `(seccion_id, aliado_id)` → la sección es de la misma tienda y, al borrarla,
  el producto queda sin sección (`ON DELETE SET NULL (seccion_id)`). Es **aditiva** y corre antes que la `0100` (la `0100.down` también la vacía). La
  `0108_catalogo_datos_demo` (generada, `npm run db:sql-catalogo`; se omite con `INCLUIR_DATOS_DEMO=false`) crea 30 secciones en 6 tiendas de la
  demostración y asigna sus productos; su `.down` borra solo esas secciones por id. Contrato: [`docs/contrato-catalogo.md`](docs/contrato-catalogo.md).
- `0009_datos_referencia` (**no** es de demostración: corre siempre) inserta los 23 departamentos, 153 municipios y 7 categorías, copia literal
  de los `INSERT` de la `0100` (mismos id, textos y fechas; una prueba lo exige) con `ON CONFLICT DO NOTHING`. Sin ella, una base con
  `INCLUIR_DATOS_DEMO=false` no tenía municipios (nadie podía registrarse) ni categorías. En una base nueva con demostración corre antes que
  la `0100`, que omite esas filas sin fallar; en la desplegada no cambia nada. Su `.down` borra por id y se detiene si alguna fila está en
  uso. Las pruebas con el juego pequeño (`crearBaseDesechable`) y el generador histórico de la `0100` la omiten (`esMigracionDeDatosDeReferencia`).
- `0010_categorias_imagen` (foto de portada de las categorías) agrega `categorias.imagen` (enlace http/https ≤ 500, mismo `CHECK` que la `0006`) y la
  tabla `categoria_imagenes` (una foto subida por categoría: `tipo` JPEG/PNG/WebP, `datos bytea` de 1 byte a 2 MB guardado fuera de línea y sin
  comprimir, `version`, `actualizado_por`, `actualizado_en`). La foto subida se guarda en la base y no en disco porque el contenedor se recrea en cada
  despliegue. `version` sale de la secuencia `categoria_imagenes_version_seq` (no de un contador por fila) para que una categoría nunca repita versión aunque
  se quite la foto y se suba otra: la URL pública se cachea un año. Es aditiva, corre antes que la `0100` (la `0100.down` vacía también
  `categoria_imagenes`) y el listado público solo lee `version`, nunca los bytes. La `0110_categorias_fotos_datos_demo` (generada con `npm run db:sql-fotos`;
  se omite con `INCLUIR_DATOS_DEMO=false`) pone en `categorias.imagen` las mismas fotos de respaldo por categoría de la `0106`, sin pisar un enlace
  existente; su `.down` solo borra el enlace exacto de cada categoría.
- `0011_portada` (carrusel de la portada) crea `portada_config` (una sola fila, id = 1: `intervalo_segundos` 3..30, por defecto 6, y `autoplay`), `portada_slides` (`orden` 1..10 con UNIQUE **diferible**, para reordenar o compactar en una sola sentencia; textos con los mismos límites que la
  validación; botón completo o sin botón; enlace del botón: ruta interna o http/https; `imagen`: enlace como el de las categorías) y
  `portada_slide_imagenes` (la foto subida, igual que `categoria_imagenes`, con su secuencia de versiones). Inserta, también sin demostración, la
  configuración y UNA diapositiva inicial con el texto de la portada (id fijo `749c664f-c88b-5de2-933c-218e844faebe`), sin botón ni foto. La
  `0100.down` vacía `portada_slide_imagenes` (FK a `usuarios`) y conserva la configuración y las diapositivas. La `0111_portada_datos_demo`
  (escrita a mano; se omite con `INCLUIR_DATOS_DEMO=false`) le pone foto a la inicial (si sigue sin foto) y agrega al final, si no existen y sin
  pasar de 10, tres diapositivas con foto y botón de ids fijos (UUID v5 de `portada:slide:produccion|asistencia|transporte`); su `.down`
  borra solo las suyas que el administrador no cambió, quita la foto exacta de la inicial y vuelve a numerar.
- `0107_marca_zu_agro` cambia «Zu-Agroo» por «Zu Agro» en los textos guardados (descripción de roles y permisos, planes y membresías,
  motivos de suspensión, textos de establecimientos y experiencias) y en los comentarios del esquema; solo toca filas que tengan la marca
  vieja (sin efecto en tablas vacías) y nunca correos ni `pedido_eventos`. Su `.down` lo revierte.
- `0101_profesionales_datos_demo` repite ese mismo relleno **después** de la `0100`, para las bases nuevas con datos de demostración
  (en ellas la `0003` corre antes que la `0100`). Es una migración de datos de demostración: `INCLUIR_DATOS_DEMO=false` la omite.
- `0004_experiencias` (Zu Agro Experiencias) es **aditiva**: agrega el rol `anfitrion` (amplía el `CHECK` de `roles.codigo`, inserta el rol y sus
  permisos `experiencias.gestionar` y `experiencias.moderar`) y cuatro tablas nuevas, sin tocar columnas de tablas existentes, así que corre antes
  que la `0100` congelada. `establecimientos` (dueño `usuario_id` único —NULL si lo creó el admin—, `slug` estable, estado
  `pendiente|publicado|suspendido`, `plan`, `destacado`, `verificado`, tienda `aliado_id` opcional), `experiencias` (precio de referencia, horario,
  capacidad, `activa`, `destacada`, promoción con fecha de fin), `experiencia_solicitudes` (consultas de visitantes sin cuenta, con `acepta_datos`
  siempre `true`) y `establecimiento_eventos` (medición anónima, solo-inserción). Los vocabularios y las coherencias (coordenadas juntas, horas juntas,
  WhatsApp `573…`, motivo solo si está suspendido…) viven en `CHECK`; la invariante «un establecimiento publicado siempre está completo» la impone el
  servicio. Las tablas con `updated_at` crean su trigger `*_set_updated_at` (una prueba lo exige).
- `0102_experiencias_datos_demo` carga la demostración de Experiencias (ver [más abajo](#datos-de-demostración-migraciones-0100-y-0101)). Es una
  migración de datos de demostración: `INCLUIR_DATOS_DEMO=false` la omite. Está **generada** (`npm run db:sql-experiencias`).
- `0005_membresias` crea `membresia_config` (una fila: precios 19.900 a 39.900 y `exigir_membresia = true`), `membresia_planes`, `membresias` y
  `membresia_pagos`, la vista `v_membresia_vigente` y las funciones SQL de exposición (ver [Membresías](#membresías-el-único-ingreso-de-zu-agroo)), y los
  permisos `membresias.*`. Es aditiva y corre antes que la `0100`. La `0100.down` vacía `membresia_pagos`, `membresia_planes` y `membresias` (no la configuración).
- `0104_membresias_datos_demo` carga la demostración de Membresías (planes, membresías con su vigencia y pagos). Es una migración de datos de demostración
  (`INCLUIR_DATOS_DEMO=false` la omite), **generada** (`npm run db:sql-membresias`) y robusta: busca el plan por código, omite a los usuarios que no existan,
  ignora conflictos y no toca la configuración. Su `.down` borra por id y deja los planes y membresías que haya creado el admin.
- `0106_fotos_datos_demo` pone **fotos de demostración por enlace** para ver el catálogo «lleno»: `productos.imagen` por nombre (y, si no hay, la de su categoría),
  `establecimientos` y `experiencias` (`imagen` y `galeria`, máx. 3 y 2 fotos para respetar los límites de los planes) y `profesionales.foto` por correo (retratos de
  relleno; la columna la crea la `0006`). Son solo enlaces a fotos libres de Wikimedia Commons (CC0, dominio público, CC BY y, cuando no había alternativa, CC BY-SA):
  no se descarga ni se guarda ningún archivo, y los créditos están en [`docs/creditos-fotos.md`](docs/creditos-fotos.md). Es una migración de datos de demostración
  (`INCLUIR_DATOS_DEMO=false` la omite), **generada** (`npm run db:sql-fotos`) y no pisa nada: cada `UPDATE` solo toca filas sin foto. Su `.down` deja sin foto
  únicamente las filas cuyo valor sigue siendo uno de esos enlaces.

### Datos de demostración (migraciones 0100 y 0101)

`0100_datos_demo.up.sql` (unos 4,6 MB; se aplica en menos de un segundo) carga un juego de datos ficticio y grande para probar el front con
volumen real. La `0101_profesionales_datos_demo` completa después las fichas de profesionales (ver [Base de datos](#base-de-datos)):

| Qué | Cantidad |
| --- | --- |
| Productos | 1.906 (1.848 activos), en las 7 categorías |
| Aliados (proveedores) | 40: 35 aprobados, 3 pendientes de aprobación y 2 suspendidos |
| Usuarios | 129 (compradores, vendedores, administrador, transportadores y profesionales) |
| Pedidos | 790, con 2.781 eventos, pagos y calificaciones (las comisiones y liquidaciones que traía la `0100` las borra la `0103`) |
| Cotizaciones | 99 |
| Municipios | 153 |
| Profesionales | 8 fichas (5 publicadas y 3 en revisión: `andres.felipe@…`, `esteban.salcedo@…` y `lucia.hurtado@…`), 16 servicios y 8 municipios de atención; sin contactos ni calificaciones |
| Experiencias | 14 establecimientos (10 publicados, 3 pendientes y 1 suspendido) en Norte de Santander, Santander, Boyacá, Quindío y Risaralda; 38 experiencias de las 10 categorías; 28 solicitudes; ~3.400 eventos de los últimos 29 días; 5 anfitriones (`carolina@experiencias.demo.zuagroo.test`…), todos con `demo1234` |

- **Determinístico:** la `0100` se generó con `npm run db:sql-demo` (ver la advertencia de abajo).
- **Convive con el seed pequeño:** `npm run seed` encima de la `0100` no cambia nada (el juego pequeño es un subconjunto del grande, con los mismos ids).
  El juego pequeño no trae profesionales: sus fichas las crea el admin al asignar el rol (o `GET /profesionales/mi-perfil`) o las pruebas e2e.
- **Interruptor:** `INCLUIR_DATOS_DEMO=false` hace que el migrador **omita** las migraciones de datos de demostración (`0100`, `0101` y `0102`; por defecto se
  aplican). Debe estar así desde el primer `migrate`: si la `0100` ya quedó registrada en `schema_migrations`, quitar la variable no borra los datos.
- **Fichas de demostración en una instancia real:** con `INCLUIR_DATOS_DEMO=true` el directorio público muestra las 5 fichas publicadas de la `0100`
  (teléfonos y correos ficticios `@demo.zuagroo.test`, visibles solo con sesión). Para ocultarlas sin borrar nada, desactívalas desde
  `/admin/profesionales` o con la sentencia SQL de `docs/despliegue-easypanel.md` (sección 10, en el repo **zuu-front**).
- **Reversión (`migration:revert`):** revierte de una en una. Con la `0100`, la `0101` y la `0102` registradas el orden es **0103 → 0102 → 0101 → 0100 → 0004 → 0003** (la `0103.down` recrea vacías las tablas de comisiones que la `0100.down` necesita).
  - La `0101.down` no hace nada a propósito (solo completaba filas que ya existían).
  - La `0102.down` borra **por id** solo lo que insertó (los 14 establecimientos de demostración, con sus experiencias, solicitudes y eventos por
    `ON DELETE CASCADE`, y los 5 anfitriones). Los establecimientos reales no se tocan.
  - La `0100.down` hace `TRUNCATE` de **todas** las tablas de negocio, no solo de lo que cargó la migración; su lista incluye
    `profesional_contactos`, `profesional_municipios` y las cuatro tablas de Experiencias de la `0004` (sin `CASCADE`; por eso un revert encadenado pasa por la `0004` después de la `0100`). Un revert encadenado **vacía los datos de negocio**: es solo para
    desarrollo, nunca en una base con datos reales. En producción el rollback es redesplegar la imagen anterior o restaurar la copia de seguridad.
  - Con la `0100`, la `0101` y la `0102` en `schema_migrations`, `migration:revert` exige `INCLUIR_DATOS_DEMO` distinto de `false`: si no, el migrador no las ve
    en el disco y falla con «La migración 0101 está registrada pero no existe en el disco».
- **La `0100` está congelada** (ya corre en entornos reales). Una prueba (`src/database/migrador.spec.ts`) guarda el sha256 de `0001`, `0002` y
  `0100` (`.up.sql`). **No ejecutes `npm run db:sql-demo`** en esta etapa: regenera la `0100` y cambia su huella (la prueba fallaría). Su
  `.down.sql` se editó a mano (lista del `TRUNCATE`) y otra prueba exige que liste todas las tablas de negocio de las migraciones de esquema.
  Para cambiar o ampliar datos de demostración agrega una migración nueva cuyo nombre termine en `_datos_demo` (así `INCLUIR_DATOS_DEMO=false` la
  omite); la `0100` y la `0101` no se editan una vez desplegadas (el migrador solo avisa si la huella cambia y no vuelve a aplicarlas).
- **Generador y seed tras el retiro de comisiones:** el generador histórico (`src/database/datos-demo`) prepara su esquema temporal **sin** la `0103` (porque
  escribe comisiones y liquidaciones) y lee el juego base de `seeds/data`, donde se conservan `comisiones.json`, `liquidaciones.json`, `comision-config.json` y el
  campo `comision` de `pedidos.json` solo para él. `npm run seed` y `db:reset` **omiten** esas tablas si no existen (`to_regclass`), así funcionan en una base ya migrada.
- Las pruebas e2e de la API **no** usan la `0100`: crean su base desechable sin ella y siembran el juego pequeño. Solo
  `test/migraciones-profesionales.e2e-spec.ts` la aplica, en sus propias bases (ver [Pruebas](#pruebas)).

### Seeds (juego pequeño)

`npm run seed` lee `src/database/seeds/data/*.json` y los aplana en sus tablas (unidades, precios por volumen, inventario, cobertura, ítems,
roles…), hasheando `password` con bcrypt (si el hash existente ya corresponde a la misma clave, lo conserva). Es **idempotente**
(`INSERT … ON CONFLICT DO UPDATE` solo de lo que cambió; `pedido_eventos` con `DO NOTHING`): correrlo dos veces deja el mismo estado y restaura
los datos de demostración. Tras probar cambios de estado, `npm run db:reset` deja todo como al principio.

Resultado esperado del juego pequeño (con `INCLUIR_DATOS_DEMO=false`): 3 departamentos, 8 municipios, 7 categorías, 13 usuarios, 7 aliados (6 aprobados + 1 pendiente), 30 productos
(31 unidades), 10 pedidos, 30 eventos, 6 pagos, 16 calificaciones, 1 cotización (sin profesionales: sus fichas las
crea el admin al asignar el rol o las pruebas e2e).

## Decisiones técnicas

- **NestJS 12 en ESM** (plantilla oficial de `nest new`): TypeScript estricto, `module: nodenext` (los imports relativos llevan `.js`),
  Vitest + oxlint como herramientas de prueba y lint.
- **Acceso a datos con `pg` y SQL explícito**, sin ORM: la migración es SQL revisable (la única fuente de verdad del esquema), no hay
  entidades duplicadas que mantener y las consultas (filtros, agregaciones, bloqueos `FOR UPDATE`) se leen tal cual se ejecutan. Todo va
  parametrizado (`$1…`). Las columnas `snake_case` se exponen en camelCase automáticamente; las listas de columnas son explícitas, así que
  `password_hash` nunca puede salir por la API.
- **Migraciones propias** (`.up.sql`/`.down.sql` + tabla `schema_migrations` con huella y bloqueo consultivo): sin dependencias extra.
- **Autenticación:** JWT de acceso (por defecto 15 min; `.env` de desarrollo usa 1 h) y de refresco (7 días) con secretos distintos y claim
  `typ` (un refresh no sirve como acceso). Contraseñas con `bcryptjs`. El login responde igual de lento si el correo no existe. Los roles
  se aplican con guardas globales y `@Roles()`; las rutas son privadas por defecto y `@Publica()` las abre.
- **Seguridad:** `helmet`, CORS solo a `CORS_ORIGINS` (`http://localhost:4200`), `ValidationPipe` con `whitelist`, límite de peticiones
  (`@nestjs/throttler`: 120/min por IP; 10/min en login/registro/refresh; 30/min en el registro de contactos con profesionales), errores 500 sin filtrar detalles internos.
- **Respuestas de listado de tiendas:** `GET /aliados` devuelve el arreglo completo (como el contrato `AliadosService` del front), no `{ data, meta }`.

## Pruebas

- `npm test`: **427 pruebas unitarias** en 33 archivos, sin base de datos (máquina de estados, precio por volumen, comparador, creación de
  pedido —stock, totales, códigos—, DTO de filtros, guardas JWT/roles, filtro de errores, validación en español, entorno, migraciones y
  coherencia de los datos semilla; panel del vendedor —periodos en hora de Colombia, ventas, tramos de precio, perfil—, agregaciones de
  administración; **profesionales** —vocabularios y mapeo de especialidades, reglas de la ficha,
  DTO—, huella sha256 de las migraciones congeladas y coherencia entre la `0003` y la `0101`; **experiencias** —campos y fechas, reglas del establecimiento y de la experiencia, completitud, slug, solicitudes, mapeo, el dataset de demostración y el SQL generado de la `0102`—).
- `npm run test:e2e`: **396 pruebas** en 11 archivos, con la app completa. Ninguna toca la base de desarrollo: cada archivo crea su **base
  desechable** (`<DB_NAME>_e2e_<etiqueta>`), la migra **sin** la `0100`, siembra el juego pequeño y la elimina al terminar, así que dan el mismo resultado
  aunque tu base local tenga los datos grandes. Solo hace falta un PostgreSQL con permiso `CREATEDB` (`docker compose up -d`).
  Los archivos de profesionales y de experiencias fijan `THROTTLE_CONTACTOS_LIMIT`, `THROTTLE_SOLICITUDES_LIMIT` y `THROTTLE_EVENTOS_LIMIT` en 10000 (en `vitest.config.e2e.ts`); las pruebas del `429` los bajan solo dentro de su archivo, y van al final porque el contador no se reinicia dentro del minuto.
- `test/app.e2e-spec.ts` (42 pruebas): catálogo, auth, alcance por rol, transiciones inválidas, Swagger, inmutabilidad de eventos. Solo lee o
  provoca rechazos antes de escribir.
- `test/busqueda.e2e-spec.ts` (19 pruebas, solo lee): sugerencias del buscador, facetas y los filtros de búsqueda (texto por palabras,
  rango de precio, marca, municipio del proveedor, orden por costo total y validación).
- `test/pedidos-escritura.e2e-spec.ts` (34 pruebas, entra en `npm run test:e2e`): **escritura** (crear pedido → aceptar → confirmar → entregar,
  `SIN_STOCK`, `SIN_COBERTURA`, códigos consecutivos con pedidos simultáneos, cotizaciones, favoritos, listas, `PATCH /auth/me`, productos).
  Corre en una **base desechable** (`<DB_NAME>_e2e_escritura`): la crea en el mismo servidor, migra y siembra, y la borra al terminar; nunca
  toca la base de desarrollo (aborta si la app no quedó conectada a la desechable).
- `test/mi-tienda.e2e-spec.ts` (59 pruebas) y `test/admin.e2e-spec.ts` (64 pruebas): panel del vendedor y administración, con **escritura**
  (crear/editar/desactivar/eliminar productos, inventario, perfil, aprobar/suspender/reactivar tiendas, usuarios, reportes) y el aislamiento por tienda. Usan una base desechable por archivo (`test/helpers/base-desechable.ts`:
  `<DB_NAME>_e2e_<etiqueta>_<pid>`) y `levantarApp` **aborta si la app no quedó conectada a ella**: `AppModule` se importa de forma
  dinámica después de apuntar `DB_NAME`, porque `ConfigModule.forRoot` lee el entorno al importar el módulo.
- `test/profesionales.e2e-spec.ts` (40 pruebas) y `test/admin-profesionales.e2e-spec.ts` (20 pruebas): directorio (sesión opcional, token vencido,
  cuenta desactivada, filtros), ficha propia (`GET`/`PUT`, servicios por id, validaciones por campo, rol revocado), contactos (deduplicación,
  `CONTACTO_PROPIO`, `NO_RECIBE_CONSULTAS`, límite `429`, concurrencia) y moderación (verificar, quitar verificación, desactivar,
  `FICHA_INCOMPLETA`, efectos del cambio de rol). Cada archivo usa su base desechable, como los anteriores.
- `test/migraciones-profesionales.e2e-spec.ts` (7 pruebas): solo SQL, sin levantar Nest. Crea **tres bases** `<DB_NAME>_mig_<etiqueta>_<pid>` y las
  destruye al terminar: una «ya desplegada» (0001, 0002 y 0100 y encima la 0003 y la 0101), una nueva con demostración y una nueva sin ella. Comprueba
  que ambos caminos dan el mismo resultado (5 publicadas, 3 en revisión, 16 servicios, 8 municipios de atención), el trigger de invariantes y la
  reversión encadenada. Es la más lenta (aplica la `0100`, de unos 4,6 MB, en dos bases; `beforeAll` con 120 s).
  Excluye las migraciones de Experiencias (`0004` y `0102`) en todos sus escenarios, salvo la reversión encadenada, que aplica antes la `0004` (la `0100.down`
  hace `TRUNCATE` de sus tablas).
- `test/experiencias.e2e-spec.ts` (63 pruebas), `test/admin-experiencias.e2e-spec.ts` (48) y `test/migraciones-experiencias.e2e-spec.ts` (13): Experiencias.
  **Público** (catálogo con relevancia, filtros, `q` sin tildes, paginación y validación; perfil con experiencias activas y promociones vencidas; solicitudes sin
  cuenta con consentimiento; eventos; `404` para no publicados; límites `429`), **anfitrión** (rol comprobado en la base, establecimiento creado vacío una sola
  vez aun con peticiones simultáneas, `PUT` con validación por campo y la invariante I1, CRUD de experiencias, aislamiento entre dueños, solicitudes y
  resumen de 30 días, registro con `rol: 'anfitrion'`), **admin** (lista y filtros, crear y editar, `PATCH` de estado, validación, destacado, plan, tienda y
  dueño con todo-o-nada, experiencias, bandeja global, cambio de rol y `establecimientosPorAprobar`) y **migraciones** (0004 y 0102 sobre una base ya
  desplegada, nueva con demostración y nueva sin ella; idempotencia de la 0102, reversión por id y CHECK de la base).
- `test/transporte.e2e-spec.ts` (25 pruebas) y `test/migraciones-transporte.e2e-spec.ts` (9): Transporte. Directorio y filtros, perfil público y `404`, membresía
  exigida (visibilidad, prioridad e insignia), solicitudes sin cuenta con autorización de datos, panel (perfil creado una sola vez aun con peticiones simultáneas, validación
  por campo y por zona, rol y cuenta leídos de la base), bandeja, administración (verificar exige perfil completo, desactivar), registro con `rol: 'transportador'` y el `429`;
  y las migraciones `0008`/`0109` sobre una base desplegada, nueva con demostración (con la reversión de la `0100`) y nueva sin ella (CHECK, trigger de slug y reversión).
- `test/categorias-imagen.e2e-spec.ts` (20 pruebas) y `test/migraciones-categorias.e2e-spec.ts` (11): foto de portada de las categorías. Listado público con
  el enlace de demostración y después con la ruta de la foto subida (la versión cambia al reemplazarla y también al volver a subir después de quitarla),
  subida de PNG, JPEG y WebP (el tipo sale de los bytes, no de la cabecera), rechazo de un `.txt` renombrado, de un SVG y de más de 2 MB, foto sin
  archivo, en otro campo o doble, cabeceras de la foto (`Content-Type`, caché, `ETag`, `304`, `Cross-Origin-Resource-Policy: cross-origin`), `404`,
  `DELETE` idempotente, `401`/`403` y Swagger; y las migraciones `0010`/`0110` sobre una base desplegada (CHECK, restricciones de la tabla, la `0110` no
  pisa un enlace propio, reversión de la `0110` y cadena hasta la `0010` pasando por la `0100.down`), una nueva sin demostración y la reversión de la
  `0010`, que deja el esquema como estaba.
- `test/portada.e2e-spec.ts` (28 pruebas) y `test/migraciones-portada.e2e-spec.ts` (15): carrusel de la portada. Público (solo activas y en orden,
  forma exacta), crear (al final, recortado, inactiva oculta al público), validación por campo (título, topes, formato del enlace, botón completo),
  editar (`null`/`""`, resultado validado, `SIN_CAMBIOS`, `404`), reordenar (exactamente todas), límite de 10 con peticiones simultáneas,
  borrar (204 y 1..n), foto de fondo (subida, cabeceras, `304`, inactivas, reemplazo y versión nueva, rechazos, quitar idempotente),
  configuración, `401`/`403` en todas las rutas del admin y Swagger; y las migraciones `0011`/`0111` sobre una base desplegada (la `0111` no
  pisa cambios del administrador; reversión y cadena por la `0100.down`), una nueva sin demostración (CHECK, UNIQUE diferible, llaves), la
  reversión de la `0011` y una nueva con demostración (exactamente las 4 diapositivas; tope de 10).
- `test/migraciones-comisiones.e2e-spec.ts` (7 pruebas): migración `0103` (retiro de comisiones y liquidaciones) sobre una base ya desplegada con demostración (790 comisiones y 157 liquidaciones que se borran sin tocar pedidos ni pagos; reversión que recrea las tablas vacías; cadena hasta la `0100`) y sobre una nueva sin demostración, y `npm run seed` sin las tablas de comisiones.
- `test/membresias.e2e-spec.ts` (53 pruebas): planes públicos y del admin (código generado, precio fuera de rango, validación en dos capas, orden), configuración,
  «Mi membresía» (solicitar, retirar, carrera de dos solicitudes simultáneas, rol y cuenta leídos de la base), aprobación con pago y vigencia, cambio de nivel,
  renovación vigente y vencida, cancelación, asignación directa, filtros y paginación, resumen e ingresos, panel general y el interruptor `exigirMembresia`.
- `test/migraciones-membresias.e2e-spec.ts` (11 pruebas): `0005` y `0104` sobre una base ya desplegada, nueva con demostración (con reversión y re-aplicación)
  y nueva sin ella; planes ya existentes con otro id y vista y funciones de exposición.
- Unitarias de membresías: dominio puro (`modules/membresias/domain`: vigencias, planes, pagos, acciones, mapeo y agregaciones), el ayudante de límites
  (`common/membresias`) y el dataset y el SQL generado de la `0104` (`seeds/datos-membresias.spec.ts`).
- Si una e2e no puede crear su base desechable se **omite con aviso** («se omiten las pruebas…»); la CI falla si aparece esa frase.

## Despliegue (Docker / Easypanel)

El `Dockerfile` (multi-etapa, `node:22-alpine`, usuario `node`, puerto **3000**, `HEALTHCHECK` a `/api/v1/health`) compila y deja solo las dependencias de
producción. El arranque (`docker-entrypoint.sh`) **aplica las migraciones pendientes** y, si `SEED_ON_START=true`, siembra el juego pequeño **solo si la
base está vacía**; después inicia la API.

| Variable | Obligatoria | Para qué sirve |
| --- | --- | --- |
| `DATABASE_URL` | sí | `postgres://usuario:clave@host:5432/base` (alternativa: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | sí | Secretos distintos, de 32+ caracteres (`openssl rand -hex 32`). Si faltan, el contenedor se detiene con un mensaje claro |
| `CORS_ORIGINS` | sí | Origen(es) del front, separados por coma, sin barra final (`https://app.midominio.com`) |
| `INCLUIR_DATOS_DEMO` | no (`true`) | `false` omite las migraciones de datos de demostración, `0100`, `0101` y `0102` (entorno sin datos ficticios) |
| `SEED_ON_START` | no (`false`) | Siembra el juego pequeño si la base está vacía |
| `TRUST_PROXY` | no (`1` en producción) | Saltos de proxy confiables; con Traefik/Easypanel es `1` (si no, el límite de intentos ve la IP del proxy) |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `BCRYPT_ROUNDS`, `THROTTLE_LOGIN_LIMIT`, `THROTTLE_GENERAL_LIMIT` | no | Ver `.env.example` |
| `THROTTLE_CONTACTOS_LIMIT` | no (`30`) | Peticiones por minuto y por IP al registro de contactos de profesionales (`POST /profesionales/:id/contactos`); entero ≥ 1. El directorio solo tiene el límite global |
| `THROTTLE_SOLICITUDES_LIMIT`, `THROTTLE_EVENTOS_LIMIT` | no (`5`, `60`) | Peticiones por minuto y por IP a las solicitudes de visitantes (`POST /experiencias/establecimientos/:slug/solicitudes`) y a los eventos de interés (`…/eventos`) de Experiencias; enteros ≥ 1 |

```bash
docker build -t zuu-back .
docker run -p 3000:3000 -e DATABASE_URL=postgres://… -e JWT_ACCESS_SECRET=… -e JWT_REFRESH_SECRET=… -e CORS_ORIGINS=http://localhost:4200 zuu-back
```

Verificado con la imagen y un PostgreSQL limpio: aplica `0001` a `0004`, `0100`, `0101` y `0102`; con `INCLUIR_DATOS_DEMO=false` solo `0001` a `0004` (y con
`SEED_ON_START=true` carga el juego pequeño); al reiniciar responde «No hay migraciones pendientes» y no vuelve a sembrar; sin secretos termina con código 1.
En un despliegue que ya tenía la `0100`, el arranque aplica solo la `0003` y la `0101`.

**Actualizar un despliegue existente a Experiencias:** primero la API (migra sola: `0004` y, si la base ya tenía datos de demostración, `0102`) y después el
front. Es aditiva: el front anterior no usa lo nuevo y el back nuevo no rompe nada de lo anterior. Los anfitriones de demostración usan `demo1234`:
con datos reales, desactívalos (`UPDATE usuarios SET activo = false WHERE email LIKE '%@experiencias.demo.zuagroo.test'`) o despliega con `INCLUIR_DATOS_DEMO=false`.

**Actualizar un despliegue existente a Membresías:** el back migra solo: `0005` (esquema), `0103` (**borra** las tablas y los datos de comisiones y liquidaciones) y,
si la base ya tenía datos de demostración, `0104`. **Ojo con la visibilidad:** `exigir_membresia` queda en `true`, así que una tienda, un establecimiento o una
ficha **con dueño y sin membresía vigente deja de salir en los listados**. La demostración ya trae membresías, pero lo que hayas creado tú no: dale una con
`POST /admin/membresias` (o «Asignar» en el panel; una cortesía de 6 meses sirve para aliados fundadores) o apaga `exigirMembresia` en el panel de Membresías →
Configuración mientras tanto. No hay variables de entorno nuevas.

**Actualizar un despliegue existente a la Entrega 2A:** primero la API (migra sola: `0003` y, si la base ya tenía datos de demostración, `0101`) y después
el front; copia de seguridad antes y comprobación con `curl`. Las migraciones son aditivas: el back anterior funciona sobre el esquema nuevo, así que el
rollback es redesplegar la imagen anterior (**no** uses `migration:revert` en producción: revertiría la `0101`, luego la `0100` —que vacía los datos de
negocio— y luego la `0003`). Con el front nuevo y un back anterior, `GET /profesionales` da 404. Paso a paso, con la puerta de control:
`docs/despliegue-easypanel.md` §10 en el repo **zuu-front**.

**Ensayo de la actualización en una base desechable** (nunca en `zuagroo`): reproduce «Easypanel hoy» (la `0100` ya aplicada, sin la `0003`) con el árbol de
`main` y aplica encima la rama de la entrega.

```bash
docker compose up -d
P() { docker exec -i zuagroo-postgres psql -U zuagroo -v ON_ERROR_STOP=1 "$@"; }
P -d postgres -c "CREATE DATABASE zuagroo_ensayo"
mkdir /tmp/zuu-back-main && git archive main | tar -x -C /tmp/zuu-back-main
ln -s "$PWD/node_modules" /tmp/zuu-back-main/node_modules && cp .env /tmp/zuu-back-main/.env
export DB_NAME=zuagroo_ensayo INCLUIR_DATOS_DEMO=true         # las variables del entorno tienen prioridad sobre .env
( cd /tmp/zuu-back-main && npm run migration:run )            # aplica 0001, 0002 y 0100
npm run migration:status        # pendientes: 0003_profesionales_ficha y 0101_profesionales_datos_demo
npm run migration:run           # aplica las dos
npm run migration:run           # «No hay migraciones pendientes.»
P -d zuagroo_ensayo -c "SELECT count(*) FILTER (WHERE verificado) AS publicadas, count(*) FILTER (WHERE ficha_completa AND NOT verificado) AS en_revision, count(*) AS total FROM profesionales"   # 5 | 3 | 8
# limpieza
unset DB_NAME INCLUIR_DATOS_DEMO; rm -rf /tmp/zuu-back-main; P -d postgres -c "DROP DATABASE zuagroo_ensayo"
```

Guía paso a paso para Easypanel (base de datos, API, front, dominios, problemas frecuentes): `docs/despliegue-easypanel.md` en el repo **zuu-front**.
`.github/workflows/ci.yml` corre tipos (`npm run typecheck`), lint, pruebas y build, comprueba que las migraciones viajen a `dist/` (la imagen las necesita)
y corre las e2e con PostgreSQL, **fallando si alguna queda omitida**; `deploy.yml` (manual, opcional) publica la imagen en GHCR y avisa a Easypanel. La CI
solo corre en `push` y *pull request* hacia `main`: para verla, abre un PR (puede ser borrador).

## Pendientes y deuda técnica

- **Puesta en marcha real:** resuelto lo técnico (base sin demostración con geografía y categorías por la `0009`, primer admin con
  `npm run admin:crear`); los pasos y los pendientes no técnicos (términos, política de datos de la Ley 1581, contacto, planes) están en
  [`docs/lanzamiento.md`](docs/lanzamiento.md). Los municipios son los 153 de siempre, no los más de 1.100 de Colombia.
- **Profesionales**: no hay forma de calificarlos (`calificacion` y `num_calificaciones` valen 0); no hay ficha pública por profesional ni se
  listan en el `sitemap.xml`; no se guarda la autorización del profesional para publicar sus datos (Ley 1581 de 2012) ni hay política de tratamiento
  de datos ni canal de soporte; un usuario registrado puede obtener todos los teléfonos y correos con una sola petición (riesgo aceptado, mitigado
  con el límite global y el de contactos; el directorio no tiene límite propio); una ficha verificada que se edita sigue publicada hasta que el
  admin le quite la verificación; sin compresión de respuestas (el directorio puede pesar ≈ 750 KB con 300 fichas: activa gzip en el proxy);
  tampoco hay motivo de desactivación ni notificaciones.
- **Experiencias**: las fotos son URL (no hay subida de archivos ni almacenamiento); no se envían correos (las solicitudes solo se ven en el panel del
  anfitrión y del admin); no hay reservas, calendario, disponibilidad ni pagos (etapa 3 de la propuesta) ni cobro de membresías (`plan` y `destacado`
  son etiquetas); las estadísticas son contadores de 30 días (sin series ni por experiencia); las solicitudes de visitantes guardan datos personales
  con su autorización pero aún no hay política de tratamiento de datos ni plazo de retención; los eventos (vista, WhatsApp, teléfono) se pueden inflar
  (límite por IP, sin detección de bots); el catálogo no ordena por distancia ni tiene facetas con conteos; el perfil público no está en el `sitemap.xml`
  (lo arma el front); quitar el rol a un anfitrión no desvincula su establecimiento (el admin lo suelta con `usuarioId: null`).
- **Paginación de listados «completos»:** `GET /pedidos` y `/admin/usuarios` aceptan hasta 500 por página y `/admin/operaciones` hasta
  10 000 (`@PorPaginaMax`), porque el front los carga de una vez; el tope general es 100. Con mucho más volumen hay que paginar de verdad en el front.
- **Mi tienda / admin**: `visitas.periodo` del resumen es una estimación (promedio diario × días del periodo) porque solo se guarda el total
  de visitas; no se pueden eliminar productos ni quitar unidades con historial de pedidos o cotizaciones (solo desactivar); el logo viaja
  como `data:` URL dentro de un JSON de ≤ 100 KB (para logos grandes haría falta subir el límite del cuerpo o un endpoint de carga); las
  agregaciones de ventas se calculan en memoria sobre las filas de venta (basta para el MVP; con mucho volumen, pasarlas a SQL/vistas).
- **Pedidos y cotizaciones**: el stock se valida al crear pero solo se descuenta al confirmar (dos pedidos pueden comprometer las mismas
  existencias; la confirmación no re-valida y el inventario nunca baja de cero). `metodoPago` no se contrasta con `aliados.metodos_pago`.
  La comisión usa la categoría del primer renglón (un pedido con varias categorías no se parte). El estado de una cotización no sigue al del
  pedido (queda `enviada`; `vencida`/`aceptada`/`respondida` no se asignan todavía).
- `PATCH /auth/me` no renueva el JWT en uso: el nombre de los eventos que firma el usuario cambia con el siguiente login o refresh.
- **Refresh tokens sin revocación ni rotación**: no hay lista en base de datos; un usuario desactivado conserva su token de acceso hasta
  que venza (las guardas confían en el JWT, sin consultar la base por petición; los endpoints de profesionales sí comprueban en la base que la cuenta
  siga activa y con el rol). Tras un cambio de rol hecho por el admin, el JWT del afectado conserva el rol viejo hasta renovarse (≤ 15 min).
  Siguiente paso: tabla `refresh_tokens` con rotación.
- `POST /auth/recuperar` no envía correo (no hay servicio de correo); no hay verificación de correo ni cambio de contraseña.
- `calificacion`/`num_calificaciones` de tiendas y productos están denormalizadas: falta recalcularlas al crear una calificación.
- La búsqueda de texto usa `unaccent(...) LIKE`; con catálogos grandes conviene un índice trigram o `tsvector`.
- Swagger queda habilitado también en producción; decidir si se restringe.
- `npm audit` reporta 2 avisos moderados en `minimatch`, dependencia de desarrollo de `@nestjs/cli` (no se incluye en producción).

## Solución de problemas

- **`ECONNREFUSED` en 5433:** `docker compose up -d` y espera a que `docker ps` muestre el contenedor `healthy`.
- **El puerto 5433 está ocupado:** cambia `DB_PORT` en `.env` y vuelve a levantar el contenedor (`docker compose up -d`).
- **Empezar de cero:** `npm run db:reset` (deja la base con los datos grandes; con `INCLUIR_DATOS_DEMO=false npm run db:reset`, solo con el juego pequeño). Para borrar también el volumen de Docker: `docker compose down -v`.
- **El front muestra «Revisa los datos enviados» (400) en una pantalla:** pidió un `perPage` mayor que el tope de ese endpoint (ver Pendientes); revisa la respuesta en la pestaña Red.
- **Las pruebas e2e se omiten con aviso:** no se pudo crear la base desechable (PostgreSQL apagado o usuario sin `CREATEDB`).
- **`migration:revert` falla con «La migración 0101 está registrada pero no existe en el disco»:** la base tiene la `0100` y la `0101` y estás con
  `INCLUIR_DATOS_DEMO=false`, que las oculta al migrador. Reviértelas con `INCLUIR_DATOS_DEMO=true` (vacía los datos de negocio: solo en desarrollo).
- **`npm test` falla en «0001, 0002 y 0100 están congeladas»:** alguien editó esas migraciones o ejecutó `npm run db:sql-demo`, que regenera la `0100`.
  Restáurala con `git checkout -- src/database/migrations/0100_datos_demo.up.sql`.
- **`429` al pulsar «Llamar» o «WhatsApp» en el directorio:** límite `THROTTLE_CONTACTOS_LIMIT` por IP; si pasa con pocos usuarios, `TRUST_PROXY` no está en `1`.
- **`429` al enviar una solicitud o abrir un perfil de Experiencias:** límites `THROTTLE_SOLICITUDES_LIMIT` (5 por minuto) y `THROTTLE_EVENTOS_LIMIT` (60)
  por IP; si pasa con pocas personas, `TRUST_PROXY` no está en `1` (todas llegan con la IP del proxy).
- **`409 PERFIL_INCOMPLETO` al guardar o publicar un establecimiento:** `detalles` dice qué falta (resumen, descripción, contacto, condiciones, bioseguridad o
  una experiencia activa). Un establecimiento publicado no puede quedar incompleto: suspéndelo antes (solo el admin) o completa el dato.
