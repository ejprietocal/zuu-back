# zuu-back · Zu-Agroo (backend)

API REST del marketplace agropecuario **Zu-Agroo** (Etapa 1 · MVP). NestJS 12 + PostgreSQL 16, autenticación JWT por roles,
Swagger en `/api/docs` y datos de demostración idénticos a los del mockup de Angular (repo hermano **zuu-front**).

> Todo es ficticio: usuarios, contraseñas, datos y secretos son solo para desarrollo local.

## Levantarlo (5 comandos)

Requisitos: **Node.js ≥ 22.12** y **Docker**.

```bash
docker compose up -d          # PostgreSQL 16 en el contenedor «zuagroo-postgres» (puerto 5433 del host)
npm install
npm run migration:run         # crea las tablas (SQL explícito en src/database/migrations)
npm run seed                  # carga los datos de demostración
npm run start:dev             # API en http://localhost:3000/api/v1
```

- **Swagger:** <http://localhost:3000/api/docs> (JSON en `/api/docs-json`). Inicia sesión con `POST /auth/login`, copia el
  `accessToken` y pégalo en **Authorize**.
- **Salud:** `GET http://localhost:3000/api/v1/health` (comprueba también la conexión a PostgreSQL).
- La configuración sale de `.env` (hay un `.env` local de desarrollo y un `.env.example` documentado; `.env` está en `.gitignore`).

### Usuarios de prueba (contraseña `demo1234`)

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
| `npm run seed` | Siembra los datos de demostración (idempotente) |
| `npm run db:reset` | Borra el esquema, migra y siembra de nuevo (**solo desarrollo**; rechaza `NODE_ENV=production`) |
| `npm run lint` | oxlint con reglas que usan tipos |
| `npm test` | Pruebas unitarias (Vitest): lógica pura, guardas, filtro de errores, configuración, migraciones, datos semilla |
| `npm run test:e2e` | Pruebas e2e contra el PostgreSQL local ya sembrado (se omiten con aviso si la base no responde) |
| `npm run format` | Prettier |

## API `/api/v1`

Respuestas paginadas `{ data, meta: { page, perPage, total, totalPages } }`. Errores `{ codigo, mensaje, detalles? }` con mensaje en
español y código estable (los mismos que usa el mock del front): `CREDENCIALES_INVALIDAS`, `NO_AUTENTICADO`, `SESION_EXPIRADA`,
`SIN_PERMISO`, `PEDIDO_NO_ENCONTRADO`, `TRANSICION_INVALIDA`, `NOTA_REQUERIDA`, `PRODUCTO_NO_ENCONTRADO`, `ALIADO_NO_ENCONTRADO`,
`EMAIL_EN_USO`, `CLAVE_DEBIL`, `VALIDACION_FALLIDA`, `NO_IMPLEMENTADO`… (`SIN_STOCK` y `SIN_COBERTURA` ya están definidos para `POST /pedidos`).
Las respuestas tienen exactamente la forma de los modelos de `src/app/core/models` de **zuu-front** (camelCase).

### Implementado (conectado a PostgreSQL)

| Endpoint | Acceso |
| --- | --- |
| `POST /auth/login`, `POST /auth/register`, `POST /auth/refresh`, `POST /auth/recuperar` (respuesta fija, sin correo) | público (con límite de intentos) |
| `GET /auth/me` | autenticado |
| `GET /categorias`, `/departamentos`, `/municipios?departamento=` | público |
| `GET /productos` (`q`, `categoria`, `municipio`, `departamento`, `aliado`, `destacados`, `soloDisponibles`, `soloCobertura`, `distanciaMaxKm`, `orden`, `page`, `perPage`) | público |
| `GET /productos/:idOSlug`, `GET /productos/:idOSlug/comparar?municipio=&cantidad=&unidad=` | público |
| `GET /aliados`, `GET /aliados/:idOSlug`, `/aliados/:idOSlug/productos`, `/aliados/:idOSlug/calificaciones` | público (una tienda pendiente solo la ve su dueño o el admin) |
| `GET /pedidos`, `GET /pedidos/:id`, `/pedidos/:id/eventos`, `/pedidos/:id/pagos` | comprador (los suyos), vendedor (los de su tienda), admin (todos) |
| `PATCH /pedidos/:id/estado` | comprador, vendedor, admin según la máquina de estados |
| `GET /comisiones`, `GET /liquidaciones` | vendedor (su tienda), admin (todas) |
| `GET /health` | público |

`:id` de pedidos acepta UUID o código (`ZA-2026-0002`); `:idOSlug` de productos y tiendas acepta UUID o slug.

### Esqueleto (controlador + DTO + Swagger + permisos; responde **501** «Pendiente de implementar en la Etapa 1»)

`POST /pedidos` · `POST/GET /cotizaciones`, `GET /cotizaciones/:id` · `GET /favoritos`, `PUT /favoritos/:productoId`,
`GET/POST /listas-recurrentes`, `DELETE /listas-recurrentes/:id` · `GET /mi-tienda/resumen`, `GET/PUT /mi-tienda`,
`GET/POST /mi-tienda/productos`, `PUT/DELETE /mi-tienda/productos/:id`, `PATCH /mi-tienda/inventario/:id` ·
`GET /admin/usuarios`, `PATCH /admin/aliados/:id/aprobar`, `PUT /admin/comisiones/config`, `GET /admin/reportes/:tipo`.

Aunque no tengan lógica, ya validan el cuerpo (400) y aplican los roles (401/403) antes de responder 501.

### Reglas de negocio ya implementadas

- **Máquina de estados del pedido** (`modules/pedidos/domain/pedido-estados.ts`): `creado → aceptado | rechazado | cancelado`,
  `aceptado → confirmado | cancelado`, `confirmado → entregado | cancelado`, `entregado → en_reclamacion | devuelto`,
  `en_reclamacion → entregado | devuelto`. Cada transición dice qué roles la pueden ejecutar y si exige nota.
- **Cada cambio de estado es una transacción** (con la fila del pedido bloqueada): actualiza el pedido, **agrega** un evento a
  `pedido_eventos` (solo-inserción), mueve el inventario (se descuenta al confirmar, se repone al cancelar/devolver), el pago y la
  comisión/liquidación del mes.
- **Resolución de comisión** (`modules/comisiones/domain/comisiones.ts`): aliado → categoría → tipo de operación → global; solo reglas activas.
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
│   │   ├── migrations/         # 0001_inicial.up.sql / .down.sql  ← SQL explícito y comentado
│   │   ├── seeds/              # seed-runner.ts + data/*.json (generados con `node tools/generar-mocks.mjs` en zuu-front; no se editan)
│   │   ├── cli/                # migrate.ts, seed.ts, reset.ts
│   │   ├── migrador.ts         # runner de migraciones
│   │   ├── pool.ts, consulta.ts, database.service.ts   # acceso a datos con `pg`
│   └── modules/
│       ├── auth/  usuarios/  catalogo/  aliados/  productos/  pedidos/  comisiones/
│       ├── cotizaciones/  favoritos/  mi-tienda/  admin/     # esqueletos (501)
│       └── salud/
└── test/app.e2e-spec.ts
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

### Seeds

`npm run seed` lee `src/database/seeds/data/*.json` y los aplana en sus tablas (unidades, precios por volumen, inventario, cobertura, ítems,
roles…), hasheando `password` con bcrypt (si el hash existente ya corresponde a la misma clave, lo conserva). Es **idempotente**
(`INSERT … ON CONFLICT DO UPDATE` solo de lo que cambió; `pedido_eventos` con `DO NOTHING`): correrlo dos veces deja el mismo estado y restaura
los datos de demostración. Tras probar cambios de estado, `npm run db:reset` deja todo como al principio.

Resultado esperado: 3 departamentos, 8 municipios, 7 categorías, 13 usuarios, 7 aliados (6 aprobados + 1 pendiente), 30 productos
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

- `npm test`: 84 pruebas unitarias sin base de datos (máquina de estados, resolución de comisión, precio por volumen, comparador, guardas
  JWT/roles, filtro de errores, validación en español, entorno, migraciones y coherencia de los datos semilla).
- `npm run test:e2e`: 43 pruebas con la app completa contra el PostgreSQL local (catálogo, auth, alcance por rol, transiciones inválidas,
  501, Swagger, inmutabilidad de eventos). Solo leen o provocan rechazos antes de escribir: se pueden repetir sin ensuciar los datos.

## Pendientes y deuda técnica

- Endpoints en 501 (ver arriba): `POST /pedidos` (precio por volumen, stock, cobertura y comisión ya tienen su lógica pura/servicio:
  `ComisionesService.calcularParaVenta`), cotizaciones, favoritos y listas, `mi-tienda/*`, `admin/*`.
- **Refresh tokens sin revocación ni rotación**: no hay lista en base de datos; un usuario desactivado conserva su token de acceso hasta
  que venza (las guardas confían en el JWT, sin consultar la base por petición). Siguiente paso: tabla `refresh_tokens` con rotación.
- `POST /auth/recuperar` no envía correo (no hay servicio de correo); no hay verificación de correo ni cambio de contraseña.
- Una comisión ya pagada (o dentro de una liquidación cerrada/pagada) **no se modifica** si el pedido cambia de estado; los ajustes
  posteriores al pago necesitan su propio flujo (estado `ajustada`). Tampoco hay aún endpoints para cerrar o pagar liquidaciones.
- `calificacion`/`num_calificaciones` de tiendas y productos están denormalizadas: falta recalcularlas al crear una calificación.
- La búsqueda de texto usa `unaccent(...) LIKE`; con catálogos grandes conviene un índice trigram o `tsvector`.
- Swagger queda habilitado también en producción; decidir si se restringe.
- `npm audit` reporta 2 avisos moderados en `minimatch`, dependencia de desarrollo de `@nestjs/cli` (no se incluye en producción).
- Sin pruebas e2e que muten datos (transiciones válidas): se verificaron manualmente y falta automatizarlas con una base desechable.

## Solución de problemas

- **`ECONNREFUSED` en 5433:** `docker compose up -d` y espera a que `docker ps` muestre el contenedor `healthy`.
- **El puerto 5433 está ocupado:** cambia `DB_PORT` en `.env` y vuelve a levantar el contenedor (`docker compose up -d`).
- **Empezar de cero:** `npm run db:reset`. Para borrar también el volumen de Docker: `docker compose down -v`.
