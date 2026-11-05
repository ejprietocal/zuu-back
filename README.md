# zuu-back · Zu-Agroo (backend)

API REST del marketplace agropecuario **Zu-Agroo** (Etapa 1 · MVP). NestJS 12 + PostgreSQL 16, autenticación JWT por roles,
Swagger en `/api/docs` y datos de demostración idénticos a los del mockup de Angular (repo hermano **zuu-front**).

> Todo es ficticio: usuarios, contraseñas y datos de demostración. Los secretos del `.env.example` son solo para desarrollo local.

## Levantarlo (5 comandos)

Requisitos: **Node.js ≥ 22.12** y **Docker**.

```bash
docker compose up -d          # PostgreSQL 16 en el contenedor «zuagroo-postgres» (puerto 5433 del host)
npm install
npm run migration:run         # crea las tablas y carga los datos de demostración grandes (migración 0100)
npm run seed                  # opcional: restaura el juego pequeño de seeds (idempotente)
npm run start:dev             # API en http://localhost:3000/api/v1
```

Con `INCLUIR_DATOS_DEMO=false` la migración `0100` se omite y quedan solo las tablas: ahí sí hace falta `npm run seed` para tener datos
(ver [Datos de demostración](#datos-de-demostración-migración-0100)).

- **Swagger:** <http://localhost:3000/api/docs> (JSON en `/api/docs-json`). Inicia sesión con `POST /auth/login`, copia el
  `accessToken` y pégalo en **Authorize**.
- **Salud:** `GET http://localhost:3000/api/v1/health` (comprueba también la conexión a PostgreSQL).
- La configuración sale de `.env` (hay un `.env` local de desarrollo y un `.env.example` documentado; `.env` está en `.gitignore`).

### Usuarios de prueba (contraseña `demo1234`)

Existen en los dos juegos de datos (el grande agrega más: 129 usuarios en total). Las notas de la tabla describen el juego pequeño: con el
grande, p. ej., `ricardo…` tiene 26 pedidos y no 2.

| Rol | Correo | Notas |
| --- | --- | --- |
| admin | `admin@demo.zuagroo.test` | Ve todos los pedidos, comisiones y liquidaciones |
| vendedor | `ricardo@san-isidro.demo.zuagroo.test` | Avícola San Isidro (2 pedidos) |
| vendedor | `patricia@la-esperanza.demo.zuagroo.test`, `hernan@la-cuchilla…`, `sandra@rio-bravo…`, `julian@granja-cundi…`, `oscar@maquiagro…` | Una tienda aprobada por correo |
| vendedor | `nubia@campo-verde.demo.zuagroo.test` | Tienda **pendiente** de aprobación (no sale en el marketplace) |
| comprador | `carlos@demo.zuagroo.test`, `luz@demo.zuagroo.test`, `jhon@demo.zuagroo.test` | Ven solo sus pedidos |
| transportador | `wilmer@demo.zuagroo.test` | Etapa 2 (sin endpoints propios todavía) |
| profesional | `camila@demo.zuagroo.test` | Etapa 2 (sin endpoints propios todavía) |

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
| `npm run migration:revert` | Revierte la **última** migración aplicada (usa su `.down.sql`) |
| `npm run migration:status` | Lista migraciones aplicadas y pendientes |
| `npm run migration:run:prod` | Igual que `migration:run`, desde `dist/` (sin `tsx`) |
| `npm run seed` | Siembra el juego pequeño de datos de demostración (idempotente). `seed:prod` lo corre desde `dist/`; con `--si-vacia` solo siembra si no hay usuarios |
| `npm run db:reset` | Borra el esquema, migra y siembra de nuevo (**solo desarrollo**; rechaza `NODE_ENV=production`) |
| `npm run db:sql-demo` | Regenera el SQL de la migración `0100_datos_demo` (base temporal + `pg_dump`); es determinístico: dos corridas dan el mismo archivo |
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
`NOMBRE_INVALIDO` y `MUNICIPIO_INVALIDO`.
Las respuestas tienen exactamente la forma de los modelos de `src/app/core/models` de **zuu-front** (camelCase).

### Implementado (conectado a PostgreSQL)

| Endpoint | Acceso |
| --- | --- |
| `POST /auth/login`, `POST /auth/register`, `POST /auth/refresh`, `POST /auth/recuperar` (respuesta fija, sin correo) | público (con límite de intentos) |
| `GET /auth/me`, `PATCH /auth/me` (`nombre` ≥ 3 letras, `telefono`, `finca`, `municipioId` existente; devuelve el usuario) | autenticado |
| `GET /categorias`, `/departamentos`, `/municipios?departamento=` | público |
| `GET /productos` (`q`, `categoria`, `municipio`, `departamento`, `aliado`, `ids=id1,id2`, `destacados`, `soloDisponibles`, `soloCobertura`, `distanciaMaxKm`, `orden`, `page`, `perPage`) | público |
| `GET /productos/:idOSlug?municipio=` (con `municipio` añade `distanciaKm`, `cubreMunicipio`, `costoEnvioEstimado`), `GET /productos/:idOSlug/comparar?municipio=&cantidad=&unidad=`, `GET /productos/:idOSlug/relacionados?limite=4` | público |
| `GET /aliados`, `GET /aliados/:idOSlug`, `/aliados/:idOSlug/productos`, `/aliados/:idOSlug/calificaciones` | público (una tienda pendiente solo la ve su dueño o el admin) |
| `POST /pedidos` (un pedido por proveedor; `SIN_STOCK`, `SIN_COBERTURA`, comisión pendiente, código `ZA-AAAA-NNNN`) | comprador |
| `GET /pedidos` (`estado=creado,aceptado` lista separada por comas, `aliadoId` solo admin, `q`, `page`, `perPage` hasta **500**), `GET /pedidos/:id`, `/pedidos/:id/eventos`, `/pedidos/:id/pagos` | comprador (los suyos), vendedor (los de su tienda), admin (todos) |
| `PATCH /pedidos/:id/estado` | comprador, vendedor, admin según la máquina de estados |
| `POST /cotizaciones` (crea también el pedido `origen: cotizacion`, pago por acuerdo; código `CT-AAAA-NNNN`, vigente 7 días) | comprador |
| `GET /cotizaciones` (arreglo, sin paginar), `GET /cotizaciones/:id` (UUID o código) | comprador (las suyas), vendedor (las de su tienda), admin (todas) |
| `GET /favoritos` (UUID de productos), `PUT /favoritos/:productoId` (alterna y responde `{ favorito }`) | comprador (los suyos) |
| `GET /listas-recurrentes`, `POST /listas-recurrentes` (crea), `PUT /listas-recurrentes/:id` (reemplaza nombre y renglones), `DELETE /listas-recurrentes/:id` (idempotente, 204) | comprador (las suyas) |
| `GET /comisiones` (`estado`, `periodo=YYYY-MM`, `aliadoId` solo admin, `page`, `perPage` hasta **500**), `GET /liquidaciones` (`estado`, `periodo`, `aliadoId` solo admin; arreglo, sin paginar) | vendedor (su tienda), admin (todas) |
| `GET /mi-tienda/resumen?periodo=7d\|30d\|mes` (ventas = subtotal de pedidos **entregados** por día de entrega en hora de Colombia, serie diaria real, comisiones, pendientes) | vendedor (solo su tienda) |
| `GET /mi-tienda/productos` (`q`, `categoria` UUID o slug, `activo`, `disponibilidad=disponible\|bajo\|agotado`, `page`, `perPage`), `GET /mi-tienda/productos/:idOSlug`, `POST /mi-tienda/productos` (producto + unidades + precios por volumen + inventario, en transacción), `PUT /mi-tienda/productos/:idOSlug` (reemplaza datos y unidades), `PATCH /mi-tienda/productos/:idOSlug` `{activo}`, `DELETE /mi-tienda/productos/:idOSlug` (204; `PRODUCTO_CON_PEDIDOS` si hay pedidos en curso o historial) | vendedor (solo su tienda) |
| `GET /mi-tienda/inventario`, `PATCH /mi-tienda/inventario/:unidadId` `{cantidad, umbralBajo?}` (`actualizadoEn` solo cambia si cambia la cantidad) | vendedor (solo su tienda) |
| `GET /mi-tienda/perfil`, `PUT /mi-tienda/perfil` (logo —ruta, URL o `data:` URL ≤ 80 000 caracteres—, descripción, contacto, horario, métodos de pago, categorías, cobertura) | vendedor (solo su tienda) |
| `GET /admin/resumen`, `GET /admin/reportes/ventas?desde=&hasta=` y `GET /admin/reportes/comisiones?desde=&hasta=` (meses `YYYY-MM`) | admin |
| `GET /admin/usuarios` (`q`, `rol`, `activo`, `page`, `perPage` hasta **500**), `PATCH /admin/usuarios/:id` `{activo?, rol?}` (un admin no puede desactivarse ni cambiarse el rol: `NO_A_SI_MISMO`) | admin |
| `GET /admin/aliados` (`estado`, `q`), `PATCH /admin/aliados/:id/aprobar`, `/suspender` `{motivo}`, `/reactivar` | admin |
| `GET /admin/operaciones` (bitácora global de `pedido_eventos`: `estado`, `aliadoId`, `actorRol`, `desde`, `hasta` días `YYYY-MM-DD`, `q`, `page`, `perPage` hasta **10 000**, para exportar a CSV) | admin |
| `GET /admin/comisiones/config`, `PUT /admin/comisiones/config` (crea sin `id`, actualiza con `id`), `PATCH /admin/liquidaciones/:id/pagar` | admin |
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
  (obligatoria en el carrito); valora con precio por volumen + transporte de `aliado_cobertura`; congela la comisión (`pendiente`) con la regla
  más específica; deja el evento inicial `creado`; asigna el código `ZA-AAAA-NNNN`. **Todo en una transacción.** Los renglones repetidos de la
  misma unidad se suman. El stock solo se *valida* al crear (se descuenta al confirmar, como en el mock).
- **Códigos consecutivos sin carreras** (`modules/pedidos/codigos.repository.ts`): bloqueo consultivo de transacción (`pg_advisory_xact_lock`)
  + `max(consecutivo)+1` del año, sin tabla de secuencias ni migración; un pedido que falla no consume número. `UNIQUE (codigo)` queda como red.
- **Cotización**: `POST /cotizaciones` crea el pedido (`origen: cotizacion`, `metodoPago: acuerdo`, comisión de la operación «cotizacion») y la
  cotización en la misma transacción.
- **Resolución de comisión** (`modules/comisiones/domain/comisiones.ts`): aliado → categoría → tipo de operación → global; solo reglas activas.
- **Panel del vendedor** (`modules/mi-tienda`): todo sale del `aliadoId` del token (nunca de la URL). «Venta» = subtotal de productos
  (sin transporte) de los pedidos **entregados**, contado por día de entrega (último evento «entregado») en hora de Colombia; el resumen
  solo usa datos reales. Productos, unidades, tramos de precio (cantidad creciente, precio decreciente) e inventario inicial se guardan
  en una transacción con las mismas validaciones del formulario del front (`detalles` por campo: `unidades.0.tramos.1.precio`).
- **Administración** (`modules/admin`): «venta» = pedido confirmado, entregado o en reclamación, por subtotal sin transporte, en el mes
  (hora de Colombia) de creación; las ventas por categoría reparten la comisión del pedido en proporción a sus ítems. Aprobar/suspender/
  reactivar tiendas, cambiar usuarios y editar reglas de comisión son transacciones con la fila bloqueada. Pagar una liquidación
  (`ComisionesService.pagarLiquidacion`) pasa a «pagada» la liquidación y sus comisiones.
- **Precio por volumen** y **comparador por costo total** (precio con descuento + transporte hasta la finca): `modules/productos/domain`.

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
│   │   ├── migrations/         # 0001_inicial, 0002_aliados_auditoria (.up.sql / .down.sql)  ← SQL explícito y comentado
│   │   ├── seeds/              # seed-runner.ts + data/*.json (generados con `node tools/generar-mocks.mjs` en zuu-front; no se editan)
│   │   ├── cli/                # migrate.ts, seed.ts, reset.ts
│   │   ├── migrador.ts         # runner de migraciones
│   │   ├── pool.ts, consulta.ts, database.service.ts   # acceso a datos con `pg`
│   └── modules/
│       ├── auth/  usuarios/  catalogo/  aliados/  productos/  pedidos/  comisiones/
│       ├── cotizaciones/  favoritos/                        # pedidos de cotización, favoritos y listas recurrentes
│       ├── mi-tienda/  admin/                               # panel del vendedor y administración (comisiones/liquidaciones: comisiones/)
│       └── salud/
└── test/app.e2e-spec.ts, pedidos-escritura / mi-tienda / admin .e2e-spec.ts   # solo lectura / escritura (base desechable)
```

Cada módulo sigue `controller → service → repository (+ domain/ con lógica pura y dto/)`.

## Base de datos

`src/database/migrations/0001_inicial.up.sql` crea **todas** las tablas de la sección 8 del plan (más `comision_config`, `cotizaciones`,
`cotizacion_items`, `favoritos`, `listas_recurrentes`, `lista_recurrente_items`, `aliado_categorias` y `roles_permisos`) y deja los
5 roles y un catálogo de permisos. Puntos clave:

- UUID (`gen_random_uuid()`), `created_at`/`updated_at` con trigger `set_updated_at()` en toda tabla de negocio.
- Estados con `CHECK` (no ENUM nativo, más fácil de evolucionar); montos en `numeric(14,2)`; porcentajes en `numeric(5,2)`.
- Totales coherentes por restricción (`total = subtotal + costo_transporte`, `subtotal = cantidad × precio_unitario`).
- **`pedido_eventos` es solo-inserción**: triggers que rechazan `UPDATE`, `DELETE` y `TRUNCATE`; la FK al pedido es `RESTRICT`.
- Comisión configurable por aliado / categoría / tipo de operación / global (`comision_config`, con `CHECK` de coherencia e índices únicos
  parciales: una regla activa por objetivo).
- Una comisión por pedido; una liquidación **abierta** por aliado y periodo.
- Tablas de etapas posteriores (`transportadores`, `viajes`, `profesionales`, `servicios`, `lotes_avicolas`, `registros_diarios_postura`)
  solo como diseño.
- Función `distancia_km()` (haversine) y extensión `unaccent` (búsquedas sin tildes).
- `0002_aliados_auditoria` agrega a `aliados` `aprobado_en`, `suspendido_en` y `motivo_suspension` (columnas NULL): la administración deja
  constancia de cuándo aprobó una tienda y, si la suspende, desde cuándo y por qué. Aplícala con `npm run migration:run`.

### Datos de demostración (migración 0100)

`0100_datos_demo.up.sql` (unos 4,6 MB; se aplica en menos de un segundo) carga un juego de datos ficticio y grande para probar el front con
volumen real:

| Qué | Cantidad |
| --- | --- |
| Productos | 1.906 (1.848 activos), en las 7 categorías |
| Aliados (proveedores) | 40: 35 aprobados, 3 pendientes de aprobación y 2 suspendidos |
| Usuarios | 129 (compradores, vendedores, administrador, transportadores y profesionales) |
| Pedidos | 790, con 2.781 eventos, pagos, comisiones, liquidaciones y calificaciones |
| Cotizaciones | 99 |
| Municipios | 153 |

- **Determinístico:** `npm run db:sql-demo` lo regenera (carga el generador en una base temporal y lo vuelca con `pg_dump`); dos corridas dan el mismo archivo.
- **Convive con el seed pequeño:** `npm run seed` encima de la `0100` no cambia nada (el juego pequeño es un subconjunto del grande, con los mismos ids).
- **Interruptor:** `INCLUIR_DATOS_DEMO=false` hace que el migrador **omita** esta migración (por defecto se aplica). Debe estar así desde el primer
  `migrate`: si la `0100` ya quedó registrada en `schema_migrations`, quitar la variable no borra los datos.
- **Reversión (`migration:revert`):** su `.down.sql` hace `TRUNCATE` de **todas** las tablas de negocio, no solo de lo que cargó la migración. Es solo
  para desarrollo; nunca en una base con datos reales (y con `INCLUIR_DATOS_DEMO=false` el migrador ni siquiera la ve).
- No edites un `.up.sql` ya aplicado (el migrador solo avisa si la huella cambia): para cambiar datos, regenera con `db:sql-demo` en una base nueva.
- Las pruebas e2e **no** la usan: crean su base desechable sin la `0100` y siembran el juego pequeño.

### Seeds (juego pequeño)

`npm run seed` lee `src/database/seeds/data/*.json` y los aplana en sus tablas (unidades, precios por volumen, inventario, cobertura, ítems,
roles…), hasheando `password` con bcrypt (si el hash existente ya corresponde a la misma clave, lo conserva). Es **idempotente**
(`INSERT … ON CONFLICT DO UPDATE` solo de lo que cambió; `pedido_eventos` con `DO NOTHING`): correrlo dos veces deja el mismo estado y restaura
los datos de demostración. Tras probar cambios de estado, `npm run db:reset` deja todo como al principio.

Resultado esperado del juego pequeño (con `INCLUIR_DATOS_DEMO=false`): 3 departamentos, 8 municipios, 7 categorías, 13 usuarios, 7 aliados (6 aprobados + 1 pendiente), 30 productos
(31 unidades), 10 pedidos, 30 eventos, 6 pagos, 10 comisiones, 2 liquidaciones, 16 calificaciones, 1 cotización.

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
  (`@nestjs/throttler`: 120/min por IP; 10/min en login/registro/refresh), errores 500 sin filtrar detalles internos.
- **Respuestas de listado de tiendas:** `GET /aliados` devuelve el arreglo completo (como el contrato `AliadosService` del front), no `{ data, meta }`.

## Pruebas

- `npm test`: 260 pruebas unitarias sin base de datos (máquina de estados, resolución de comisión, precio por volumen, comparador, creación de
  pedido —stock, totales, códigos—, DTO de filtros, guardas JWT/roles, filtro de errores, validación en español, entorno, migraciones y
  coherencia de los datos semilla; panel del vendedor —periodos en hora de Colombia, ventas, tramos de precio, perfil—, agregaciones de
  administración y reglas de la configuración de comisiones).
- `npm run test:e2e`: **222 pruebas** en 4 archivos, con la app completa. Ninguna toca la base de desarrollo: cada archivo crea su **base
  desechable** (`<DB_NAME>_e2e_<etiqueta>`), la migra **sin** la `0100`, siembra el juego pequeño y la elimina al terminar, así que dan el mismo resultado
  aunque tu base local tenga los datos grandes. Solo hace falta un PostgreSQL con permiso `CREATEDB` (`docker compose up -d`).
- `test/app.e2e-spec.ts` (42 pruebas): catálogo, auth, alcance por rol, transiciones inválidas, Swagger, inmutabilidad de eventos. Solo lee o
  provoca rechazos antes de escribir.
- `test/pedidos-escritura.e2e-spec.ts` (34 pruebas, entra en `npm run test:e2e`): **escritura** (crear pedido → aceptar → confirmar → entregar,
  `SIN_STOCK`, `SIN_COBERTURA`, códigos consecutivos con pedidos simultáneos, cotizaciones, favoritos, listas, `PATCH /auth/me`, productos).
  Corre en una **base desechable** (`<DB_NAME>_e2e_escritura`): la crea en el mismo servidor, migra y siembra, y la borra al terminar; nunca
  toca la base de desarrollo (aborta si la app no quedó conectada a la desechable).
- `test/mi-tienda.e2e-spec.ts` (59 pruebas) y `test/admin.e2e-spec.ts` (87 pruebas): panel del vendedor y administración, con **escritura**
  (crear/editar/desactivar/eliminar productos, inventario, perfil, aprobar/suspender/reactivar tiendas, usuarios, reglas de comisión, pagar
  liquidaciones, reportes) y el aislamiento por tienda. Usan una base desechable por archivo (`test/helpers/base-desechable.ts`:
  `<DB_NAME>_e2e_<etiqueta>_<pid>`) y `levantarApp` **aborta si la app no quedó conectada a ella**: `AppModule` se importa de forma
  dinámica después de apuntar `DB_NAME`, porque `ConfigModule.forRoot` lee el entorno al importar el módulo.

## Despliegue (Docker / Easypanel)

El `Dockerfile` (multi-etapa, `node:22-alpine`, usuario `node`, puerto **3000**, `HEALTHCHECK` a `/api/v1/health`) compila y deja solo las dependencias de
producción. El arranque (`docker-entrypoint.sh`) **aplica las migraciones pendientes** y, si `SEED_ON_START=true`, siembra el juego pequeño **solo si la
base está vacía**; después inicia la API.

| Variable | Obligatoria | Para qué sirve |
| --- | --- | --- |
| `DATABASE_URL` | sí | `postgres://usuario:clave@host:5432/base` (alternativa: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | sí | Secretos distintos, de 32+ caracteres (`openssl rand -hex 32`). Si faltan, el contenedor se detiene con un mensaje claro |
| `CORS_ORIGINS` | sí | Origen(es) del front, separados por coma, sin barra final (`https://app.midominio.com`) |
| `INCLUIR_DATOS_DEMO` | no (`true`) | `false` omite la migración `0100` (entorno sin datos ficticios) |
| `SEED_ON_START` | no (`false`) | Siembra el juego pequeño si la base está vacía |
| `TRUST_PROXY` | no (`1` en producción) | Saltos de proxy confiables; con Traefik/Easypanel es `1` (si no, el límite de intentos ve la IP del proxy) |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `BCRYPT_ROUNDS`, `THROTTLE_LOGIN_LIMIT`, `THROTTLE_GENERAL_LIMIT` | no | Ver `.env.example` |

```bash
docker build -t zuu-back .
docker run -p 3000:3000 -e DATABASE_URL=postgres://… -e JWT_ACCESS_SECRET=… -e JWT_REFRESH_SECRET=… -e CORS_ORIGINS=http://localhost:4200 zuu-back
```

Verificado con la imagen y un PostgreSQL limpio: aplica `0001`, `0002` y `0100`; con `INCLUIR_DATOS_DEMO=false` solo `0001` y `0002` (y con
`SEED_ON_START=true` carga el juego pequeño); al reiniciar responde «No hay migraciones pendientes» y no vuelve a sembrar; sin secretos termina con código 1.

Guía paso a paso para Easypanel (base de datos, API, front, dominios, problemas frecuentes): `docs/despliegue-easypanel.md` en el repo **zuu-front**.
`.github/workflows/ci.yml` corre lint, pruebas y build (y las e2e con PostgreSQL); `deploy.yml` (manual, opcional) publica la imagen en GHCR y avisa a Easypanel.

## Pendientes y deuda técnica

- **Primer administrador sin datos de demostración:** con `INCLUIR_DATOS_DEMO=false` la base queda sin usuarios y el registro público solo crea
  compradores y vendedores; falta una herramienta (CLI o seed) para crear el primer admin.
- **Paginación de listados «completos»:** `GET /pedidos`, `/comisiones` y `/admin/usuarios` aceptan hasta 500 por página y `/admin/operaciones` hasta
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
  que venza (las guardas confían en el JWT, sin consultar la base por petición). Siguiente paso: tabla `refresh_tokens` con rotación.
- `POST /auth/recuperar` no envía correo (no hay servicio de correo); no hay verificación de correo ni cambio de contraseña.
- Una comisión ya pagada (o dentro de una liquidación cerrada/pagada) **no se modifica** si el pedido cambia de estado; los ajustes
  posteriores al pago necesitan su propio flujo (estado `ajustada`). Pagar una liquidación ya existe (`PATCH /admin/liquidaciones/:id/pagar`); falta cerrarlas.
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
