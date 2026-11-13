# CONTRATO REST · Zu-Agroo Experiencias (agroturismo y turismo rural) · v1.0

> **Nota (membresías):** este contrato se escribió antes de la reestructuración del cobro. Con el contrato de membresías ([`contrato-membresias.md`](contrato-membresias.md), §4)
> cambia lo siguiente y **manda ese documento**: `plan`, `destacado` y `destacada` ya no existen como campos editables (la migración `0105_experiencias_sin_plan` los quita);
> `destacado` sigue en `EstablecimientoResumen` pero se **deriva de la membresía** del dueño, el orden por `relevancia` usa la **prioridad** del plan, la lista del admin trae
> `planVigente`, `ControlEstablecimiento` y `CambiosExperienciaAdmin` pierden `plan`/`destacado`/`destacada`, y el catálogo solo muestra establecimientos con membresía
> vigente (los sin dueño quedan exentos). Los límites de publicaciones, fotos y video del plan responden `409 LIMITE_MEMBRESIA`.

Rama `experiencias` en `zuu-back` y `zuu-front` · Base: `/api/v1` (el front antepone `apiUrl`, que ya incluye `/api/v1`).

Origen: *Propuesta ZU-AGROO Experiencias* (Word). Esta es la **única fuente de verdad** para que el back (NestJS 12 + `pg`) y el front (Angular 21) se construyan en paralelo. Las **formas exactas** de cada objeto (campos, nulos, vocabularios) están en TypeScript en
`zuu-front/src/app/core/models/experiencias.ts` y los contratos de servicio en `zuu-front/src/app/core/api/experiencias.service.ts`: el back las replica campo por campo. Este documento fija reglas, permisos, errores y rutas. Si choca con ellos, avisa y se corrige aquí; no se improvisa.

Convenciones de Profesionales (ver `contrato-profesionales.md` §3): camelCase, arreglos siempre `[]` (nunca `null`), la clave nula **siempre viaja**, dinero COP entero, horas `HH:MM` (`to_char(col,'HH24:MI')`), fechas de día `AAAA-MM-DD` (`to_char(col,'YYYY-MM-DD')`), instantes con `-05:00`, errores `{ codigo, mensaje, detalles? }`, textos de usuario en español de Colombia. No usar `sinNulos()` en estos DTO.

## 0. Decisiones ya tomadas (no se reabren)

1. **Quién administra:** el administrador de Zu-Agroo **y** el propietario. Hay un rol nuevo, `anfitrion` (un usuario = un rol, como en el resto de la plataforma), con su propio panel `/anfitrion/*`.
2. **Solicitudes de visitantes:** se aceptan **sin cuenta** (nombre, teléfono, correo opcional, fecha tentativa, personas, mensaje y consentimiento de datos), con límite de envíos por IP.
3. **Fotos:** por **enlace (URL)**, como los productos. Sin foto, el front dibuja una ilustración por tipo. No hay subida de archivos ni almacenamiento en esta entrega.
4. **Primera versión = promoción y generación de contactos** (la propuesta §8). **No hay reservas, calendario ni pagos.** No se cobra la membresía: `plan` y `destacado` son etiquetas que gestiona el admin y pesan en el orden del catálogo. No se publican precios de membresía en la interfaz (la propuesta dice que son preliminares).
5. **No hay envío de correos** en la plataforma (la recuperación de contraseña tampoco lo hace). Los avisos de solicitudes se ven en el panel del anfitrión (contador de «nuevas»).
6. **Validación ≠ certificación:** `verificado` significa «información validada por Zu-Agroo» y se aclara en la interfaz (tooltip o nota) que no equivale a una certificación oficial.

## 1. Roles y acceso

| Quién | Qué puede |
|---|---|
| Visitante (sin sesión) | Catálogo, perfil, enviar solicitud, medir eventos |
| `anfitrion` | Solo SU establecimiento: perfil, experiencias, solicitudes, resumen |
| `admin` | Todo `/admin/experiencias/*`: crear/editar cualquier establecimiento y experiencia, publicar, suspender, verificar, destacar, plan, tienda, dueño, solicitudes |

- El rol se evalúa **en base de datos** además del JWT (como en profesionales, D8): un usuario al que le quitan el rol pierde acceso de inmediato.
- Un controlador por tipo de acceso (el repo solo tiene `@Publica()`; ver profesionales §3.1). Rutas privadas con `@Roles('anfitrion')` o `@Roles('admin')`.
- `ROLES` en `src/common/types/rol.ts` y el `CHECK` de `roles.codigo` suman `anfitrion`. Etiqueta: «Anfitrión de experiencias».
- **Alta de un anfitrión:** (a) `POST /auth/register` acepta `rol: 'anfitrion'` (ver §6); (b) el admin le cambia el rol a un usuario con `PATCH /admin/usuarios/:id` y el servidor le crea un establecimiento vacío en `pendiente` (nombre «Establecimiento de {nombre del usuario}», tipo `finca_productiva`, municipio del usuario). Como red de seguridad, `GET /anfitrion/establecimiento` crea el vacío si falta (nunca responde «sin establecimiento»).
- Un anfitrión tiene **un** establecimiento (`usuario_id` único en la tabla).

## 2. Modelo de datos (resumen; el back define el DDL en la migración `0004_experiencias`)

Migración **aditiva** (como la 0003). Estados y vocabularios con `CHECK` sobre `text`. Triggers `set_updated_at()` en las tablas con `updated_at`.

- **`establecimientos`**: `id`, `usuario_id` (FK `usuarios`, NULL si lo creó el admin y no tiene dueño; único cuando no es NULL), `slug` (único, estable), `nombre`, `tipo`, `resumen`, `descripcion`, `municipio_id` (FK `municipios`), `direccion`, `lat`/`lng` (`numeric`, ambos o ninguno), `telefono`, `whatsapp`, `email_contacto`, `sitio_web`, `instagram`, `horario_atencion`, `servicios text[]`, `imagen`, `galeria text[]`, `condiciones`, `bioseguridad`, `aliado_id` (FK `aliados`, NULL; la tienda del marketplace vinculada), `plan` (`gratis|basico|premium`), `destacado`, `verificado`, `verificado_en`, `estado` (`pendiente|publicado|suspendido`), `motivo_suspension`, `created_at`, `updated_at`.
- **`experiencias`**: `id`, `establecimiento_id` (FK, `ON DELETE CASCADE`), `titulo`, `categoria`, `resumen`, `descripcion`, `precio` (`numeric(14,2)`, NULL = consultar), `unidad_precio`, `duracion_minutos`, `capacidad_maxima`, `edad_minima`, `dias text[]` (`lun…dom`), `hora_inicio`/`hora_fin` (`time`, ambas o ninguna), `incluye text[]`, `no_incluye text[]`, `recomendaciones`, `imagen`, `galeria text[]`, `video_url`, `promocion`, `promocion_hasta` (`date`), `activa`, `destacada`, `orden`, `created_at`, `updated_at`.
- **`experiencia_solicitudes`**: `id`, `establecimiento_id` (FK `CASCADE`), `experiencia_id` (FK `ON DELETE SET NULL`), `nombre`, `telefono`, `email`, `fecha_tentativa` (`date`), `num_personas`, `mensaje`, `acepta_datos` (siempre `true`), `estado` (`nueva|atendida|descartada`), `nota_interna`, `atendida_en`, `created_at`, `updated_at`.
- **`establecimiento_eventos`**: `id`, `establecimiento_id` (FK `CASCADE`), `tipo` (`vista|whatsapp|telefono`), `created_at` (inmutable, sin `updated_at`). Índice `(establecimiento_id, created_at)`.
- Índices para el catálogo: `(estado)`, `(municipio_id)`, `(tipo)`, `experiencias (establecimiento_id, activa)`, `experiencias (categoria)`.
- **Invariante I1:** un establecimiento `publicado` siempre está completo (§3.2). Lo impone el servicio (no un trigger).

## 3. Reglas de negocio

### 3.1 Estados
`pendiente` (recién creado o registrado; solo lo ven su dueño y el admin) → `publicado` (visible en el catálogo) ⇄ `suspendido` (con `motivoSuspension`, sale del catálogo). Solo el admin cambia el estado, con `PATCH /admin/experiencias/establecimientos/:id` (`estado`). `suspendido` exige `motivo` (5 a 300 caracteres). Para volver a `pendiente` no hay transición: se suspende.

### 3.2 Completitud (para publicar)
`completitud.faltantes` usa estas claves, en este orden:

| Clave | Falta cuando |
|---|---|
| `resumen` | vacío |
| `descripcion` | menos de 40 caracteres |
| `telefono_o_whatsapp` | no hay ninguno de los dos |
| `condiciones` | menos de 20 caracteres (precios, condiciones, restricciones y responsabilidades) |
| `bioseguridad` | tipo `finca_productiva` y vacío (zonas autorizadas y protocolos) |
| `experiencias` | no hay ninguna experiencia `activa` |

`completo = faltantes.length === 0`. **Publicar** (y reactivar) exige completo: si no, `409 PERFIL_INCOMPLETO` con `detalles` (clave → mensaje). **I1:** cuando el establecimiento está `publicado`, cualquier operación que lo dejaría incompleto (guardar el perfil con `condiciones` vacío, ocultar o eliminar su última experiencia activa) se rechaza con el mismo `409 PERFIL_INCOMPLETO`; para hacerlo hay que suspender antes (solo el admin).

### 3.3 Visibilidad pública
Solo `estado = 'publicado'` aparece en `GET /experiencias/establecimientos` y en el detalle; los demás dan `404 ESTABLECIMIENTO_NO_ENCONTRADO` (no se revela que existen). Del detalle público solo salen experiencias `activa`. `promocion` se devuelve `null` si `promocionHasta` es anterior a hoy (día calendario de `America/Bogota`); en las respuestas de gestión (dueño/admin) llega tal cual.

### 3.4 Catálogo
`GET /experiencias/establecimientos` pagina `{ data, meta }` (defecto `perPage` 12, máx. 50). Filtros combinables: `q` (sin distinguir mayúsculas ni tildes; busca en nombre, resumen, municipio, departamento y títulos de experiencias activas), `departamentoId`, `municipioId`, `tipo`, `categoria` (al menos una experiencia activa de esa categoría), `destacado`. Parámetros vacíos se ignoran; un valor fuera del vocabulario o un UUID inválido es `400 VALIDACION_FALLIDA`. Orden: `relevancia` (defecto) = `destacado` DESC, peso del plan (premium 3 > básico 2 > gratis 1) DESC, `verificado` DESC, `created_at` DESC; `precio_asc` = `precioDesde` ASC con los nulos al final; `recientes` = `created_at` DESC. `precioDesde` = el menor `precio` de sus experiencias activas con precio informado (con su `unidadPrecio`).

### 3.5 Solicitudes (sin cuenta)
`POST /experiencias/establecimientos/:slug/solicitudes` → `201` sin cuerpo. Exige `aceptaDatos: true`. Validaciones: `nombre` 2–80, `telefono` `^[0-9+()\-\s]{7,20}$`, `email` opcional y válido (≤120), `fechaTentativa` opcional, `AAAA-MM-DD` y no anterior a hoy, `numPersonas` entero 1–500, `mensaje` ≤1000 (puede ir vacío), `experienciaId` opcional: debe ser una experiencia **activa de ese establecimiento** (si no, `400` con detalle `experienciaId`). Límite propio por IP: `THROTTLE_SOLICITUDES_LIMIT` (defecto 5 por minuto; variable de entorno nueva, documentada en `.env.example` y en el esquema de `entorno.ts`) → `429 DEMASIADAS_SOLICITUDES`. Se guardan en estado `nueva`. Nunca se devuelve la solicitud al visitante.

### 3.6 Eventos y estadísticas
`POST /experiencias/establecimientos/:slug/eventos` `{ tipo }` → `204`. Límite propio de 60 por minuto por IP (`THROTTLE_EVENTOS_LIMIT`). `vista` = se abrió el perfil; `whatsapp` y `telefono` = se pulsó el canal. El resumen del anfitrión cuenta los últimos 30 días corridos.

### 3.7 Slug
Minúsculas, sin tildes, guiones (`finca-cafetera-la-aurora`). Si choca se agrega `-2`, `-3`… Es estable: no cambia al renombrar.

### 3.8 Edición por el dueño
`PUT /anfitrion/establecimiento` y `PUT /anfitrion/experiencias/:id` reemplazan **todos los campos editables** (los de `CambiosEstablecimiento` / `CambiosExperiencia`); nunca tocan `estado`, `plan`, `destacado`, `verificado`, `aliadoId`, `usuarioId` ni `destacada`. Las ediciones de un establecimiento publicado se ven al instante (la supervisión es posterior: el admin puede suspender).

## 4. Endpoints

| # | Método y ruta | Quién | Éxito |
|---|---|---|---|
| X1 | `GET /experiencias/establecimientos` | público | 200 `Paginado<EstablecimientoResumen>` |
| X2 | `GET /experiencias/establecimientos/:slug` | público | 200 `Establecimiento` |
| X3 | `POST /experiencias/establecimientos/:slug/solicitudes` | público | 201 sin cuerpo |
| X4 | `POST /experiencias/establecimientos/:slug/eventos` | público | 204 |
| A1 | `GET /anfitrion/establecimiento` | `anfitrion` | 200 `EstablecimientoGestion` |
| A2 | `PUT /anfitrion/establecimiento` | `anfitrion` | 200 `EstablecimientoGestion` (re-leído) |
| A3 | `GET /anfitrion/resumen` | `anfitrion` | 200 `ResumenAnfitrion` |
| A4 | `GET /anfitrion/experiencias` | `anfitrion` | 200 `Experiencia[]` (todas; orden `orden`, `titulo`) |
| A5 | `POST /anfitrion/experiencias` | `anfitrion` | 201 `Experiencia` |
| A6 | `PUT /anfitrion/experiencias/:id` | `anfitrion` | 200 `Experiencia` |
| A7 | `PATCH /anfitrion/experiencias/:id` `{ activa }` | `anfitrion` | 200 `Experiencia` |
| A8 | `DELETE /anfitrion/experiencias/:id` | `anfitrion` | 204 |
| A9 | `GET /anfitrion/solicitudes?estado=&experienciaId=&page=&perPage=` | `anfitrion` | 200 `Paginado<Solicitud>` (más nuevas primero; `perPage` defecto 20, máx. 100) |
| A10 | `PATCH /anfitrion/solicitudes/:id` `{ estado?, notaInterna? }` | `anfitrion` | 200 `Solicitud` |
| M1 | `GET /admin/experiencias/establecimientos?…` (ver `FiltroEstablecimientosAdmin`) | `admin` | 200 `Paginado<EstablecimientoAdmin>` (defecto `perPage` 20, máx. 100) |
| M2 | `GET /admin/experiencias/establecimientos/:id` | `admin` | 200 `EstablecimientoGestion` |
| M3 | `POST /admin/experiencias/establecimientos` | `admin` | 201 `EstablecimientoGestion` (en `pendiente`, sin dueño) |
| M4 | `PUT /admin/experiencias/establecimientos/:id` | `admin` | 200 `EstablecimientoGestion` |
| M5 | `PATCH /admin/experiencias/establecimientos/:id` (`ControlEstablecimiento`) | `admin` | 200 `EstablecimientoGestion` |
| M6 | `POST /admin/experiencias/establecimientos/:id/experiencias` | `admin` | 201 `Experiencia` |
| M7 | `PUT /admin/experiencias/experiencias/:id` (`CambiosExperienciaAdmin`) | `admin` | 200 `Experiencia` |
| M8 | `DELETE /admin/experiencias/experiencias/:id` | `admin` | 204 |
| M9 | `GET /admin/experiencias/solicitudes?…` | `admin` | 200 `Paginado<Solicitud>` |
| M10 | `PATCH /admin/experiencias/solicitudes/:id` | `admin` | 200 `Solicitud` |
| E1 | `POST /auth/register` con `rol: 'anfitrion'` | público | igual que hoy (sesión) |
| E2 | `PATCH /admin/usuarios/:id` con `rol: 'anfitrion'` | `admin` | crea el establecimiento vacío si no existe |
| E3 | `GET /admin/resumen` | `admin` | suma `atencion.establecimientosPorAprobar` |

Reglas por endpoint:
- **M5** (un solo PATCH, al menos un campo, si no `400 SIN_CAMBIOS`): `estado: 'publicado'` valida completitud; `estado: 'suspendido'` exige `motivo`; `verificado` fija/limpia `verificado_en`; `plan`, `destacado`; `aliadoId` debe existir y estar aprobado (si no `404 ALIADO_NO_ENCONTRADO`; el aliado puede estar vinculado a varios establecimientos); `usuarioId` debe ser un usuario **activo con rol `anfitrion`** sin otro establecimiento (`409 PROPIETARIO_NO_VALIDO` con `detalles`) o `null` para soltarlo.
- **M3/M4** aceptan los mismos campos que A2. M3 queda en `pendiente`, sin dueño, con slug nuevo.
- **A8/M8** respetan I1 (§3.2) si el establecimiento está publicado. Las solicitudes que referenciaban la experiencia conservan su texto (`experienciaId` pasa a `null`).
- **A1** agrega `propietario` (el propio usuario) y `completitud`. **A3** `ResumenAnfitrion` (§3.6; `experienciasActivas`, `solicitudesNuevas` sin límite de fecha).
- Cada solicitud de **A9/M9** trae `establecimiento` (nombre) y `experiencia` (título) ya resueltos. `atendidaEn` se fija al pasar a `atendida` o `descartada` por primera vez.
- El dueño solo ve/toca lo suyo: un `:id` ajeno es `404` (`EXPERIENCIA_NO_ENCONTRADA` / `SOLICITUD_NO_ENCONTRADA`), nunca 403.

## 5. Errores

| Código | HTTP | Cuándo |
|---|---|---|
| `NO_AUTENTICADO` / `SESION_EXPIRADA` / `USUARIO_INACTIVO` | 401 / 401 / 403 | existentes |
| `SIN_PERMISO` | 403 | rol ajeno. Mensaje en `/anfitrion/*`: «Esta sección es solo para anfitriones de experiencias.» |
| `VALIDACION_FALLIDA` | 400 | cuerpo o parámetros inválidos; `detalles` por campo (`servicios.2`, `galeria.0`, `horaFin`) |
| `SIN_CAMBIOS` | 400 | `PATCH` sin campos |
| `ESTABLECIMIENTO_NO_ENCONTRADO` | 404 | id/slug inexistente, o no publicado en las rutas públicas. «No encontramos ese establecimiento.» |
| `EXPERIENCIA_NO_ENCONTRADA` | 404 | «No encontramos esa experiencia.» |
| `SOLICITUD_NO_ENCONTRADA` | 404 | «No encontramos esa solicitud.» |
| `ALIADO_NO_ENCONTRADO` | 404 | ya existente en aliados; reutilizarlo |
| `PERFIL_INCOMPLETO` | 409 | publicar/reactivar o violar I1; `detalles` con las claves de §3.2. «Al perfil todavía le falta información para publicarse.» |
| `PROPIETARIO_NO_VALIDO` | 409 | `usuarioId` inválido en M5 |
| `DEMASIADAS_SOLICITUDES` | 429 | límites de X3 (5/min) y X4 (60/min), además del global |

## 6. Registro y administración de usuarios

- **E1:** `RegistroDto.rol` pasa a `'comprador' | 'vendedor' | 'anfitrion'`. Con `anfitrion`, `finca` es el nombre del establecimiento (si falta: «Establecimiento de {nombre}») y se crea el establecimiento `pendiente` (tipo `finca_productiva`, `municipioId` del registro, teléfono del registro en `telefono`) en la **misma transacción** que el usuario, igual que el vendedor con su tienda.
- **E2:** `problemaDelCambio` no exige tienda para `anfitrion`; al asignar el rol se crea el establecimiento vacío si el usuario no tiene. Quitar el rol no borra el establecimiento (queda con su `usuario_id` pero el usuario ya no entra al panel).
- **E3:** el bloque `atencion` de `ResumenAdmin` suma `establecimientosPorAprobar` (establecimientos `pendiente`; si tienen dueño, debe estar activo). `usuarios.porRol` incluye `anfitrion` sin más cambios.

## 7. Datos de demostración (migración `0102_experiencias_datos_demo`)

Nombre con el sufijo `_datos_demo` para que `INCLUIR_DATOS_DEMO=false` la omita. Corre después de la `0100` y la `0101`. **Fuente única de los datos:** `zuu-back/src/database/seeds/data/experiencias.json` (copia idéntica en `zuu-front/src/app/mocks/data/experiencias.json`); el SQL de la migración se genera a partir de él con un script determinístico. Contenido (todo ficticio, igual que el resto de la demo):

- **14 establecimientos** repartidos en Norte de Santander (mayoría: Cúcuta rural, Pamplona, Chinácota, Ocaña, Villa del Rosario, Toledo…) y otros departamentos con municipios **que existan en el catálogo de la 0100** (Santander, Boyacá, Antioquia, Quindío, Caldas, Cundinamarca…). Cubren los 5 tipos. 10 `publicado`, 3 `pendiente`, 1 `suspendido` (con motivo). Planes: 7 gratis, 5 básico, 2 premium. 2 destacados y 9 verificados. Teléfonos 555/ficticios y WhatsApp `573…` ficticios; correos `@demo.zuagroo.test`. Fotos: URLs de imágenes libres o `null` (el front dibuja la ilustración); **no** inventar URLs rotas: mejor `null`.
- **~40 experiencias** que cubran las 10 categorías, con precios reales de mercado colombiano, duraciones, capacidades, qué incluye, recomendaciones y 5 promociones (2 vencidas, 3 vigentes). Los establecimientos `publicado` cumplen la completitud.
- **5 usuarios anfitrión** (clave `demo1234`) dueños de 5 de los establecimientos publicados/pendientes (`carolina@…`, `jose.luis@…`…): el resto quedan sin dueño (creados por el admin). Un anfitrión demo es dueño de un establecimiento publicado con 4 experiencias y solicitudes.
- **~28 solicitudes** (nuevas, atendidas y descartadas) y **eventos** de los últimos 30 días repartidos (decenas por establecimiento publicado) para que el panel muestre cifras.
- Vinculación `aliado_id` en 2 establecimientos con tiendas aprobadas existentes de la demo (para mostrar «Compra sus productos»).
- Ids y slugs determinísticos (UUID v5 con un espacio de nombres propio, como la 0100).

## 8. Front: rutas y pantallas

| Ruta | Quién | Pantalla |
|---|---|---|
| `/experiencias` | público | Catálogo: buscador, filtros (departamento → municipio, tipo de establecimiento, tipo de experiencia, destacados), orden, grilla de tarjetas, paginación |
| `/experiencias/:slug` | público | Perfil: galería, datos, contacto, experiencias, condiciones, bioseguridad, tienda vinculada, formulario de solicitud |
| `/anfitrion/panel` | anfitrion | Resumen: estado, cifras 30 días, completitud, solicitudes nuevas |
| `/anfitrion/establecimiento` | anfitrion | Formulario del perfil |
| `/anfitrion/experiencias` (+ nueva/editar) | anfitrion | Lista y formulario de experiencias |
| `/anfitrion/solicitudes` | anfitrion | Bandeja de solicitudes |
| `/admin/experiencias` | admin | Lista de establecimientos con filtros y acciones (publicar, suspender, verificar, destacar, plan) |
| `/admin/experiencias/nuevo`, `/admin/experiencias/:id` | admin | Crear y editar (perfil + experiencias + controles de admin) |
| `/admin/experiencias/solicitudes` | admin | Bandeja global de solicitudes |

- **Botón de navegación:** «Experiencias» (ícono `TentTree`) **a la derecha de «Profesionales»** en la barra de categorías del marketplace; también en el menú del celular (sección «Más») y en el pie.
- **Aviso de responsabilidad** visible en el perfil: la solicitud no confirma disponibilidad ni reserva y el pago, si lo hay, se acuerda directamente con el establecimiento; Zu-Agroo no gestiona reservas ni cobros.
- **Registro:** nueva opción «Quiero ofrecer experiencias» (`?rol=anfitrion` la preselecciona). El login de demostración suma el acceso «Anfitrión».
- **SEO:** perfil con título y descripción dinámicos y `noindex` en los paneles (patrón de `Seo`/`ruta()`); `/experiencias` entra al `sitemap.xml`.
- **Modo mock y modo API** con la misma lógica: servicios en `core/api/experiencias.service.ts`; implementación mock en `mocks/` y HTTP en `core/http/`, enlazadas en `provide-mocks.ts` y `provide-http-api.ts`.

## 9. Pruebas esperadas

Back: pruebas unitarias de dominio (completitud, slug, validaciones, promoción vigente) y e2e (público, anfitrión, admin, permisos, I1, límites, registro, rol, migración 0004 y 0102 con y sin demo). Front: pruebas de utilidades y lógica del mock, de los servicios HTTP (rutas y cuerpos), de componentes clave y de rutas/roles. Todo pasa `typecheck`, `lint` y `test`.
