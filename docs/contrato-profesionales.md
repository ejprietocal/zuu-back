# CONTRATO REST ÚNICO · Profesionales (Entrega 2A) · v1.1 final

> Nota: las referencias a `SPEC-FINAL`, `SPEC-BACK`, `SPEC-FRONT` y `SPEC-DATOS-DEPLOY` son a la documentación de diseño de la Entrega 2A, que no se publica en el repo; el contrato manda sobre ella.

Versión 1.1 (final) · Rama `etapa-2-profesionales` en `zuu-back` y `zuu-front` · Base: `/api/v1` (el front antepone `apiUrl`, que ya incluye `/api/v1`).

Este es el contrato **definitivo** de la Entrega 2A. Sustituye al CONTRATO v1.0 e incorpora las enmiendas de back, front y datos/despliegue y las correcciones de la revisión. Es la **única fuente de verdad** para que el back (NestJS 12 + `pg`) y el front (Angular 21) se implementen en paralelo sin hablar entre sí. Si choca con los anexos de código (`SPEC-BACK.md`, `SPEC-FRONT.md`, `SPEC-DATOS-DEPLOY.md`) o con `RECONOCIMIENTO.md`, gana este documento. Las decisiones de `DECISIONES.md` no se reabren.

Marcas usadas frente a los modelos que había antes de la entrega en `core/models/maquetas.ts` (sección «Profesionales») y `core/models/admin.ts`:

- **[NUEVO]** campo, tipo, endpoint o código que no existía.
- **[CAMBIA]** existe pero cambia de tipo, de significado o de obligatoriedad.
- **[ELIMINA]** desaparece del contrato.
- Sin marca = igual que antes.

Los UUID de los ejemplos son **inventados** (`00000000-0000-4000-8000-0000000000NN`) y no corresponden a ninguna fila de la base de demostración: nadie debe escribir pruebas contra ellos. Todos los textos de usuario, en español de Colombia.

**Qué cambió respecto a v1.0** (para quien ya leyó la versión anterior):

1. Los invariantes I1/I2 los impone un **trigger `BEFORE UPDATE`**, no un `CHECK` de tabla (el `CHECK` rompe la migración 0100 congelada en toda base nueva con datos de demostración); I2 incluye la descripción (§7, §9).
2. Migraciones: `0003` (esquema, con `profesionales.especialidad DEFAULT ''`), `0101_profesionales_datos_demo` (relleno de las fichas de la 0100 en bases nuevas) y edición de la lista del `TRUNCATE` de `0100_datos_demo.down.sql`. La `0100` (`.up`) no se toca (§9).
3. Los eventos de contacto usan `created_at` (convención del repo), no `creado_en`.
4. E1: «hay sesión» se decide contra la base (un usuario desactivado con token vigente es visitante); los parámetros vacíos se ignoran; `Vary: Authorization` se agrega con `res.vary()`.
5. E4: límite propio de 30 peticiones por minuto y por IP (`THROTTLE_CONTACTOS_LIMIT`). E1 no tiene límite propio.
6. E6: `FICHA_INCOMPLETA` puede traer además `disponibilidad.horaFin` y `ficha`; un campo en `null` cuenta como ausente.
7. E3: la validación es de dos capas; las claves `campo.N` de los arreglos las produce el dominio (los decoradores `each: true` de class-validator no las generan).
8. Front: cableado de proveedores (`app.config.ts` + partir `provideMocksMaquetas`), renovación de sesión **sin redirigir** en el directorio público, WhatsApp solo para celulares `573…`, el cliente nunca genera ids de servicio, los tres callouts «Maqueta ilustrativa» de profesionales se quitan siempre.
9. Los ejemplos usan ids inventados y calificación `0`/`0`. Fuera de 2A: marca de «ficha de demostración» en la API, límite propio en E1, ficha pública, edición de nombre/correo del profesional.


---

## Adenda v1.2 · Foto de perfil (`foto`)

Rama `fotos` · Migración `0006_profesionales_foto` · Solo agrega una clave opcional; no cambia ninguna regla de la ficha.

- **Qué es:** `foto` es el **enlace** (URL `http` o `https`, hasta 500 caracteres) a la foto de perfil del profesional. Como en productos y Experiencias, las fotos van por enlace: no hay subida de archivos. Si no hay foto, el front muestra las iniciales.
- **Dónde viaja** (la clave **siempre** viaja, con `null` cuando no hay foto; no usar `sinNulos()`):
  - E1 `GET /profesionales` → `Profesional.foto: string | null` (público, igual con y sin sesión: no es un dato de contacto).
  - E2 `GET /profesionales/mi-perfil` y E3 `PUT /profesionales/mi-perfil` → `PerfilProfesional.foto: string | null`.
  - E5 `GET /admin/profesionales` y E6 `PATCH /admin/profesionales/:id` → `ProfesionalAdmin.foto: string | null`.
- **Cómo se edita (E3):** el cuerpo del `PUT` admite `foto?: string | null` (`CambiosPerfilProfesional.foto`). Es el único campo del `PUT` que **puede faltar**:
  - clave **ausente** → no cambia la foto que ya tiene (compatibilidad con clientes anteriores a esta adenda);
  - `null` o texto vacío (o solo espacios) → la quita;
  - texto → se recorta (`trim`), se quitan los bytes NUL y se valida; si es válido reemplaza la foto.
- **Validación:** dos capas, como el resto. El `ValidationPipe` exige texto y pone un tope de 2.000 caracteres (protege al servidor); el dominio (`validarFicha`) exige `http://` o `https://` con host, sin espacios y de hasta 500 caracteres. Cualquier fallo es `400 VALIDACION_FALLIDA` con `detalles.foto = "Debe ser un enlace http o https de hasta 500 caracteres"`; no cambia nada (el `PUT` es atómico).
- **No afecta la completitud ni el estado:** la foto es opcional, no cuenta para `ficha_completa` ni para `faltantesDeFicha`, y el trigger `profesionales_invariantes` no la mira.
- **Base de datos:** `profesionales.foto text NULL` con `CHECK (foto IS NULL OR (foto ~ '^https?://' AND char_length(foto) <= 500))` (`profesionales_foto_check`, SQLSTATE `23514`). La `0006` es aditiva y corre **antes** que la `0100` congelada en una base nueva; las fichas de demostración quedan con `foto` NULL (las fotos de demostración las carga una migración de datos posterior). Reversión: `0006_profesionales_foto.down.sql` quita la columna y su `CHECK`.
- **Front:** el mismo nombre de campo, `foto`, en `core/models/profesionales.ts` (`foto: string | null` en las respuestas; `foto?: string | null` en el cuerpo del `PUT`) y en el mock (paridad obligatoria, §12).


---

## 1. Resumen de endpoints

| # | Método y ruta | Quién entra | Éxito | Estado |
|---|---|---|---|---|
| E1 | `GET /profesionales` | Público; la sesión es **opcional** y cambia la respuesta (teléfono y correo) | 200 `Profesional[]` | [CAMBIA] respuesta (campos) y filtros reales en servidor |
| E2 | `GET /profesionales/mi-perfil` | Rol `profesional` | 200 `PerfilProfesional` | [CAMBIA] respuesta |
| E3 | `PUT /profesionales/mi-perfil` | Rol `profesional` | 200 `PerfilProfesional` (ficha re-leída) | [CAMBIA] cuerpo y respuesta |
| E4 | `POST /profesionales/:id/contactos` | Cualquier usuario con sesión | 204 sin cuerpo | [NUEVO] |
| E5 | `GET /admin/profesionales` | Rol `admin` | 200 `{ data: ProfesionalAdmin[], meta }` | [NUEVO] |
| E6 | `PATCH /admin/profesionales/:id` | Rol `admin` | 200 `ProfesionalAdmin` | [NUEVO] |
| E7 | `GET /admin/resumen` | Rol `admin` | 200 `ResumenAdmin` | [CAMBIA] `atencion.profesionalesPorVerificar` |
| E8 | `PATCH /admin/usuarios/:id` | Rol `admin` | 200 `UsuarioAdmin` | [CAMBIA] efectos secundarios (ficha) |

No hay `GET /profesionales/:id` en 2A (no existe pantalla de detalle). Si se agrega después, `mi-perfil` ya está declarada antes de cualquier `:id`.

Sin cambios: `/auth/*`, `/municipios`, `/departamentos`, el resto de `/admin/*`.

---

## 2. Decisiones de diseño y su justificación

**D1. El directorio devuelve la lista completa, sin paginar (tope duro de 300), con filtros opcionales en servidor.**
Criterio: la pantalla `features/profesionales/directorio/directorio.ts` calcula en cliente los contadores por especialidad (sobre el resultado de búsqueda y municipio, sin contar la propia especialidad) y el desplegable de municipios. Con paginación en servidor harían falta un endpoint de facetas y reescribir la pantalla. El volumen esperado es de decenas de fichas publicadas (hoy 5 en la demo); `Aliados` y `Liquidaciones` ya devuelven `T[]` sin envoltorio. Peso estimado: ≈1,3 KB por ficha sin servicios y ≈2,5 KB con ellos, es decir ≈750 KB sin comprimir en el tope de 300 (el back no comprime; recomendar gzip en el proxy). Los parámetros `especialidad`, `municipio` y `q` **sí** se implementan en servidor (prevé el REST ya documentado en `profesionales.service.ts`, sirve para pruebas, SEO futuro y otros clientes) pero la pantalla actual seguirá llamando **sin parámetros** y filtrando en el navegador. Umbral para cambiar: más de 150 fichas publicadas, o respuesta de más de 400 KB; eso exige un contrato nuevo (envoltorio `{ data, meta }` y endpoint de facetas), no se anticipa aquí. No existen `page` ni `perPage` en E1 (la lista blanca del `ValidationPipe` los descarta en silencio).

**D2. Teléfono y correo solo viajan con sesión válida.** Sin sesión válida (sin token, con token vencido o con la cuenta desactivada) llegan como `null`; el resto de la ficha es idéntico. Se mantiene el diseño de `DECISIONES.md` §3 (se devuelven con sesión). Riesgo aceptado: cualquier usuario registrado (el registro público crea compradores y vendedores) puede obtener todos los contactos con una sola petición; mitigación vigente: solo fichas verificadas, `Cache-Control: no-store`, límite global de 120 peticiones por minuto por IP, el límite propio de E4 (30 por minuto) y la tabla de eventos de contacto (E4).

**D3. `vistasMes` se ELIMINA; `contactosMes` es real.** No existe ficha de detalle ni evento «vista» honesto (aparecer en una lista no es una visita). Contar apariciones inflaría cifras, contra la decisión §4. `contactosMes` = eventos de contacto (E4) de los últimos 30 días corridos.

**D4. Municipios siempre por UUID del catálogo (`GET /municipios`).** Los nombres solo son datos derivados de lectura. Razón: la restricción única del catálogo es `(departamento_id, nombre)`, así que el **nombre no identifica** un municipio (homónimos entre departamentos); además hay nombres de la maqueta que no existen en el catálogo (El Retiro, Guarne, Copacabana, Arbeláez no están en la migración 0100). `municipiosAtencion` pasa a estar respaldado por el catálogo: se edita con `municipiosAtencionIds` y se lee con ids y nombres alineados.

**D5. Servicios: id estable, upsert por id y baja lógica.** Un `PUT` nunca borra y recrea. Los ids que llegan se actualizan (o se crean con el id que mandó el cliente), los que no llegan pasan a `activo = false` y no se devuelven. Así los ids sobreviven a cada guardado y futuras referencias (citas, reservas) no se rompen.

**D6. El estado de la ficha se deriva, no se almacena.** `estadoFicha` = función de `activo`, `verificado` y `fichaCompleta` (§7). `verificado` y `activo` son indicadores independientes que el admin mueve con un único `PATCH`.

**D7. «Sin ficha» no existe para quien tiene el rol.** Al asignar el rol, el admin crea la ficha vacía (E8). Como red de seguridad, `GET`/`PUT /profesionales/mi-perfil` crean la ficha vacía si falta (por ejemplo `camila@` en la base pequeña de pruebas o un rol asignado por SQL). El back **nunca** responde `SIN_PERFIL`; el front debe tolerarlo igualmente (§10).

**D8. Un usuario = un rol** (decisión §5). Los endpoints de profesionales evalúan el rol **en base de datos** además del JWT, de modo que un profesional al que le quitan el rol pierde acceso de inmediato aunque su token siga vigente (≤15 min).

**D9. Validación con `VALIDACION_FALLIDA` (400) y `detalles` por campo**, el código estándar del back. El mock actual usa `DATOS_INVALIDOS`; **el mock debe cambiar a `VALIDACION_FALLIDA`** (el back usa `DATOS_INVALIDOS` solo para SQLSTATE 23514).

---

## 3. Convenciones transversales

### 3.1 Sesión, roles y token vencido

- Cabecera `Authorization: Bearer <accessToken>` (JWT de acceso, TTL por defecto 900 s). El front la adjunta solo si hay sesión.
- E1 es `@Publica()`. **«Hay sesión» se decide contra la base de datos**: el back toma `req.user` (JWT válido) **y** exige que ese usuario exista y esté `activo` (un `EXISTS` dentro de la propia consulta). Sin token, con token inválido, vencido o de refresco, o con un usuario **desactivado** cuyo token sigue vigente (hasta 900 s), la petición se trata como **visitante**: responde 200 con `telefono` y `email` en `null`. **No hay 401 ni renovación automática en E1** (verificado en `src/common/guards/jwt-auth.guard.ts`: en ruta pública el `catch` hace `return true` sin usuario). El guard no se modifica.
- **Invariante que usa el front:** con sesión válida, toda ficha de E1 trae `telefono` y `email` **no vacíos** (verificada ⇒ ficha completa ⇒ teléfono no vacío; el correo es el de la cuenta). Por tanto, si hay sesión local y alguna ficha llega con `telefono === null`, el token estaba vencido o la cuenta se desactivó. Regla para el front: renovar la sesión **sin redirigir** (`Auth.renovar({ redirigir: false })`, §10.3) y repetir E1 **una sola vez**; si la renovación falla (refresh vencido o cuenta desactivada) la sesión local se limpia en silencio —**sin navegar**: E1 es una página pública y el visitante no debe ser expulsado a `/`— y se muestra la lista tal como llegó (vista de visitante); si vuelve a llegar `null`, se trata como visitante.
- E2 y E3 llevan `@Roles('profesional')`; E5, E6, E7 y E8, `@Roles('admin')` (el admin no pasa a E2/E3); E4 exige sesión pero no rol.
- **Un controlador por tipo de acceso.** El repo solo tiene el decorador `@Publica()` (fija `true`); ningún decorador lo revoca por método. Por eso E1 vive en un controlador solo público, E2/E3 en otro con `@Roles('profesional')` y E4 en un tercero sin `@Roles` (así las rutas privadas no heredan la publicidad de la clase). `GET mi-perfil` se declara antes de cualquier `:id`.
- **Ficha propia:** se resuelve por petición con `usuario_id = req.user.id` (nunca por claim del JWT ni por parámetro), verificando en la base que el usuario sigue activo y con rol `profesional`. Si no: `403 SIN_PERMISO` («Esta sección es solo para profesionales del agro.») o `403 USUARIO_INACTIVO`.
- Tras un cambio de rol hecho por el admin, el JWT del afectado conserva el rol viejo hasta renovarse. Un recién promovido que llame a E2/E3 con el token viejo recibe `403 SIN_PERMISO` del `RolesGuard`: ante un 403 de E2/E3 con rol local `profesional`, el front renueva la sesión (el refresh relee los roles de la base) y reintenta **una vez**.
- **Dónde viven los reintentos de sesión:** ambos (token vencido en E1; 403 en E2/E3) los hace `ProfesionalesHttpService`, una sola vez; las pantallas no los repiten.


### 3.2 Tipos y formatos

| Tipo | Formato | Notas |
|---|---|---|
| Identificadores | UUID en minúsculas (`string`) | Rutas con `seg(id)` en el front |
| Instantes (`IsoFecha`) | `2026-11-05T21:57:03.412-05:00` | Los emite el parser de `pg` de `timestamptz` (`src/database/pool.ts`, `aIsoConZona`): siempre `-05:00`, milisegundos presentes si la BD los tiene |
| Horas (`HH:MM`) | `"08:00"`, 24 h, con cero a la izquierda | La columna `time` de PostgreSQL llega como `"08:00:00"` (ni el pool ni `pg-types` registran parser para `time`, OID 1083): **proyectar siempre con `to_char(col, 'HH24:MI')`**. Entrada: exactamente el patrón de la nota inferior (no existe `24:00`) |
| Fechas de día (`FechaDia`, `AAAA-MM-DD`) | — | Este contrato **no tiene** campos de solo fecha. Si alguna columna `date` llegara a proyectarse: `to_char(col, 'YYYY-MM-DD')` (el front hace `split('-')` en `features/agrogestion/fechas.ts`; un `Date` ISO daría `NaN`) |
| Dinero (COP) | `number` entero (`90000`) | Columnas `numeric(14,2)` → el pool las lee con `parseFloat`; en entrada se exige entero |
| Calificación | `number`, un decimal, 0 a 5 | `0` con `numCalificaciones` 0 significa «sin calificar»; ver §14 |
| Contadores | `number` entero ≥ 0 | `count(*)` llega como `number` (parser `int8`) |
| Arreglos | Siempre arreglo (`[]`), **nunca `null`** | `enfoques`, `servicios`, `municipiosAtencion`, `municipiosAtencionIds`, `dias`, `modalidades` |
| Booleanos | `true`/`false`, nunca `null` | |
| Nulos | Solo donde este documento los declara (`telefono`/`email` sin sesión, `especialidad` en ficha incompleta, `verificadoEn`, `foto` sin foto: ver la adenda v1.2) | La clave **siempre viaja** con valor `null`. **No usar `sinNulos()`** en estos DTO (esa utilidad quita las claves nulas) |
| Textos | Recortados (`trim`), sin cambiar mayúsculas | La API no escapa HTML; Angular escapa al pintar |
| Claves | camelCase | Los objetos anidados (`disponibilidad`, `servicios[]`, `contactosPorCanal`) se arman a mano o con `json_build_object` ya en camelCase: `camelizar()` solo convierte el primer nivel |

Nota: patrón de hora de entrada `^([01]\d|2[0-3]):[0-5]\d$`. `text[]` y `uuid[]` llegan como arreglos de JavaScript (`pg-types` registra los OID 1009 y 2951).

### 3.3 Errores

Cuerpo único: `{ "codigo": string, "mensaje": string, "detalles"?: { [campo: string]: string } }`.

Códigos que usan estos endpoints:

| Código | HTTP | Cuándo | Origen |
|---|---|---|---|
| `NO_AUTENTICADO` | 401 | Sin token en ruta privada | existente |
| `SESION_EXPIRADA` | 401 | Token vencido en ruta privada (el front renueva y reintenta) | existente |
| `SIN_PERMISO` | 403 | Rol ajeno; o usuario sin rol `profesional` en BD (E2/E3) | existente |
| `USUARIO_INACTIVO` | 403 | Usuario desactivado con token vigente (E2/E3/E4) | existente |
| `VALIDACION_FALLIDA` | 400 | Cuerpo o parámetros inválidos; `detalles` con claves de campo (`servicios.1.precio`, `enfoques.0`, `municipiosAtencionIds.2`) | existente |
| `SIN_CAMBIOS` | 400 | `PATCH` admin sin ningún campo | existente (`ErroresAdmin.sinCambios`) |
| `PROFESIONAL_NO_ENCONTRADO` | 404 | Id inexistente, no UUID, o ficha no publicada (E4); id inexistente o sin rol vigente (E6) | **[NUEVO]** |
| `FICHA_INCOMPLETA` | 409 | Verificar una ficha a la que le faltan datos; `detalles` lista lo que falta | **[NUEVO]** |
| `CONTACTO_PROPIO` | 409 | El profesional intenta registrar contacto en su propia ficha | **[NUEVO]** |
| `NO_RECIBE_CONSULTAS` | 409 | La ficha tiene `disponibilidad.recibeConsultas = false` | **[NUEVO]** |
| `DEMASIADAS_SOLICITUDES` | 429 | Límite de peticiones (global 120/min por IP; E4 además 30/min, §3.4) | existente |
| `CUERPO_DEMASIADO_GRANDE` | 413 | Cuerpo de más de 100 KB (nunca por un `PUT` válido: máx. ≈10 KB) | existente (filtro) |
| `DATOS_INVALIDOS` | 400 | Defensa en profundidad: el trigger de invariantes (SQLSTATE 23514) rechazó un `UPDATE`; la API valida antes y no debería llegar | existente (filtro) |
| `SIN_PERFIL` | — | **Reservado. El back no lo emite jamás** (D7). El front lo tolera | mock actual |

Textos exactos de los códigos nuevos (`src/modules/profesionales/profesionales.errores.ts`, objeto `ErroresProfesionales`):

| Código | Mensaje |
|---|---|
| `PROFESIONAL_NO_ENCONTRADO` | `No encontramos a ese profesional.` |
| `FICHA_INCOMPLETA` | `La ficha todavía no está completa. Pídele al profesional que termine de llenarla.` (con `detalles`) |
| `CONTACTO_PROPIO` | `No puedes registrar un contacto en tu propia ficha.` |
| `NO_RECIBE_CONSULTAS` | `Este profesional no está recibiendo consultas por ahora.` |
| `SIN_PERMISO` (profesionales) | `Esta sección es solo para profesionales del agro.` |

Las pruebas verifican **claves** de `detalles`, no el texto de cada mensaje (salvo los de esta tabla).

### 3.4 Cabeceras y límites de peticiones

- E1 responde `Cache-Control: no-store` y `Vary: Authorization` (la respuesta cambia con la sesión y no debe quedar en caché compartida). El `Vary` se agrega con `res.vary('Authorization')` (con `@Res({ passthrough: true })`) y **no** con `@Header('Vary', …)`: este reemplaza el `Vary: Origin` que pone CORS (`CORS_ORIGINS` es una lista) y deja la cabecera incompleta.
- Resto de endpoints: sin cabeceras especiales.
- **Límites de peticiones:** global de 120 por minuto y por IP (`THROTTLE_GENERAL_LIMIT`). E4 tiene además un límite propio de **30 por minuto y por IP**, configurable con `THROTTLE_CONTACTOS_LIMIT` (entero ≥ 1; validado en `src/config/entorno.ts`; en blanco = 30; al agotarse responde `429 DEMASIADAS_SOLICITUDES`). E1 y el resto **no** tienen límite propio (D2: el rastreo por un usuario registrado es un riesgo aceptado). Detrás de un proxy hace falta `TRUST_PROXY=1` para ver la IP real (ya documentado en el despliegue).


---

## 4. Vocabularios canónicos

Todos son **cerrados y versionados con este contrato**. El back los declara como constantes en `src/common/types/dominio.ts` (patrón existente `as const` + tipo) y los valida con `@IsIn(...)`; el front los tiene en `core/models/profesionales.ts`. El back **solo emite** estos códigos (o `null` donde se indica); el front **nunca** debe asumir que lo que recibe pertenece al conjunto (§4.7).

### 4.1 Especialidad (`Especialidad`) · sin cambios

| Código | Nombre en UI (`INFO_ESPECIALIDAD`) |
|---|---|
| `zootecnia` | Zootecnia |
| `veterinaria` | Veterinaria |
| `agronomia` | Agronomía |
| `piscicultura` | Piscicultura |
| `ingenieria_agricola` | Ingeniería agrícola |
| `administracion_agropecuaria` | Administración agropecuaria |

**Mapeo de la BD.** Hoy `profesionales.especialidad` es **texto libre** (las 8 filas de la migración 0100 traen «Zootecnista · Nutrición animal», «Médica veterinaria · Bovinos», «Ingeniero agrónomo · Café y plátano», «Bióloga acuicultora · Piscicultura»…). Un `CHECK` sobre esa columna rompería la 0100 en bases nuevas (la 0003 corre antes que la 0100). Por eso la verdad pasa a una columna **nueva** `especialidad_codigo text NULL CHECK (especialidad_codigo IN (...los 6 códigos...))`; la columna antigua `especialidad` queda como texto histórico: la API **no la lee ni la escribe** (la 0003 solo le pone `DEFAULT ''` para poder crear fichas vacías; sin ese default el `INSERT` de la ficha vacía fallaría por `NOT NULL`). Backfill (primera coincidencia, comparando `lower(unaccent(texto))`, orden de prioridad porque «Médica veterinaria zootecnista» contiene dos):

| Prioridad | Si el texto contiene | Código |
|---|---|---|
| 1 | `veterinari` | `veterinaria` |
| 2 | `zootecn` | `zootecnia` |
| 3 | `agronom` | `agronomia` |
| 4 | `acuicult` o `piscicult` | `piscicultura` |
| 5 | `agricola` | `ingenieria_agricola` |
| 6 | `administra` | `administracion_agropecuaria` |
| — | nada | `NULL` (la ficha no puede estar verificada con `NULL`; el backfill debe poner `verificado = false` en ese caso) |

La misma función existe una vez en TypeScript (`aCodigoEspecialidad(texto): Especialidad | null`, en `domain/vocabularios.ts`, con prueba de tabla) y una vez en SQL (`CASE` del backfill); ambas con esta tabla. El título (`titulo`) del backfill es la parte anterior a « · » y los `enfoques` el arreglo con la parte posterior (p. ej. «Zootecnista» y `["Nutrición animal"]`).

`especialidad` solo es `null` en E2/E3/E5/E6 mientras `estadoFicha = incompleta`. En E1 **nunca** es `null`.

### 4.2 Modalidad de atención (`ModalidadAtencion`) · sin cambios

| Código API/front | Texto UI | Columna `servicios.modalidad` (BD, nivel servicio) |
|---|---|---|
| `visita` | Visita a la finca | `presencial` |
| `virtual` | Virtual | `virtual` |

La modalidad es un dato **del perfil** (`disponibilidad.modalidades`, columna nueva `profesionales.modalidades text[]` con códigos `visita`/`virtual`, 1 a 2 elementos sin repetir). `servicios.modalidad` (`presencial`/`virtual`) **no se expone** en 2A: al insertar un servicio nuevo el back escribe `'virtual'` si el perfil tiene **solo** `virtual`, y `'presencial'` en cualquier otro caso; al actualizar uno existente **no toca** esa columna. El backfill de `profesionales.modalidades` desde los servicios existentes mapea `presencial → visita` y `virtual → virtual` (distintos de cada profesional; si no tiene servicios, `['visita','virtual']`).

### 4.3 Unidad de servicio (`UnidadServicio`) · sin cambios en el modelo, columna nueva en BD

Códigos: `consulta` (por consulta), `visita` (por visita), `hora` (por hora), `proyecto` (por proyecto), `mes` (al mes).
BD: `servicios.unidad text NOT NULL DEFAULT 'consulta' CHECK (unidad IN ('consulta','visita','hora','proyecto','mes'))` **[NUEVO]**. Backfill sugerido: `visita` si el nombre contiene «visita»; `proyecto` si contiene plan, diagnóstico, formulación o diseño; si no, `consulta`.

### 4.4 Día de la semana (`DiaSemana`) · sin cambios

`lun`, `mar`, `mie`, `jue`, `vie`, `sab`, `dom` (minúsculas, sin tildes). Orden canónico = el de esta lista. El back **normaliza**: elimina repetidos y devuelve siempre en orden canónico. Si la BD guarda enteros ISO (`isodow` 1 a 7), `1 = lun … 7 = dom`; el almacenamiento queda a criterio del esquema, la API solo habla con los códigos.

### 4.5 Canal de contacto (`CanalContacto`) · [NUEVO]

`telefono` (llamada, enlace `tel:`), `correo` (enlace `mailto:`), `whatsapp` (enlace `https://wa.me/57…`).

Construcción del enlace de WhatsApp en el front: tomar `telefono` y quitar todo lo que no sea dígito; con 10 dígitos se antepone `57` y con 12 se deja. El número resultante debe cumplir `/^573\d{9}$/` (celular colombiano); en cualquier otro caso (un fijo como `604…`, un número de 12 dígitos que no empiece por `573`, otra longitud) **no se muestra** el botón de WhatsApp. Ejemplo: `+57 315 555 0401` → `https://wa.me/573155550401`.

### 4.6 Estado de la ficha (`EstadoFichaProfesional`) · [NUEVO]

`incompleta`, `en_revision`, `publicada`, `desactivada`. Derivación en §7.

### 4.7 Qué hace el front ante un código desconocido (obligatorio)

El front hoy hace `INFO_ESPECIALIDAD[p.especialidad].nombre` (`directorio.ts` línea 44, `tarjeta-profesional.ts` línea 84): un valor fuera del mapa lanza `TypeError` y **rompe toda la página**. Reglas:

1. Funciones de acceso con respaldo, nunca indexado directo: `infoEspecialidad(codigo: string | null): { nombre: string; icono: IconName }` devuelve `{ nombre: 'Otra especialidad', icono: 'Stethoscope' }` si el código es `null` o desconocido. Igual `textoUnidad(u)` (respaldo: el propio código), `textoModalidad(m)` (respaldo: se omite), `DIAS_SEMANA` (un día desconocido se ignora).
2. Las pastillas de especialidad solo se arman con `ESPECIALIDADES` conocidas; una ficha con especialidad desconocida aparece solo bajo «Todas».
3. Un estado de ficha desconocido se trata como `en_revision` (texto neutro).
4. Nada de lo anterior sustituye la garantía del back: el back **no emite** valores fuera de las tablas de §4.

### 4.8 Cómo se identifica un municipio

- **Siempre por UUID del catálogo** (`GET /municipios`, ids de `municipios.id`). En entradas: `municipioId`, `municipiosAtencionIds[]`, filtro `?municipio=`. No se aceptan nombres libres.
- Los nombres (`municipioNombre`, `departamentoNombre`, `municipiosAtencion[]`) son **solo de lectura**, derivados del catálogo en cada respuesta; si el catálogo corrige un nombre, la ficha lo refleja sin migrar nada.
- `municipiosAtencion[i]` es el nombre de `municipiosAtencionIds[i]` (mismo largo y mismo orden, alfabético sin tildes). El front puede construir pares id-nombre con ese índice.
- El nombre no identifica: `(departamento_id, nombre)` es único en el catálogo, no `nombre`. Si el desplegable de municipios muestra homónimos, rotular con el departamento.
- El municipio base cuenta como «atendido» para el filtro de E1 aunque no esté en `municipiosAtencionIds`.
- Los nombres de la maqueta que no están en el catálogo (El Retiro, Guarne, Copacabana, Arbeláez) **se pierden** en el backfill de datos de demostración; el catálogo manda. Agregar municipios es un cambio de datos del catálogo, no de este contrato.

---

## 5. Modelos resultantes (TypeScript del front)

Bloque a pegar/adaptar en `core/models/profesionales.ts` (archivo nuevo; `core/models/maquetas.ts` lo reexporta con `export * from './profesionales'` y `DiaSemana`/`DIAS_SEMANA` se quedan en `maquetas.ts`) y en `core/models/admin.ts` (que importa `Especialidad`, `EstadoFichaProfesional` y `Profesional` de `./profesionales`). Las marcas indican la diferencia con el código anterior a la entrega.

```ts
export type Especialidad = 'zootecnia' | 'veterinaria' | 'agronomia' | 'piscicultura' | 'ingenieria_agricola' | 'administracion_agropecuaria'; // igual
export type ModalidadAtencion = 'visita' | 'virtual';                                   // igual
export type UnidadServicio = 'consulta' | 'visita' | 'hora' | 'proyecto' | 'mes';       // igual
export type DiaSemana = 'lun' | 'mar' | 'mie' | 'jue' | 'vie' | 'sab' | 'dom';          // igual

/** [NUEVO] Cómo se contactó a un profesional. */
export type CanalContacto = 'telefono' | 'correo' | 'whatsapp';

/** [NUEVO] Estado derivado de la ficha (ver §7 del contrato). */
export type EstadoFichaProfesional = 'incompleta' | 'en_revision' | 'publicada' | 'desactivada';

export interface ServicioProfesional {            // igual
  id: Uuid; nombre: string; descripcion: string; precio: number; unidad: UnidadServicio;
}

export interface DisponibilidadProfesional {      // igual
  dias: DiaSemana[]; horaInicio: string; horaFin: string; recibeConsultas: boolean; modalidades: ModalidadAtencion[];
}

/** Ficha pública del directorio (E1). */
export interface Profesional {
  id: Uuid;
  /** [CAMBIA] El directorio público NO lo envía (queda opcional por compatibilidad con el mock). */
  usuarioId?: Uuid;
  nombre: string;
  titulo: string;
  especialidad: Especialidad;
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: Uuid;
  municipioNombre: string;
  departamentoNombre: string;
  /** Nombres derivados del catálogo, en orden alfabético, MISMO largo y orden que `municipiosAtencionIds`. */
  municipiosAtencion: string[];
  /** [NUEVO] Ids del catálogo de municipios donde atiende visitas. */
  municipiosAtencionIds: Uuid[];
  /** [CAMBIA] semántica: 0 con `numCalificaciones` 0 = sin calificar (no hay mecanismo de calificación en 2A). */
  calificacion: number;
  numCalificaciones: number;
  tarifaConsulta: number;
  /** [CAMBIA] `string | null`: null si la petición no trae sesión válida. */
  telefono: string | null;
  /** [CAMBIA] `string | null`: null si la petición no trae sesión válida. */
  email: string | null;
  /** En el directorio siempre es true. */
  verificado: boolean;
  servicios: ServicioProfesional[];
  disponibilidad: DisponibilidadProfesional;
}

/** Ficha propia (E2/E3). */
export interface PerfilProfesional extends Omit<Profesional, 'usuarioId' | 'especialidad' | 'telefono' | 'email'> {
  usuarioId: Uuid;                                  // [CAMBIA] ahora siempre presente aquí
  especialidad: Especialidad | null;                // [CAMBIA] null mientras estadoFicha = 'incompleta'
  telefono: string;                                 // [CAMBIA] nunca null; '' si aún no lo escribió
  email: string;                                    // [CAMBIA] nunca null; es el correo de la cuenta (solo lectura)
  estadoFicha: EstadoFichaProfesional;              // [NUEVO]
  contactosMes: number;                             // sin cambio de nombre; ahora REAL (últimos 30 días)
  contactosPorCanal: Record<CanalContacto, number>; // [NUEVO] suma = contactosMes
  actualizadoEn: IsoFecha;                          // [NUEVO]
  // vistasMes: [ELIMINA]
}

/**
 * [NUEVO] Servicio tal como se envía en el PUT: `id` opcional. El front **nunca genera ids**: las filas nuevas viajan sin `id` y
 * el servidor asigna uno (la respuesta del `PUT` trae los ids definitivos de todos los servicios activos, en el orden enviado).
 * Un cliente de terceros sí puede mandar un UUID propio: se acepta si no pertenece a otro profesional.
 */
export interface ServicioProfesionalEntrada {
  id?: Uuid;
  nombre: string;
  descripcion: string;
  precio: number;
  unidad: UnidadServicio;
}

/** [CAMBIA] Cuerpo del PUT: reemplazo total. Antes era un Pick<Profesional,…>. */
export interface CambiosPerfilProfesional {
  titulo: string;
  especialidad: Especialidad;                       // en el PUT NO puede ser null
  enfoques: string[];
  descripcion: string;
  experienciaAnios: number;
  municipioId: Uuid;
  municipiosAtencionIds: Uuid[];                    // [NUEVO]
  tarifaConsulta: number;
  telefono: string;
  servicios: ServicioProfesionalEntrada[];          // [CAMBIA] id opcional
  disponibilidad: DisponibilidadProfesional;
}

/** [NUEVO] Filtros de E1 (todos opcionales; el servicio omite los vacíos con armarParams). */
export interface FiltroProfesionales {
  especialidad?: Especialidad;
  municipio?: Uuid;
  q?: string;
}
```

`core/models/admin.ts`:

```ts
/** [NUEVO] Ficha vista por el administrador (E5/E6): la ficha completa más el estado de moderación. */
export interface ProfesionalAdmin extends Omit<Profesional, 'usuarioId' | 'especialidad' | 'telefono' | 'email'> {
  usuarioId: Uuid;
  especialidad: Especialidad | null;
  telefono: string;
  email: string;
  estadoFicha: EstadoFichaProfesional;
  /** El profesional guardó la ficha completa al menos una vez (condición para poder verificarla). */
  fichaCompleta: boolean;
  /** Interruptor del admin (independiente de `verificado`). */
  activo: boolean;
  /** La cuenta (`usuarios.activo`) está activa. */
  usuarioActivo: boolean;
  /** true si hoy aparece en GET /profesionales. */
  visibleEnDirectorio: boolean;
  verificadoEn: IsoFecha | null;
  contactosMes: number;
  creadoEn: IsoFecha;
  actualizadoEn: IsoFecha;
}

export interface FiltroAdminProfesionales {
  estado?: EstadoFichaProfesional;
  verificado?: boolean;
  activo?: boolean;
  q?: string;
  page?: number;
  perPage?: number;
}

export interface CambioProfesionalAdmin {
  verificado?: boolean;
  activo?: boolean;
}

// ResumenAdmin.atencion
atencion: {
  aliadosPorAprobar: number;
  profesionalesPorVerificar: number;   // [NUEVO]
  reclamacionesAbiertas: number;
  comisionesPorLiquidar: { cantidad: number; valor: number };
  liquidacionesPorPagar: number;
};
```

Contratos abstractos del front:

```ts
// core/api/profesionales.service.ts
abstract listar(filtro?: FiltroProfesionales): Observable<Profesional[]>;   // [CAMBIA] parámetro opcional
abstract miPerfil(): Observable<PerfilProfesional>;
abstract guardarMiPerfil(cambios: CambiosPerfilProfesional): Observable<PerfilProfesional>;
abstract registrarContacto(profesionalId: Uuid, canal: CanalContacto): Observable<void>;   // [NUEVO]

// core/api/admin.service.ts
abstract profesionales(filtro?: FiltroAdminProfesionales): Observable<Paginado<ProfesionalAdmin>>;   // [NUEVO]
abstract actualizarProfesional(id: Uuid, cambio: CambioProfesionalAdmin): Observable<ProfesionalAdmin>; // [NUEVO]
```

---

## 6. Endpoints en detalle

### E1 · `GET /profesionales` · Directorio público

**Acceso:** público, sesión opcional. Controlador con `@Publica()`; `@ApiBearerAuth()` documentado porque el token cambia la respuesta.

**Query (todos opcionales, `FiltroProfesionalesDto`):**

| Parámetro | Tipo | Regla | Efecto |
|---|---|---|---|
| `especialidad` | string | `@IsIn` los 6 códigos. **`todas` es inválido** (el front lo omite) | Igualdad con la especialidad |
| `municipio` | UUID | `@IsUUID('all')` | Coincide el municipio **base** O cualquiera de **atención** de la ficha. Un UUID bien formado que no existe devuelve `[]` (no 404) |
| `q` | string | Recortado; vacío tras recortar = se ignora; máx. 80 caracteres | Búsqueda sin tildes ni mayúsculas (`unaccent(lower())`, con `escaparLike`) sobre **exactamente** lo que filtra hoy el cliente: nombre, título, descripción, nombre del municipio base, nombre de la especialidad (p. ej. «Ingeniería agrícola») y enfoques |

Los filtros se combinan con AND. Parámetros desconocidos se ignoran. Valores inválidos: `400 VALIDACION_FALLIDA` con `detalles` (`especialidad: 'Valor no permitido'`, `municipio: 'Identificador no válido'`, `q: 'Máximo 80 caracteres'`). Un parámetro presente pero vacío (`?especialidad=`, `?municipio=`, `?q=`) se trata como ausente (no da 400); `especialidad=todas` sí es inválido.

**Qué entra (todas deben cumplirse):**

1. `profesionales.activo = true`
2. `profesionales.verificado = true`
3. `ficha_completa = true` y `especialidad_codigo IS NOT NULL` (cinturón y tirantes: la verificación ya exige la completitud)
4. `usuarios.activo = true`
5. El usuario **tiene hoy** el rol `profesional` en `usuarios_roles`

**Orden:** `calificacion DESC, num_calificaciones DESC, unaccent(lower(nombre)), id`. **Tope:** 300 filas (`LIMIT 300`). El cliente reordena por calificación; el orden de servidor desempata de forma estable.

**Cada elemento:** ver `Profesional` (§5). Reglas por elemento:

- No incluye `usuarioId`.
- `telefono` y `email`: con sesión válida son strings (`telefono` = el de la ficha; `email` = `usuarios.email`); sin sesión válida valen `null`. «Sesión válida» = JWT válido **y** usuario existente y activo en la base (§3.1): sin token, con token inválido o vencido, o con la cuenta desactivada, la respuesta es la de visitante.
- `servicios`: solo los activos, en el orden en que el profesional los guardó.
- `municipiosAtencion[i]` es el nombre del municipio `municipiosAtencionIds[i]`; orden alfabético sin tildes.
- `disponibilidad.dias` en orden canónico; horas `HH:MM`.

**Respuesta 200 (anónimo):**

```json
[
  {
    "id": "00000000-0000-4000-8000-000000000001",
    "nombre": "Aura Ospina",
    "titulo": "Médica veterinaria",
    "especialidad": "veterinaria",
    "enfoques": ["Bovinos de leche", "Sanidad del hato"],
    "descripcion": "Medicina veterinaria en bovinos de leche y carne. Planes sanitarios, control reproductivo y atención de urgencias en finca.",
    "experienciaAnios": 12,
    "municipioId": "00000000-0000-4000-8000-000000000002",
    "municipioNombre": "Medellín",
    "departamentoNombre": "Antioquia",
    "municipiosAtencion": ["Medellín"],
    "municipiosAtencionIds": ["00000000-0000-4000-8000-000000000002"],
    "calificacion": 0,
    "numCalificaciones": 0,
    "tarifaConsulta": 130000,
    "telefono": null,
    "email": null,
    "verificado": true,
    "servicios": [
      {
        "id": "00000000-0000-4000-8000-000000000003",
        "nombre": "Visita técnica al hato",
        "descripcion": "Revisión sanitaria y reproductiva del hato.",
        "precio": 180000,
        "unidad": "visita"
      }
    ],
    "disponibilidad": {
      "dias": ["lun", "mar", "mie", "jue", "vie", "sab"],
      "horaInicio": "06:00",
      "horaFin": "18:00",
      "recibeConsultas": true,
      "modalidades": ["visita"]
    }
  },
  {
    "id": "00000000-0000-4000-8000-000000000004",
    "nombre": "Camila Arboleda",
    "titulo": "Zootecnista",
    "especialidad": "zootecnia",
    "enfoques": ["Nutrición animal"],
    "descripcion": "Formulación de dietas y manejo nutricional en aves, cerdos y bovinos.",
    "experienciaAnios": 9,
    "municipioId": "00000000-0000-4000-8000-000000000005",
    "municipioNombre": "Rionegro",
    "departamentoNombre": "Antioquia",
    "municipiosAtencion": ["La Ceja", "Marinilla", "Rionegro"],
    "municipiosAtencionIds": [
      "00000000-0000-4000-8000-000000000006",
      "00000000-0000-4000-8000-000000000007",
      "00000000-0000-4000-8000-000000000005"
    ],
    "calificacion": 0,
    "numCalificaciones": 0,
    "tarifaConsulta": 90000,
    "telefono": null,
    "email": null,
    "verificado": true,
    "servicios": [
      {
        "id": "00000000-0000-4000-8000-000000000008",
        "nombre": "Formulación de raciones",
        "descripcion": "Dieta balanceada por etapa productiva.",
        "precio": 110000,
        "unidad": "proyecto"
      },
      {
        "id": "00000000-0000-4000-8000-000000000009",
        "nombre": "Visita de nutrición a la finca",
        "descripcion": "Evaluación del manejo alimenticio en sitio.",
        "precio": 190000,
        "unidad": "visita"
      }
    ],
    "disponibilidad": {
      "dias": ["lun", "mar", "mie", "jue", "vie"],
      "horaInicio": "08:00",
      "horaFin": "17:00",
      "recibeConsultas": true,
      "modalidades": ["visita", "virtual"]
    }
  }
]
```

**Con sesión válida** (cualquier rol) los dos campos de contacto vienen llenos; todo lo demás es idéntico:

```json
{ "telefono": "+57 315 555 0401", "email": "camila@demo.zuagroo.test" }
```

(En el segundo elemento del arreglo anterior; igual para todos.)

**Sin resultados:** `200 []`.

**Estados:** 200 · 400 `VALIDACION_FALLIDA` · 429. Nunca 401/403/404.

**Frente al cliente actual:** el filtro por municipio de `directorio.ts` compara `municipioNombre` (solo el base, por nombre). Recomendado: filtrar por `municipioId` y `municipiosAtencionIds` (mismo criterio que el servidor) y armar el desplegable con `municipioId`/`municipioNombre` y los pares `municipiosAtencionIds[i]`/`municipiosAtencion[i]` (rotular «Municipio (Departamento)» si hay homónimos).

---

### E2 · `GET /profesionales/mi-perfil` · Ficha propia

**Acceso:** `@Roles('profesional')` + comprobación en BD (§3.1). Sin parámetros.

**Comportamiento:**

- Si el usuario tiene el rol y no tiene ficha, la crea vacía en la misma petición (idempotente, a prueba de carreras: `INSERT … ON CONFLICT (usuario_id) DO NOTHING` y luego se lee). Es la única escritura de un `GET`; devuelve 200, no 201.
- Devuelve **siempre** la ficha propia aunque no esté publicada, esté incompleta o desactivada.

**Ficha vacía recién creada** (valores por defecto exactos; `municipioId` y `telefono` salen de la cuenta; `nombre`/`email` de la cuenta):

```json
{
  "id": "00000000-0000-4000-8000-000000000010",
  "usuarioId": "00000000-0000-4000-8000-000000000011",
  "nombre": "Jhon Fredy Ortiz",
  "titulo": "",
  "especialidad": null,
  "enfoques": [],
  "descripcion": "",
  "experienciaAnios": 0,
  "municipioId": "00000000-0000-4000-8000-000000000012",
  "municipioNombre": "Bucaramanga",
  "departamentoNombre": "Santander",
  "municipiosAtencion": [],
  "municipiosAtencionIds": [],
  "calificacion": 0,
  "numCalificaciones": 0,
  "tarifaConsulta": 0,
  "telefono": "+57 313 555 0203",
  "email": "jhon@demo.zuagroo.test",
  "verificado": false,
  "servicios": [],
  "disponibilidad": {
    "dias": [],
    "horaInicio": "08:00",
    "horaFin": "17:00",
    "recibeConsultas": true,
    "modalidades": ["visita", "virtual"]
  },
  "estadoFicha": "incompleta",
  "contactosMes": 0,
  "contactosPorCanal": { "telefono": 0, "correo": 0, "whatsapp": 0 },
  "actualizadoEn": "2026-11-05T21:57:03.412-05:00"
}
```

**Ficha publicada** (Camila, tras verificación):

```json
{
  "id": "00000000-0000-4000-8000-000000000004",
  "usuarioId": "00000000-0000-4000-8000-000000000013",
  "nombre": "Camila Arboleda",
  "titulo": "Zootecnista",
  "especialidad": "zootecnia",
  "enfoques": ["Nutrición animal", "Aves de postura", "Formulación de dietas"],
  "descripcion": "Ayudo a granjas avícolas y ganaderas a bajar el costo de alimentación sin perder producción. Formulo dietas y acompaño el arranque de lotes de ponedoras.",
  "experienciaAnios": 9,
  "municipioId": "00000000-0000-4000-8000-000000000005",
  "municipioNombre": "Rionegro",
  "departamentoNombre": "Antioquia",
  "municipiosAtencion": ["La Ceja", "Marinilla", "Rionegro"],
  "municipiosAtencionIds": [
    "00000000-0000-4000-8000-000000000006",
    "00000000-0000-4000-8000-000000000007",
    "00000000-0000-4000-8000-000000000005"
  ],
  "calificacion": 0,
  "numCalificaciones": 0,
  "tarifaConsulta": 90000,
  "telefono": "+57 315 555 0401",
  "email": "camila@demo.zuagroo.test",
  "verificado": true,
  "servicios": [
    {
      "id": "00000000-0000-4000-8000-000000000008",
      "nombre": "Formulación de raciones",
      "descripcion": "Dieta balanceada por etapa productiva.",
      "precio": 110000,
      "unidad": "proyecto"
    },
    {
      "id": "00000000-0000-4000-8000-000000000009",
      "nombre": "Visita de nutrición a la finca",
      "descripcion": "Evaluación del manejo alimenticio en sitio.",
      "precio": 190000,
      "unidad": "visita"
    }
  ],
  "disponibilidad": {
    "dias": ["lun", "mar", "mie", "jue", "vie"],
    "horaInicio": "08:00",
    "horaFin": "17:00",
    "recibeConsultas": true,
    "modalidades": ["visita", "virtual"]
  },
  "estadoFicha": "publicada",
  "contactosMes": 5,
  "contactosPorCanal": { "telefono": 3, "correo": 1, "whatsapp": 1 },
  "actualizadoEn": "2026-11-03T10:12:44.087-05:00"
}
```

**Cómo se ve cada estado para el dueño** (textos sugeridos para el front):

| `estadoFicha` | Aviso |
|---|---|
| `incompleta` | «Completa tu ficha. Cuando la guardes con todos los datos, Zu-Agroo la revisará.» |
| `en_revision` | «Tu ficha está en revisión. Aparecerá en el directorio cuando Zu-Agroo la verifique.» |
| `publicada` | «Tu ficha es pública en el directorio.» |
| `desactivada` | «Tu ficha está desactivada y no se muestra en el directorio. Escribe a soporte de Zu-Agroo.» |

**Estados:** 200 · 401 `NO_AUTENTICADO`/`SESION_EXPIRADA` · 403 `SIN_PERMISO` (comprador, vendedor, admin, transportador, o sin rol vigente en BD) · 403 `USUARIO_INACTIVO` · 429.

---

### E3 · `PUT /profesionales/mi-perfil` · Guardar la ficha propia

**Acceso:** igual que E2 (y crea la ficha vacía si falta antes de guardar). **Semántica:** reemplazo total de los campos editables, idempotente. **Respuesta:** la ficha **re-leída de la BD después de la transacción** (200, mismo cuerpo que E2); el front debe repoblar el formulario y la vista previa con esa respuesta (ids definitivos de **todos** los servicios activos, en el orden enviado; `municipioNombre`, `departamentoNombre`, `municipiosAtencion`, `estadoFicha`).

**Cuerpo (`CambiosPerfilProfesional`, todos los campos obligatorios):**

```json
{
  "titulo": "Zootecnista",
  "especialidad": "zootecnia",
  "enfoques": ["Nutrición animal", "Aves de postura", "Formulación de dietas"],
  "descripcion": "Ayudo a granjas avícolas y ganaderas a bajar el costo de alimentación sin perder producción. Formulo dietas y acompaño el arranque de lotes de ponedoras.",
  "experienciaAnios": 9,
  "municipioId": "00000000-0000-4000-8000-000000000005",
  "municipiosAtencionIds": [
    "00000000-0000-4000-8000-000000000005",
    "00000000-0000-4000-8000-000000000007",
    "00000000-0000-4000-8000-000000000006"
  ],
  "tarifaConsulta": 90000,
  "telefono": "+57 315 555 0401",
  "servicios": [
    {
      "id": "00000000-0000-4000-8000-000000000008",
      "nombre": "Formulación de raciones",
      "descripcion": "Dieta balanceada por etapa productiva.",
      "precio": 110000,
      "unidad": "proyecto"
    },
    {
      "id": "00000000-0000-4000-8000-000000000009",
      "nombre": "Visita de nutrición a la finca",
      "descripcion": "Evaluación del manejo alimenticio en sitio.",
      "precio": 190000,
      "unidad": "visita"
    },
    {
      "id": "00000000-0000-4000-8000-000000000014",
      "nombre": "Acompañamiento mensual",
      "descripcion": "Seguimiento de postura, consumo y costos con informe cada mes.",
      "precio": 600000,
      "unidad": "mes"
    }
  ],
  "disponibilidad": {
    "dias": ["lun", "mar", "mie", "jue", "vie"],
    "horaInicio": "08:00",
    "horaFin": "17:00",
    "recibeConsultas": true,
    "modalidades": ["visita", "virtual"]
  }
}
```

**Validaciones y límites.** La validación es de **dos capas**. El DTO (class-validator con el `ValidationPipe` global; `@ValidateNested` + `@Type` para los anidados; cada campo lleva al menos un decorador porque `whitelist: true` descarta en silencio lo que no tiene ninguno) solo garantiza la **forma**: tipos, vocabularios cerrados y topes de tamaño que protegen al servidor. Las reglas de la tabla, con sus mensajes y las claves `campo.N` de los elementos de arreglo (`enfoques.N`, `municipiosAtencionIds.N`, `servicios.N.*`), las produce `validarFicha` en el dominio: los decoradores `each: true` de class-validator **no** generan claves `campo.N` (dan un único error en el campo padre, a veces con el mensaje por defecto en inglés). Si el DTO falla, se responde ese 400 y el dominio no corre. Todos los números llegan como `number` JSON (un `"90000"` string falla `@IsInt`).

| Campo | Regla | Clave en `detalles` y mensaje sugerido |
|---|---|---|
| `titulo` | texto, recortado, 3 a 60 caracteres | `titulo`: «Obligatorio» / «Mínimo 3 caracteres» / «Máximo 60 caracteres» |
| `especialidad` | uno de los 6 códigos | `especialidad`: «Elige una especialidad» |
| `enfoques` | arreglo de 0 a 6; cada uno recortado de 2 a 40 caracteres; se descartan vacíos y repetidos (sin distinguir mayúsculas, conserva el primero y el orden) | `enfoques`: «Máximo 6 áreas»; `enfoques.N`: «Entre 2 y 40 caracteres» |
| `descripcion` | texto recortado de 20 a 400 | `descripcion`: «Escribe al menos 20 caracteres» / «Máximo 400 caracteres» |
| `experienciaAnios` | entero 0 a 60 | `experienciaAnios`: «Debe ser un número entero entre 0 y 60» |
| `municipioId` | UUID existente en el catálogo | `municipioId`: «Elige un municipio» / «Ese municipio no existe» |
| `municipiosAtencionIds` | arreglo de 0 a 20 UUID; repetidos se descartan en silencio; todos deben existir | `municipiosAtencionIds`: «Máximo 20 municipios»; `municipiosAtencionIds.N`: «Ese municipio no existe» (también cuando el elemento no es un UUID válido) |
| `tarifaConsulta` | entero 0 a 5.000.000 | `tarifaConsulta`: «Debe ser un valor en pesos entre 0 y 5.000.000» |
| `telefono` | recortado; `^\+?[\d\s()-]{7,20}$` y entre 7 y 15 dígitos | `telefono`: «Escribe un teléfono válido, por ejemplo +57 315 555 0401» |
| `servicios` | arreglo de 0 a 20 | `servicios`: «Máximo 20 servicios» |
| `servicios[].id` | opcional; UUID; sin repetir dentro del cuerpo; no puede pertenecer a otro profesional | `servicios.N.id`: «Identificador no válido» (mismo mensaje para repetido, ajeno y mal formado) |
| `servicios[].nombre` | recortado de 2 a 60 | `servicios.N.nombre` |
| `servicios[].descripcion` | recortado, 0 a 160 (puede ser `""`) | `servicios.N.descripcion` |
| `servicios[].precio` | entero 0 a 50.000.000 | `servicios.N.precio` |
| `servicios[].unidad` | una de las 5 unidades | `servicios.N.unidad` |
| `disponibilidad.dias` | arreglo de 1 a 7 códigos de día, sin repetir | `disponibilidad.dias`: «Elige al menos un día» |
| `disponibilidad.horaInicio` / `horaFin` | `HH:MM` válido | `disponibilidad.horaInicio` / `.horaFin`: «Usa el formato HH:MM» |
| `disponibilidad.horaFin` | estrictamente mayor que `horaInicio` | `disponibilidad.horaFin`: «Debe ser posterior a la hora de inicio» |
| `disponibilidad.recibeConsultas` | booleano | `disponibilidad.recibeConsultas` |
| `disponibilidad.modalidades` | arreglo de 1 a 2 de `visita`/`virtual`, sin repetir | `disponibilidad.modalidades`: «Elige al menos una modalidad» |

Reglas de negocio adicionales (en `domain/`, puras, con prueba):

1. **Municipio de atención por defecto.** Si `modalidades` incluye `visita` y `municipiosAtencionIds` quedó vacío, el back guarda `[municipioId]`. El municipio base NO se agrega en otros casos.
2. **Servicios y ids** (D5): id presente y propio, activo o dado de baja → se actualiza y se reactiva; id presente y que no existe en ningún profesional → se inserta **con ese id**; id ausente → el back genera uno; los servicios activos que no llegan → `activo = false`. El orden del arreglo recibido es el orden que luego se devuelve (columna `orden`). Se comprueba la pertenencia **dentro de la transacción**, con la fila de la ficha bloqueada (`SELECT … FOR UPDATE`), antes de escribir: si algún id es ajeno, se aborta todo con 400 y no se modifica nada.
3. **Campos ignorados** aunque se envíen (no tienen decorador, o el servicio no los lee): `id`, `usuarioId`, `nombre`, `email`, `verificado`, `activo`, `calificacion`, `numCalificaciones`, `estadoFicha`, `contactosMes`, `contactosPorCanal`, `actualizadoEn`, `municipioNombre`, `departamentoNombre`, `municipiosAtencion`, `vistasMes`. Una prueba e2e confirma que no cambian `verificado` ni `activo`.
4. **Efecto sobre el estado.** Un `PUT` válido deja `ficha_completa = true` (toda ficha que pasa esta validación es completa). Ficha `incompleta` → `en_revision`. Una ficha `publicada` **sigue publicada** tras editar (D6 y pregunta abierta Q1). Una `desactivada` se puede editar y sigue desactivada.
5. **Atomicidad.** Todo en una transacción; si algo falla no cambia nada.
6. `actualizadoEn` avanza en cada `PUT` exitoso. No hay control de concurrencia optimista (última escritura gana); fuera de alcance.

**Respuesta 200:** la ficha completa (mismo esquema que E2), p. ej. para el cuerpo de arriba si la ficha estaba `incompleta`: `estadoFicha: "en_revision"`, `verificado: false`, y `servicios` con los 3 ids (los dos existentes conservados y `5b2f1d0e-…` tal como lo mandó el cliente).

**Error 400 de ejemplo:**

```json
{
  "codigo": "VALIDACION_FALLIDA",
  "mensaje": "Revisa los datos enviados.",
  "detalles": {
    "titulo": "Obligatorio",
    "servicios.1.precio": "Debe ser un número entero",
    "disponibilidad.horaFin": "Debe ser posterior a la hora de inicio",
    "municipiosAtencionIds.2": "Ese municipio no existe"
  }
}
```

**Estados:** 200 · 400 `VALIDACION_FALLIDA` (incluye ids de servicio ajenos y municipios inexistentes) · 401 · 403 `SIN_PERMISO`/`USUARIO_INACTIVO` · 413 · 429. No hay 404 ni 409.

---

### E4 · `POST /profesionales/:id/contactos` · Registrar un contacto

**Acceso:** cualquier usuario con sesión (sin `@Roles`). Se llama **al pulsar un canal** (teléfono, correo o WhatsApp) en el modal de contacto, antes de abrir `tel:`/`mailto:`/`wa.me`. Es «dispara y olvida»: el front **no** debe bloquear ni retrasar el enlace por esta llamada y debe ignorar sus errores (sin toast), salvo para depuración.

**Ruta:** `:id` = `profesionales.id` (el `id` que trae E1). Si no es un UUID válido → `404 PROFESIONAL_NO_ENCONTRADO` (patrón de `UsuariosAdminService`).

**Cuerpo:**

```json
{ "canal": "whatsapp" }
```

| Campo | Regla | Clave en `detalles` |
|---|---|---|
| `canal` | obligatorio; `telefono`, `correo` o `whatsapp` | `canal`: «Valor no permitido» |

**Reglas, en este orden:**

0. Si el usuario de la sesión está desactivado en BD → `403 USUARIO_INACTIVO` (el JWT puede seguir vigente hasta 15 min).
1. La ficha debe estar **publicada hoy** (las 5 condiciones de E1); si no, `404 PROFESIONAL_NO_ENCONTRADO` (no se distingue «no existe» de «no publicada»).
2. Si la ficha es del propio usuario → `409 CONTACTO_PROPIO`.
3. Si `disponibilidad.recibeConsultas = false` → `409 NO_RECIBE_CONSULTAS`.
4. **Deduplicación transparente:** si el mismo usuario ya registró el mismo canal para el mismo profesional en la última hora, no se inserta otro evento. La respuesta es igual (204): el cliente no necesita saberlo. La comprobación y la inserción son atómicas (el back serializa por profesional, usuario y canal): cinco clics simultáneos registran un solo evento.
5. Se inserta el evento `{ profesional_id, usuario_id, canal, created_at = now() }`. No se guarda IP ni el cuerpo del mensaje.

La validación del cuerpo (`canal`) corre antes que todas estas reglas (el `ValidationPipe` global).

**Respuesta:** `204 No Content`, sin cuerpo (en el front, `Observable<void>`).

**Estados:** 204 · 400 `VALIDACION_FALLIDA` · 401 · 403 `USUARIO_INACTIVO` · 404 `PROFESIONAL_NO_ENCONTRADO` · 409 `CONTACTO_PROPIO` | `NO_RECIBE_CONSULTAS` · 429 (límite propio de 30 peticiones por minuto y por IP, §3.4).

**Quién cuenta:** cualquier rol con sesión, incluido el admin. La actividad que ve el dueño (`contactosMes`) cuenta los eventos de los últimos 30 días corridos (`created_at >= now() - interval '30 days'`).

---

### E5 · `GET /admin/profesionales` · Fichas para moderar

**Acceso:** `@Roles('admin')`, dentro de `AdminController`. Lista las fichas cuyo usuario **tiene hoy** el rol `profesional` (las fichas «huérfanas» de quien perdió el rol no se listan).

**Query (`FiltroAdminProfesionalesDto extends PaginacionDto`, `@PorPaginaMax(500)`, `perPage` por defecto 50, como `/admin/usuarios`):**

| Parámetro | Tipo | Efecto |
|---|---|---|
| `estado` | uno de `incompleta`, `en_revision`, `publicada`, `desactivada` | Estado derivado (§7) |
| `verificado` | `true`/`false` (`@BooleanoQuery()`) | Indicador de verificación |
| `activo` | `true`/`false` | Interruptor del admin (`profesionales.activo`) |
| `q` | texto, máx. 100 | Sin tildes sobre nombre, correo, teléfono, título, municipio base, departamento y nombre de especialidad |
| `page`, `perPage` | enteros | Paginación estándar |

Combinación con AND. **Orden:** `en_revision` primero, luego `incompleta`, `publicada`, `desactivada`; dentro de cada grupo, `actualizadoEn DESC`, `id`. La pantalla, como `usuarios` y `aliados`, puede pedir `perPage: 500` y filtrar por pestañas en el cliente.

**Respuesta 200:**

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000015",
      "usuarioId": "00000000-0000-4000-8000-000000000016",
      "nombre": "Luisa Fernanda Prada",
      "titulo": "Médica veterinaria",
      "especialidad": "veterinaria",
      "enfoques": ["Avicultura"],
      "descripcion": "Planes sanitarios y vacunación en granjas avícolas.",
      "experienciaAnios": 6,
      "municipioId": "00000000-0000-4000-8000-000000000012",
      "municipioNombre": "Bucaramanga",
      "departamentoNombre": "Santander",
      "municipiosAtencion": ["Bucaramanga", "San Gil"],
      "municipiosAtencionIds": [
        "00000000-0000-4000-8000-000000000012",
        "00000000-0000-4000-8000-000000000017"
      ],
      "calificacion": 0,
      "numCalificaciones": 0,
      "tarifaConsulta": 80000,
      "telefono": "+57 316 555 0410",
      "email": "luisa@demo.zuagroo.test",
      "verificado": false,
      "servicios": [
        {
          "id": "00000000-0000-4000-8000-000000000018",
          "nombre": "Plan sanitario y de vacunación",
          "descripcion": "Calendario de vacunación y bioseguridad.",
          "precio": 130000,
          "unidad": "proyecto"
        }
      ],
      "disponibilidad": {
        "dias": ["lun", "mar", "mie", "jue", "vie"],
        "horaInicio": "08:00",
        "horaFin": "17:00",
        "recibeConsultas": true,
        "modalidades": ["visita", "virtual"]
      },
      "estadoFicha": "en_revision",
      "fichaCompleta": true,
      "activo": true,
      "usuarioActivo": true,
      "visibleEnDirectorio": false,
      "verificadoEn": null,
      "contactosMes": 0,
      "creadoEn": "2026-01-20T09:00:00-05:00",
      "actualizadoEn": "2026-11-04T16:20:11.350-05:00"
    }
  ],
  "meta": { "page": 1, "perPage": 50, "total": 1, "totalPages": 1 }
}
```

`visibleEnDirectorio` = `activo` ∧ `verificado` ∧ `fichaCompleta` ∧ `especialidad ≠ null` ∧ `usuarioActivo`. El admin ve el contenido completo para decidir (descripción, servicios, disponibilidad, contacto).

**Estados:** 200 · 400 `VALIDACION_FALLIDA` · 401 · 403 `SIN_PERMISO`.

---

### E6 · `PATCH /admin/profesionales/:id` · Verificar, quitar verificación, activar, desactivar

**Acceso:** `@Roles('admin')`. `:id` = `profesionales.id`; no-UUID o inexistente o sin rol vigente → `404 PROFESIONAL_NO_ENCONTRADO`.

**Cuerpo (al menos un campo; mismo estilo que `PATCH /admin/usuarios/:id`):**

```json
{ "verificado": true }
```

```json
{ "verificado": false, "activo": true }
```

| Campo | Tipo | Efecto |
|---|---|---|
| `verificado` | boolean | `true`: marca verificada y fija `verificado_en = now()`. `false`: quita la verificación y `verificado_en = NULL` |
| `activo` | boolean | `false`: desactiva (sale del directorio, no se borra nada). `true`: reactiva |

Reglas:

1. Cuerpo sin ninguno de los dos campos (o con ellos en `null`, que cuenta como ausente) → `400 SIN_CAMBIOS` (`ErroresAdmin.sinCambios`). Tipos incorrectos → `400 VALIDACION_FALLIDA`.
2. Poner un valor igual al actual es válido (idempotente, 200, no cambia `verificado_en`).
3. `verificado: true` sobre una ficha con `fichaCompleta = false` → `409 FICHA_INCOMPLETA` con `detalles` por campo faltante, p. ej. `{ "titulo": "Falta el título", "especialidad": "Falta la especialidad", "descripcion": "Falta la descripción", "disponibilidad.dias": "Falta elegir los días" }` (claves posibles: `titulo`, `especialidad`, `descripcion`, `telefono`, `disponibilidad.dias`, `disponibilidad.modalidades`, `disponibilidad.horaFin` cuando la hora de cierre no es posterior a la de apertura, y `ficha` solo si la bandera `ficha_completa` está en `false` con los datos completos —caso imposible por la API—; el front muestra cualquier clave desconocida como texto genérico).
4. `verificado` y `activo` son independientes: se puede verificar una ficha desactivada (queda `desactivada` hasta reactivar) y desactivar una verificada.
5. Si llegan los dos campos, se aplican juntos o ninguno (una transacción con la fila bloqueada). Verificación de completitud antes de escribir.
6. Respuesta: la ficha **re-leída** como `ProfesionalAdmin` (mismo esquema que un elemento de E5).

Ejemplo de respuesta tras `{ "verificado": true }` sobre la ficha de E5: el mismo objeto con `"verificado": true`, `"estadoFicha": "publicada"`, `"visibleEnDirectorio": true`, `"verificadoEn": "2026-11-05T22:03:18.201-05:00"` y `actualizadoEn` nuevo.

**Estados:** 200 · 400 `SIN_CAMBIOS`/`VALIDACION_FALLIDA` · 401 · 403 · 404 `PROFESIONAL_NO_ENCONTRADO` · 409 `FICHA_INCOMPLETA`.

Sin motivo de desactivación en 2A (decisión de simplicidad; ver §14).

---

### E7 · `GET /admin/resumen` · Contador «por verificar»

Se agrega **un solo campo**: `atencion.profesionalesPorVerificar: number` (entero ≥ 0). Definición: fichas en estado `en_revision` (`activo` ∧ ¬`verificado` ∧ `fichaCompleta`) cuyo usuario está activo y tiene hoy el rol `profesional`. No cuenta las incompletas (el admin no puede actuar sobre ellas) ni las desactivadas.

Fragmento de la respuesta (el resto de `ResumenAdmin` no cambia):

```json
{
  "atencion": {
    "aliadosPorAprobar": 1,
    "profesionalesPorVerificar": 2,
    "reclamacionesAbiertas": 1,
    "comisionesPorLiquidar": { "cantidad": 2, "valor": 85920 },
    "liquidacionesPorPagar": 1
  }
}
```

Cambios obligatorios por consecuencia:

- Back: `ResumenAdminAtencionDto`, `ReportesAdminService.resumen()` (nueva consulta en `ReportesAdminRepository`) y la prueba `test/admin.e2e-spec.ts`, bloque «lo que requiere atención» (usa `toEqual` exacto: agregar `profesionalesPorVerificar: 0`, que es el valor en la base pequeña).
- Front: `core/models/admin.ts`, `mocks/admin-agregaciones.ts` (modo mockup) y su spec, y `features/admin/panel/panel.ts`: un cuarto ítem de atención «Profesionales por verificar» (icono sugerido `Stethoscope`) con enlace a `/admin/profesionales`.
- Un cliente viejo ignora el campo nuevo (compatible hacia atrás).

---

### E8 · `PATCH /admin/usuarios/:id` · Efectos sobre la ficha

El cuerpo y la respuesta (`UsuarioAdmin`) **no cambian**. Cambian los efectos dentro de la misma transacción de `UsuariosAdminService.actualizar` (hoy solo hace `reemplazarRol`; `problemaDelCambio` no cambia):

| Situación | Efecto |
|---|---|
| El rol resultante es `profesional` (venga de otro rol, o ya lo fuera) | Se **asegura** la ficha: si no existe, se crea vacía con `activo = true`, `verificado = false`, `ficha_completa = false`, `municipio_id = usuarios.municipio_id`, `telefono = usuarios.telefono` (puede ser `''`), `titulo = ''`, `descripcion = ''`, `especialidad_codigo = NULL`, disponibilidad por defecto de E2. Si ya existe (profesional que vuelve), **no se toca nada**. Idempotente (`ON CONFLICT (usuario_id) DO NOTHING`) |
| El usuario era `profesional` y el nuevo rol es otro | La ficha **no se borra** (se conservan datos, servicios y eventos) pero se **quita la verificación** (`verificado = false`, `verificado_en = NULL`). Desaparece del directorio al instante porque E1 exige el rol vigente. Si el rol vuelve, recupera sus datos y debe verificarse de nuevo |
| `activo: false` sobre un profesional | No toca la ficha. Sale del directorio porque E1 exige `usuarios.activo` |
| El cambio de rol no ocurre (mismo rol, o solo `activo`) | Sin efecto sobre la ficha, salvo la regla de «asegurar» cuando el rol ya es `profesional` y la ficha faltaba |

Un solo rol por usuario: `reemplazarRol` borra los roles previos y deja uno (sigue vigente la regla `NO_A_SI_MISMO`). La prueba existente `admin.e2e-spec.ts` («cambia el rol de otro usuario», jhon → `profesional` → `comprador`) debe seguir pasando; ahora además deja una ficha huérfana y no verificada de jhon en esa base.

---

## 7. Ciclo de vida y estado de la ficha

Estado derivado (SQL y TypeScript idénticos; ver Anexo A.3):

```
si NO activo            -> desactivada
si verificado           -> publicada
si fichaCompleta        -> en_revision
si no                   -> incompleta
```

Invariantes (los garantiza la base de datos con un **trigger `BEFORE UPDATE`** creado al final de la migración 0003, después del relleno; **no** son `CHECK` de tabla porque la migración 0100, congelada, inserta filas con `verificado = true` y `ficha_completa` en su `DEFAULT false`, y un `CHECK` abortaría `migration:run` en toda base nueva con datos de demostración):

- I1. `verificado ⇒ ficha_completa`.
- I2. `ficha_completa ⇒ btrim(titulo) <> '' ∧ especialidad_codigo IS NOT NULL ∧ btrim(telefono) <> '' ∧ btrim(descripcion) <> '' ∧ cardinality(dias_atencion) ≥ 1 ∧ cardinality(modalidades) ≥ 1 ∧ hora_fin > hora_inicio`. **Es la única definición de completitud**: el trigger, el relleno de las migraciones y `faltantesDeFicha` (back) usan exactamente estas condiciones.
- I3. `publicada ∧ usuario activo ∧ rol vigente ⇒ telefono y email no vacíos` (se deduce de I1, I2 y de que el correo de la cuenta nunca es vacío).
- I4. A lo sumo 20 servicios activos (lo valida `validarFicha`) y 6 enfoques por ficha (también `CHECK`).

El trigger solo cubre `UPDATE`: la API únicamente inserta fichas vacías y todo lo demás es `UPDATE`. Un `INSERT` por SQL directo con `verificado = true` no se revisa; por eso E1 exige además `ficha_completa AND especialidad_codigo IS NOT NULL` (cinturón y tirantes). Si el trigger llegara a dispararse, el filtro global de excepciones lo traduce a `400 DATOS_INVALIDOS` (SQLSTATE 23514); la API valida antes y no debería llegar ahí. Los `CHECK` que la 0100 no puede violar (rangos, vocabularios, `verificado_en` coherente) sí son `CHECK`.


Transiciones:

| Evento | Quién | Efecto en banderas | Estado resultante |
|---|---|---|---|
| Se asigna el rol `profesional` (E8) | admin | crea ficha vacía | `incompleta` |
| Primer `GET mi-perfil` con rol y sin ficha (red de seguridad) | profesional | crea ficha vacía | `incompleta` |
| `PUT mi-perfil` válido (E3) | profesional | `ficha_completa = true` | `en_revision` |
| `PATCH {verificado:true}` (E6) | admin | `verificado = true`, `verificado_en = now()` | `publicada` |
| `PUT mi-perfil` sobre ficha publicada | profesional | sin cambio de banderas | `publicada` |
| `PATCH {verificado:false}` | admin | `verificado = false` | `en_revision` |
| `PATCH {activo:false}` | admin | `activo = false` | `desactivada` |
| `PATCH {activo:true}` | admin | `activo = true` | según banderas |
| Se cambia el rol del profesional a otro (E8) | admin | `verificado = false` | (ya no es profesional) |

No hay notificaciones: el admin se entera por el contador (E7) y el profesional al abrir su panel.

---

## 8. Matriz de visibilidad

| Dato | Visitante (sin token o vencido) | Cualquier usuario con sesión | Dueño (E2/E3) | Admin (E5/E6) |
|---|---|---|---|---|
| Ficha no publicada (incompleta, en revisión, desactivada, no verificada) | No | No | Sí, la propia | Sí, todas con rol vigente |
| Datos públicos (nombre, título, especialidad, enfoques, descripción, experiencia, municipios, tarifa, servicios, disponibilidad, calificación) | Sí | Sí | Sí | Sí |
| `telefono` | `null` | Sí | Sí | Sí |
| `email` (correo de la cuenta) | `null` | Sí | Sí | Sí |
| `usuarioId` | No | No | Sí | Sí |
| `estadoFicha`, `actualizadoEn` | No | No | Sí | Sí |
| `contactosMes`, `contactosPorCanal` | No | No | Sí | Solo `contactosMes` |
| `fichaCompleta`, `activo`, `usuarioActivo`, `visibleEnDirectorio`, `verificadoEn`, `creadoEn` | No | No | No | Sí |
| Quién contactó (los eventos guardan `usuario_id`; 2A no lo expone) | No | No | No | No |

---

## 9. Lo que el contrato exige al esquema (migraciones) y SQL de referencia

Aquí están las **reglas y los nombres definitivos** del esquema. El SQL completo de las migraciones está en el anexo `SPEC-BACK.md` §2 (verificado contra PostgreSQL); el SQL de consulta de referencia, abajo (Anexo A). Si el SQL de un anexo y esta sección difieren, gana esta sección.

### 9.1 Reglas del esquema

1. **Aditivo y compatible con la 0100 congelada.** La migración `0100_datos_demo` inserta `profesionales` y `servicios` con lista explícita de columnas (`id, usuario_id, especialidad, descripcion, municipio_id, verificado, created_at, updated_at` en `profesionales`) y, en una base nueva, corre **después** de la 0003 (el migrador ordena por nombre de archivo: 0001, 0002, 0003, 0100, 0101). Por eso toda columna nueva es `NULL` o lleva `DEFAULT`, y ningún `CHECK` ni trigger de `INSERT` puede rechazar esas filas. Condición de aceptación: un `INSERT` con solo esas 8 columnas es aceptado por la 0003.
2. **Invariantes por trigger `BEFORE UPDATE`** (§7), creado al final de la 0003, después del relleno.
3. **`profesionales.especialidad`** (texto libre histórico de la 0001, `NOT NULL` sin default) recibe `DEFAULT ''`: sin eso el `INSERT` de la ficha vacía (Anexo A.5) fallaría. La API no lee ni escribe esa columna.
4. **Convención de fechas:** la fecha de creación se llama `created_at` en todas las tablas. Las tablas nuevas **no** llevan `updated_at` ni trigger `set_updated_at` (una es de unión y la otra un registro de eventos inmutable; `profesionales` y `servicios` ya tienen el trigger desde la 0001).
5. **No se modifica** el `.up.sql` de `0001`, `0002` ni `0100`. La huella del migrador es solo la del `.up.sql`; editar un `.down.sql` no la cambia. Una prueba unitaria guarda el sha256 de esos tres `.up.sql`.

### 9.2 Tablas y columnas

`profesionales` (columnas nuevas): `titulo text NOT NULL DEFAULT ''`, `especialidad_codigo text NULL` con `CHECK` de los 6 códigos, `enfoques text[] NOT NULL DEFAULT '{}'` (≤ 6), `experiencia_anios smallint NOT NULL DEFAULT 0` (0 a 60), `tarifa_consulta numeric(14,2) NOT NULL DEFAULT 0` (0 a 5.000.000), `telefono text NOT NULL DEFAULT ''`, `dias_atencion text[] NOT NULL DEFAULT '{}'` (códigos de día), `hora_inicio time NOT NULL DEFAULT '08:00'`, `hora_fin time NOT NULL DEFAULT '17:00'`, `recibe_consultas boolean NOT NULL DEFAULT true`, `modalidades text[] NOT NULL DEFAULT '{visita,virtual}'`, `calificacion numeric(2,1) NOT NULL DEFAULT 0`, `num_calificaciones integer NOT NULL DEFAULT 0`, `activo boolean NOT NULL DEFAULT true`, `verificado_en timestamptz NULL` (con `CHECK (verificado OR verificado_en IS NULL)`), `ficha_completa boolean NOT NULL DEFAULT false`. Índices: `profesionales_municipio_idx (municipio_id)` y `profesionales_publicados_idx (especialidad_codigo) WHERE activo AND verificado AND ficha_completa`.

`servicios` (columnas nuevas): `unidad text NOT NULL DEFAULT 'consulta' CHECK (unidad IN ('consulta','visita','hora','proyecto','mes'))`, `orden smallint NOT NULL DEFAULT 0`; `precio` pasa a `NOT NULL DEFAULT 0` con tope `precio <= 50000000` (el relleno pone `0` a los nulos). `activo` ya existe y pasa a significar «no dado de baja». `servicios.modalidad` (`presencial`/`virtual`) queda como dato histórico, no se expone. Índice parcial `servicios_profesional_activos_idx (profesional_id, orden) WHERE activo`.

`profesional_municipios`: `profesional_id uuid REFERENCES profesionales ON DELETE CASCADE`, `municipio_id uuid REFERENCES municipios`, `created_at timestamptz NOT NULL DEFAULT now()`, `PRIMARY KEY (profesional_id, municipio_id)`, índice por `municipio_id`.

`profesional_contactos`: `id uuid PK DEFAULT gen_random_uuid()`, `profesional_id uuid NOT NULL REFERENCES profesionales ON DELETE CASCADE`, `usuario_id uuid NOT NULL REFERENCES usuarios`, `canal text NOT NULL CHECK (canal IN ('telefono','correo','whatsapp'))`, `created_at timestamptz NOT NULL DEFAULT now()`, índice `(profesional_id, created_at DESC)`. Sin IP ni mensaje.

### 9.3 Migraciones de la entrega

| Archivo | Qué hace | Cuándo corre |
|---|---|---|
| `0003_profesionales_ficha.up/down.sql` | Esquema anterior + **relleno** de las filas existentes + trigger de invariantes | Siempre (también en CI y en las bases de las pruebas e2e, que no tienen fichas) |
| `0101_profesionales_datos_demo.up/down.sql` | El **mismo bloque de relleno** de la 0003 (idempotente: solo toca fichas «heredadas»), aplicado después de la 0100 | Solo con datos de demostración: el nombre cumple `/_datos_demo\./`, así que `INCLUIR_DATOS_DEMO=false` y las bases e2e la omiten. Su `.down` no hace nada |
| `0100_datos_demo.down.sql` | Solo cambia la lista del `TRUNCATE`: agrega `public.profesional_contactos` y `public.profesional_municipios` | `migration:revert` con demo. PostgreSQL rechaza truncar una tabla referenciada por una FK desde una tabla que no está en la misma sentencia, aunque esté vacía: **no es opcional** |

Relleno de una ficha «heredada» (fila de `profesionales` con `titulo = ''`, `especialidad_codigo IS NULL`, `NOT ficha_completa` y texto histórico en `especialidad`): `titulo` = parte anterior a « · » (máx. 60); `enfoques` = `[parte posterior]` (máx. 40); `especialidad_codigo` por la tabla de prioridad de §4.1; `telefono` = `usuarios.telefono`; `dias_atencion = {lun,mar,mie,jue,vie}`; `modalidades` desde los servicios (`presencial → visita`, `virtual → virtual`; sin servicios, ambas); servicios con `unidad` (§4.3) y `orden` secuencial por `created_at, nombre, id`; un municipio de atención (el base) si atiende visitas; `ficha_completa` según I2 (con descripción); `verificado` solo se conserva si la ficha queda completa; `verificado_en = updated_at` anterior para las que siguen verificadas; `calificacion = 0` y `num_calificaciones = 0` (no se inventan cifras).

### 9.4 Dos caminos, un mismo resultado

- **Base ya desplegada** (0001, 0002 y 0100 aplicadas): el arranque aplica la 0003 (esta rellena las 8 fichas) y la 0101 (no encuentra fichas heredadas: no hace nada).
- **Base nueva con demo**: 0001, 0002, 0003 (tablas vacías: nada que rellenar), 0100 (8 fichas con las columnas nuevas en su default) y 0101 (las rellena).
- **Resultado esperado en ambos (idéntico fila por fila, salvo marcas de tiempo `updated_at`/`created_at` de las filas tocadas):** 8 fichas: **5 `publicada`** (Camila Arboleda, Natalia Pardo Rivera, Marcela Oviedo Gaitán, Julio César Rivas Peña, Diana Paola Mora Cárdenas) y **3 `en_revision`** (Andrés Felipe Cano Ruiz, Esteban Salcedo Pinto, Lucía Hurtado Bernal); 16 servicios con unidad y orden; 8 filas en `profesional_municipios`; ningún contacto; `GET /profesionales` anónimo devuelve 5 fichas y `GET /admin/resumen` da `atencion.profesionalesPorVerificar = 3`.
- Base sin demo (`INCLUIR_DATOS_DEMO=false`): solo 0001, 0002 y 0003; cero fichas (el admin las crea al asignar el rol). Las bases de las pruebas e2e se migran **sin** 0100 ni 0101 y cada prueba inserta sus fichas.

### 9.5 Reversión

`migration:revert` revierte la **versión más alta registrada** (no la última aplicada en el tiempo): con demo, el primer revert deshace la 0101 (no-op), el segundo la 0100 (**vacía todos los datos de negocio**) y el tercero la 0003. Con `INCLUIR_DATOS_DEMO=false` pero la 0100/0101 ya registradas, el revert falla («está registrada pero no existe en el disco»): hay que quitar la variable. En producción **no** se usa `migration:revert`: el rollback es redesplegar la imagen anterior (las migraciones son aditivas y el código viejo las ignora) o restaurar la copia de seguridad. Regla permanente (prueba unitaria): `0100_datos_demo.down.sql` debe listar **todas** las tablas de negocio que crea cualquier migración de esquema.

`npm run db:sql-demo` **no se ejecuta ni se modifica** en esta entrega: regeneraría la 0100 con las columnas nuevas y cambiaría su huella (las bases ya desplegadas no la reaplicarían). Para cambiar datos de demostración se agrega una migración nueva `NNNN_*_datos_demo.*`.

### 9.6 Parsers de `pg`

Por la lección de `pool.ts` (solo hay parsers de `numeric`, `int8` y `timestamptz`): `text[]` y `uuid[]` llegan como arreglos JS; `time` llega como `HH:MM:SS` (usar `to_char(col, 'HH24:MI')`); no se proyecta ninguna columna `date`.

### Anexo A · SQL de referencia

Es referencia de semántica. El código definitivo (consultas parametrizadas, transacciones, bloqueos) está en `SPEC-BACK.md` §3 y §5.

**A.1 Directorio (E1)** — `$1` = id del usuario de la sesión o `NULL`; `$2` = especialidad o NULL; `$3` = municipio o NULL; `$4` = `escaparLike(q)` o NULL:

```sql
WITH visitante AS (SELECT EXISTS (SELECT 1 FROM usuarios v WHERE v.id = $1::uuid AND v.activo) AS ve)
SELECT p.id, u.nombre, p.titulo, p.especialidad_codigo AS especialidad, p.enfoques, p.descripcion,
       p.experiencia_anios, p.municipio_id, m.nombre AS municipio_nombre, d.nombre AS departamento_nombre,
       p.calificacion, p.num_calificaciones, p.tarifa_consulta,
       CASE WHEN vi.ve THEN p.telefono END AS telefono,
       CASE WHEN vi.ve THEN u.email END AS email,
       p.verificado,
       p.dias_atencion, to_char(p.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(p.hora_fin, 'HH24:MI') AS hora_fin,
       p.recibe_consultas, p.modalidades
  FROM profesionales p
  JOIN usuarios u ON u.id = p.usuario_id
  JOIN municipios m ON m.id = p.municipio_id
  JOIN departamentos d ON d.id = m.departamento_id
 CROSS JOIN visitante vi
 WHERE p.activo AND p.verificado AND p.ficha_completa AND p.especialidad_codigo IS NOT NULL
   AND u.activo
   AND EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                WHERE ur.usuario_id = u.id AND r.codigo = 'profesional')
   AND ($2::text IS NULL OR p.especialidad_codigo = $2)
   AND ($3::uuid IS NULL OR p.municipio_id = $3
        OR EXISTS (SELECT 1 FROM profesional_municipios pm WHERE pm.profesional_id = p.id AND pm.municipio_id = $3))
   AND ($4::text IS NULL OR unaccent(lower(concat_ws(' ', u.nombre, p.titulo, p.descripcion, m.nombre,
          CASE p.especialidad_codigo
            WHEN 'zootecnia' THEN 'Zootecnia' WHEN 'veterinaria' THEN 'Veterinaria' WHEN 'agronomia' THEN 'Agronomía'
            WHEN 'piscicultura' THEN 'Piscicultura' WHEN 'ingenieria_agricola' THEN 'Ingeniería agrícola'
            WHEN 'administracion_agropecuaria' THEN 'Administración agropecuaria' END,
          array_to_string(p.enfoques, ' '))))
        LIKE '%' || unaccent(lower($4)) || '%' ESCAPE '\')
 ORDER BY p.calificacion DESC, p.num_calificaciones DESC, unaccent(lower(u.nombre)), p.id
 LIMIT 300
```

Hijos (dos consultas, no N+1): servicios `WHERE profesional_id = ANY($1::uuid[]) AND activo ORDER BY profesional_id, orden, created_at, id`; municipios de atención `SELECT pm.profesional_id, m.id, m.nombre FROM profesional_municipios pm JOIN municipios m ON m.id = pm.municipio_id WHERE pm.profesional_id = ANY($1::uuid[]) ORDER BY pm.profesional_id, unaccent(lower(m.nombre)), m.id`. El arreglo de salida se arma en TypeScript (`domain/mapeo.ts`); los días se devuelven en orden canónico.

**A.2 Contactos (E4 y actividad):**

```sql
-- inserción con deduplicación de una hora (dentro de una transacción con pg_advisory_xact_lock por profesional+usuario+canal)
INSERT INTO profesional_contactos (profesional_id, usuario_id, canal)
SELECT $1::uuid, $2::uuid, $3
 WHERE NOT EXISTS (
   SELECT 1 FROM profesional_contactos c
    WHERE c.profesional_id = $1::uuid AND c.usuario_id = $2::uuid AND c.canal = $3
      AND c.created_at > now() - interval '1 hour');

-- actividad del último mes (rellenar con 0 los canales ausentes en TypeScript)
SELECT canal, count(*) AS n
  FROM profesional_contactos
 WHERE profesional_id = $1::uuid AND created_at >= now() - interval '30 days'
 GROUP BY canal;
```

**A.3 Estado derivado y contador de E7:**

```sql
CASE WHEN NOT p.activo THEN 'desactivada'
     WHEN p.verificado THEN 'publicada'
     WHEN p.ficha_completa THEN 'en_revision'
     ELSE 'incompleta' END AS estado_ficha

-- ResumenAdmin.atencion.profesionalesPorVerificar
SELECT count(*) AS n
  FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id AND u.activo
 WHERE p.activo AND NOT p.verificado AND p.ficha_completa
   AND EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                WHERE ur.usuario_id = u.id AND r.codigo = 'profesional');
```

**A.4 Guardar servicios (E3), dentro de la transacción y con la ficha bloqueada:**

```sql
-- 0) ficha propia, bloqueada (y creada antes si faltaba)
SELECT p.id FROM profesionales p WHERE p.usuario_id = $1::uuid FOR UPDATE;

-- 1) ids ajenos -> si devuelve filas: ApiError 400 VALIDACION_FALLIDA 'servicios.N.id' (no se escribe nada)
SELECT id FROM servicios WHERE id = ANY($2::uuid[]) AND profesional_id <> $1::uuid;

-- 2) upsert por id (los ids nuevos del cliente se respetan; los ausentes ya vienen con uuid generado en TypeScript)
INSERT INTO servicios (id, profesional_id, nombre, descripcion, precio, unidad, orden, modalidad, activo)
SELECT t.id, $1::uuid, t.nombre, t.descripcion, t.precio, t.unidad, t.orden, $8, true
  FROM unnest($2::uuid[], $3::text[], $4::text[], $5::numeric[], $6::text[], $7::smallint[])
       AS t(id, nombre, descripcion, precio, unidad, orden)
ON CONFLICT (id) DO UPDATE
   SET nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion, precio = EXCLUDED.precio,
       unidad = EXCLUDED.unidad, orden = EXCLUDED.orden, activo = true
 WHERE servicios.profesional_id = EXCLUDED.profesional_id;

-- 3) baja lógica de los que no llegaron
UPDATE servicios SET activo = false
 WHERE profesional_id = $1::uuid AND activo AND id <> ALL($2::uuid[]);
```

`$8` es `'virtual'` si el perfil guardado tiene solo `virtual`, y `'presencial'` si no (la cláusula `DO UPDATE` no modifica `modalidad`).

**A.5 Asegurar la ficha (E2/E3/E8)** — funciona porque la 0003 pone `DEFAULT ''` a `profesionales.especialidad`:

```sql
INSERT INTO profesionales (usuario_id, municipio_id, telefono)
SELECT u.id, u.municipio_id, u.telefono FROM usuarios u WHERE u.id = $1::uuid
ON CONFLICT (usuario_id) DO NOTHING;
```

**A.6 Pérdida de rol (E8):**

```sql
UPDATE profesionales SET verificado = false, verificado_en = NULL
 WHERE usuario_id = $1::uuid AND verificado;
```

---

## 10. Obligaciones del front (lista accionable)

Archivos reales del front (bajo `src/app/` salvo que se indique): `core/models/profesionales.ts` (nuevo; `core/models/maquetas.ts` lo reexporta), `core/models/admin.ts`, `core/api/profesionales.service.ts`, `core/api/admin.service.ts`, `core/http/profesionales.http.ts` (nuevo), `core/http/admin.http.ts`, `core/http/provide-http-api.ts` y su spec, `core/auth/auth.ts`, `core/auth/rutas.ts`, `mocks/provide-mocks.ts`, `app.config.ts`, `mocks/profesionales.mock.ts` (nuevo; sale de `maquetas.mock.ts`), `mocks/admin.mock.ts`, `mocks/admin-agregaciones.ts`, `mocks/mock-db.ts`, `features/profesionales/**`, `features/admin/profesionales/**`, `features/admin/{admin.routes.ts,panel/panel.ts,usuarios/usuarios.ts}`, `core/menu.ts`.

1. **HTTP.** `ProfesionalesHttpService`: `listar(filtro?)` → `GET /profesionales` + `armarParams({ especialidad, municipio, q })` (omite `''` y la pastilla `'todas'`); `miPerfil()`; `guardarMiPerfil(c)` → `PUT /profesionales/mi-perfil`; `registrarContacto(id, canal)` → `POST /profesionales/${seg(id)}/contactos` con `{ canal }`. `AdminHttpService`: `profesionales(filtro?)` → `GET /admin/profesionales`; `actualizarProfesional(id, cambio)` → `PATCH /admin/profesionales/${seg(id)}`. El directorio sigue llamando `listar()` **sin parámetros** y filtra en el navegador (pero por **ids** de municipio, §6 E1).
2. **Cableado de proveedores (obligatorio).** `app.config.ts` hace `[...provideHttpApi(url), ...<maquetas>]` y **el último proveedor gana**: si `ProfesionalesService` sigue enlazado en la función de maquetas, el mock tapa al HTTP aunque el spec de `provideHttpApi` pase. Por eso `provideMocksMaquetas()` se elimina y se reemplaza por `provideMocksTransporte()`, `provideMocksProfesionales()`, `provideMocksAgrogestion()` y `provideMocksMaquetasPendientes()` (= transporte + agrogestión, sin profesionales). Modo API: `provideHttpApi(url)` + `provideMocksMaquetasPendientes()`. Modo mockup: `provideMocks()` enlaza los tres contratos (`provideMocksProfesionales()` incluido). `provideHttpApi` enlaza `ProfesionalesService → ProfesionalesHttpService` (11 contratos). Specs: `provide-http-api.spec.ts` reescrito (11 contratos; «no enlaza las maquetas pendientes»: solo Transporte y Agrogestión lanzan al inyectarse), `app.config.spec.ts` (cableado real de `crearAppConfig` en ambos modos) y `mocks/provide-mocks.spec.ts`.
3. **Sesión sin expulsar al visitante.** `Auth.renovar()` hoy, ante un `refreshToken` rechazado, llama a `salir()` (borra la sesión **y navega a `/`**). En el directorio público eso expulsaría al visitante con sesión caducada. `Auth.renovar(opciones?: { redirigir?: boolean })` (por defecto `true`, comportamiento actual): con `redirigir: false` un refresh rechazado limpia la sesión local **sin navegar**. `ProfesionalesHttpService.listar` usa `renovar({ redirigir: false })`; el reintento por 403 de E2/E3 usa el comportamiento por defecto (son pantallas privadas). Un fallo transitorio de red o de servidor no cierra la sesión (comportamiento actual).
4. **Directorio:** manejar `telefono === null` (modal sin sesión: texto «Inicia sesión para ver el teléfono y el correo», botón al login con `redirect=/profesionales`, sin botón «Llamar»); regla de recuperación por token vencido (§3.1); respaldos de vocabularios (§4.7); no mostrar estrellas ni «(0)» cuando `numCalificaciones === 0` («Aún sin opiniones»); estado vacío del servidor. El login hoy solo respeta `?redirect=` para compradores: una función pura `destinoTrasLogin` lo corrige para rutas públicas de cualquier rol (sin cambio del back).
5. **Contacto:** botones por canal (teléfono, correo, WhatsApp según §4.5). En `(click)` de cada enlace: `registrarContacto(id, canal).subscribe({ error: () => undefined })` sin `preventDefault`, sin toast (`@typescript-eslint/no-empty-function` prohíbe `() => {}`). Se quitan los **tres** callouts «Maqueta ilustrativa» de profesionales (directorio, modal de contacto y perfil), siempre, también en modo mockup: el mock imita el contrato. Los avisos de otras áreas (transporte, agrogestión) no cambian.
6. **Perfil propio:** repoblar formulario y vista previa con la **respuesta** del `PUT` (`cargarFormulario(respuesta)`); no llamar `recargar()` encima de ediciones; mostrar el aviso según `estadoFicha` (§6 E2) y el texto del toast según estado (solo «Los cambios ya se ven en el directorio» si `publicada`); control de multiselección de `municipiosAtencionIds` (máx. 20) con `CatalogoService`; mapear `e.detalles` a los controles por clave (`servicios.N.precio`, `disponibilidad.horaFin`…); validar `horaFin > horaInicio` y los mínimos de §6 E3 en el formulario con la **misma** función que usa el mock; `especialidad` sin valor por defecto y obligatoria (el servidor puede devolver `null`; la vista previa usa un texto de respaldo mientras sea `null`); quitar el tile «Visitas a tu ficha» y sustituirlo por el estado de la ficha y «Contactos en 30 días» por canal; **no generar ids de servicio** (las filas nuevas viajan sin `id`); aviso de privacidad: «Tu teléfono y tu correo solo los ven usuarios con sesión iniciada en Zu-Agroo.»; `track` del `FormArray` de servicios por identidad del grupo, no por `id`.
7. **403 de E2/E3 con rol local `profesional`:** `Auth.renovar()` y reintentar una vez (en `ProfesionalesHttpService`). `SIN_PERFIL`, si llegara, se muestra como estado vacío, no como error.
8. **Admin:** pantalla `/admin/profesionales` (pestañas por `estadoFicha` con contadores calculados en cliente sobre `perPage: 500`, tarjeta con la ficha completa, botones «Verificar» / «Quitar verificación» / «Desactivar» / «Activar» con `ConfirmSvc`, manejo de `409 FICHA_INCOMPLETA` mostrando todos los valores de `detalles` como texto sin depender de la clave), ítem en `MENU_ADMIN`, cuarto ítem de atención en el panel (E7) leyendo `profesionalesPorVerificar ?? 0` (con un back viejo el campo no existe: no pintar `undefined` ni `NaN`) y mensajes del cambio de rol en Usuarios (confirmación). Ante 404/409 recargar la lista.
9. **Despliegue:** el back se despliega primero. Con el front nuevo y el back viejo, las rutas de profesionales responden `404 RECURSO_NO_ENCONTRADO` («No encontramos lo que buscas.») y las pantallas muestran el error con «Reintentar»; no hay respaldo a mocks para este contrato.
10. **Higiene de pruebas:** ningún spec deja `zuagroo:session` en `localStorage` (`afterEach(() => storage.remove(SESSION_KEY))`); los specs que necesitan sesión la escriben **antes** del primer `TestBed.inject` que arrastre `Auth`. Hoy `mocks/flujo-comercial.spec.ts` la deja puesta y contamina a otros specs cuando comparten worker.

## 11. Obligaciones del back (lista accionable)

Archivos reales del back: `src/common/types/dominio.ts` (vocabularios), `src/modules/profesionales/` (nuevo: `profesionales-publico.controller.ts`, `mi-perfil.controller.ts`, `contactos.controller.ts`, `profesionales.service.ts`, `mi-perfil.service.ts`, `profesionales.repository.ts`, `profesionales.sql.ts`, `profesionales.errores.ts`, `profesionales.module.ts`, `dto/profesionales.dto.ts` (entrada), `dto/profesionales-respuestas.dto.ts` (salida), `domain/vocabularios.ts`, `domain/ficha.ts`, `domain/mapeo.ts`), `src/modules/admin/` (`profesionales-admin.repository.ts` y `profesionales-admin.service.ts` nuevos; `admin.controller.ts`, **`admin.module.ts`** —importa `ProfesionalesModule` y registra los dos providers nuevos—, `dto/admin.dto.ts`, `dto/admin-respuestas.dto.ts`, `usuarios-admin.service.ts` para E8, `reportes-admin.repository.ts` y `reportes-admin.service.ts` para E7), `src/app.module.ts` (registrar `ProfesionalesModule`), `src/app.setup.ts` (tag Swagger «Profesionales» y descripción del tag «Admin»), `src/config/entorno.ts` (`THROTTLE_CONTACTOS_LIMIT`), `.env.example`, `vitest.config.e2e.ts` (`THROTTLE_CONTACTOS_LIMIT: '10000'`), migraciones `0003`, `0101` y la edición de `0100_datos_demo.down.sql` (§9).

1. DTO de salida = clases planas sin decoradores con JSDoc (plugin Swagger de `nest-cli.json`, archivo `*.dto.ts`). **No** usar `sinNulos()` en estos DTO: las claves nulas siempre viajan.
2. `domain/ficha.ts` (funciones puras con `*.spec.ts`): `validarFicha(entrada) → Record<campo, mensaje>`, `normalizarFicha(entrada)`, `faltantesDeFicha(ficha) → Record<campo, mensaje>`, `estadoDeFicha({activo, verificado, fichaCompleta})`; y en `domain/vocabularios.ts` `aCodigoEspecialidad(texto)`. **Una única definición de completitud (I2 de §7, con descripción)**: la usan el trigger, el relleno y `faltantesDeFicha`.
3. **Validación en dos capas** (como `mi-tienda`): el DTO (class-validator + `ValidationPipe` global con `whitelist`) solo garantiza la **forma** (tipos, vocabularios con `@IsIn`, topes de tamaño que protegen al servidor); las reglas con sus mensajes y las claves `campo.N` de los elementos de arreglo (`enfoques.N`, `municipiosAtencionIds.N`, `servicios.N.*`, `disponibilidad.dias`) las produce `validarFicha`. No se usan decoradores `each: true` para eso: generan un único error en el campo padre con el mensaje en inglés por defecto. Todo campo del DTO lleva al menos un decorador (la lista blanca descarta en silencio lo que no tiene ninguno, que es justo lo que se quiere para `verificado`, `activo`, `estadoFicha`…).
4. La ficha propia, el rol y el estado de la cuenta se resuelven **en `MiPerfilService`, por petición** (no hay decorador de parámetro `ProfesionalActual`: un decorador de parámetro no puede consultar la base). `JwtAuthGuard`, `RolesGuard`, `UsuarioAutenticado` y el JWT no cambian.
5. E1: `Cache-Control: no-store` y `Vary: Authorization` con `res.vary()` (§3.4); «hay sesión» por `EXISTS` de usuario activo (§3.1); parámetros vacíos como ausentes.
6. E4: `@Throttle` propio de 30/min leyendo `THROTTLE_CONTACTOS_LIMIT` en cada petición (`Number.parseInt(process.env.THROTTLE_CONTACTOS_LIMIT ?? '', 10) || 30`); validada además en `validarEntorno` (`entero('THROTTLE_CONTACTOS_LIMIT', 30, 1)`); deduplicación serializada con `pg_advisory_xact_lock`.
7. E8: tocar solo `UsuariosAdminService.actualizar` (llamar a `asegurarFicha` / `quitarVerificacion` de `ProfesionalesRepository` dentro de la misma transacción, **después** de `reemplazarRol`). `AdminModule` importa `ProfesionalesModule` (exporta el repositorio); no hay dependencia circular.
8. Migraciones (§9): cada una con `.down.sql`; sin `updated_at` ni trigger nuevo en las tablas nuevas; **no** editar `0001`, `0002` ni el `.up.sql` de la `0100`; **no** ejecutar `npm run db:sql-demo`.

## 12. Modo mockup (`usarMocks`): paridad obligatoria

`ProfesionalesMock` y `AdminMock` deben imitar este contrato para que el modo mockup siga siendo una demostración fiel (paridad de **semántica**, no de datos: la semilla del mock no es la de la base).

- `listar(filtro?)`: aplica los mismos filtros y las mismas 5 condiciones de entrada; `telefono`/`email` en `null` si `MockDb.actual()` es `null`.
- `miPerfil()` crea la ficha vacía si falta (no lanza `SIN_PERFIL`); `guardarMiPerfil()` valida con las **mismas** reglas de §6 E3 (el validador vive en `core/utils/ficha-profesional.ts` y lo comparten formulario y mock), respeta/genera ids de servicios y devuelve la ficha con `estadoFicha`; errores con `VALIDACION_FALLIDA` (no `DATOS_INVALIDOS`).
- `registrarContacto()` guarda eventos en `MockDb` con la misma deduplicación y reglas (`CONTACTO_PROPIO`, `NO_RECIBE_CONSULTAS`); `contactosMes` y `contactosPorCanal` salen de esos eventos (desaparecen `ACTIVIDAD_PERFIL` y `vistasMes`).
- `AdminMock.actualizarUsuario()` crea la ficha vacía al pasar a `profesional` y quita la verificación al perder el rol; `AdminMock.profesionales()`/`actualizarProfesional()` y `resumen().atencion.profesionalesPorVerificar` (tercer parámetro **opcional** de `construirResumen`, para no romper el spec existente que arma `TablasResumen` a mano).
- **Semilla** (`mocks/data/maquetas/profesionales.ts`): se conservan los 10 profesionales de la maqueta, cada uno con cuenta propia (Camila ya está en `usuarios.json`; las otras 9 cuentas, con contraseña `demo1234`, se definen en TypeScript sin tocar los JSON ni `tools/generar-mocks.mjs`) y estado: 6 `publicada`, 2 `en_revision`, 1 `desactivada`, 1 `incompleta` (cubre los 4 estados). Los nombres de municipio que no existen en el catálogo del mock (8 municipios) se pierden al resolver ids, igual que en el back (§4.8). Camila (la profesional con sesión de la demo base) arranca con 4 contactos de ejemplo en el último mes.
- Los eventos de contacto sembrados llevan fecha relativa al arranque; no entran en la huella de `MockDb` (aceptado: pasados 30 días «Contactos en 30 días» decae hasta «Restablecer datos»).


## 13. Pruebas de contrato (nombres)

Lista **mínima contractual**. Los nombres definitivos, con sus tablas de casos, están en los anexos de diseño (back: unitarias y e2e; front: por archivo). Si un nombre difiere, el contrato manda sobre el comportamiento y el anexo sobre el nombre.

### Back · unitarias (`src/modules/profesionales/domain/*.spec.ts`, `dto/*.spec.ts`)

- `ficha: validarFicha acepta la ficha mínima válida`
- `ficha: validarFicha rechaza cada campo fuera de rango (tabla de 25 casos con su clave de detalles)`
- `ficha: horaFin igual o anterior a horaInicio es error en disponibilidad.horaFin`
- `ficha: normalizarFicha recorta, deduplica enfoques y días, ordena los días y agrega el municipio base si hay visita`
- `ficha: faltantesDeFicha de una ficha vacía lista título, especialidad, descripción y días`
- `ficha: faltantesDeFicha incluye disponibilidad.horaFin cuando horaFin no es posterior a horaInicio`
- `ficha: validarFicha produce las claves enfoques.N, municipiosAtencionIds.N y servicios.N.*`
- `ficha: estadoDeFicha cubre las 8 combinaciones de activo, verificado y fichaCompleta`
- `vocabularios: aCodigoEspecialidad (tabla con los 8 textos de la migración 0100 y los de prioridad)`
- `dto: CambiosPerfilDto valida anidados (servicios y disponibilidad) y descarta campos no permitidos`
- `dto: FiltroProfesionalesDto rechaza especialidad 'todas' y municipio no UUID`

### Back · e2e `test/profesionales.e2e-spec.ts` (base desechable; las fichas se insertan con `base.pool`)

Directorio:
- `anónimo: solo fichas activas y verificadas, con telefono y email en null`
- `con sesión de cualquier rol: telefono y email llenos`
- `token vencido en ruta pública: responde 200 como anónimo`
- `usuario desactivado con token todavía vigente: se trata como visitante (telefono y email en null)`
- `excluye: no verificada, desactivada, usuario inactivo, sin rol profesional, incompleta`
- `filtra por especialidad, por municipio base y de atención, y por q sin tildes; combina filtros`
- `valida parámetros: especialidad desconocida o 'todas' y municipio no UUID dan 400 VALIDACION_FALLIDA`
- `ordena por calificación, opiniones y nombre; respeta el tope de 300`
- `la forma de la respuesta tiene exactamente las claves del contrato y no incluye usuarioId`
- `incluye Cache-Control no-store y Vary Authorization`
- `municipiosAtencion y municipiosAtencionIds tienen el mismo largo y orden`
- `servicios dados de baja no aparecen`

Ficha propia:
- `sin token: 401; comprador, vendedor, admin y transportador: 403 SIN_PERMISO`
- `profesional sin ficha: GET la crea vacía en estado incompleta, idempotente en llamadas repetidas`
- `GET devuelve la forma exacta (incluye estadoFicha, contactosMes, contactosPorCanal, actualizadoEn; sin vistasMes)`
- `PUT guarda y devuelve la ficha re-leída; incompleta pasa a en_revision`
- `PUT conserva los ids de servicios existentes, respeta el id nuevo del cliente y genera uno si falta`
- `PUT respeta el orden de los servicios`
- `PUT con id de servicio de otro profesional: 400 en servicios.N.id y no cambia nada`
- `PUT sin un servicio lo da de baja; reenviar su id lo reactiva con el mismo id`
- `PUT devuelve 400 con detalles por campo para cada regla de validación`
- `PUT con municipio o municipio de atención inexistente: 400 con clave exacta`
- `PUT con visita y sin municipiosAtencionIds agrega el municipio base`
- `PUT ignora verificado, activo, calificacion y estadoFicha enviados en el cuerpo`
- `PUT sobre ficha publicada la mantiene publicada; sobre desactivada la mantiene desactivada`
- `PUT es atómico: un error de validación no cambia ni servicios ni datos`
- `profesional al que le quitan el rol con token vigente recibe 403 en GET y PUT`
- `usuario desactivado con token vigente recibe 403 USUARIO_INACTIVO`
- `contactosMes cuenta solo los últimos 30 días y contactosPorCanal suma contactosMes`

Contactos:
- `sin sesión: 401`
- `404 PROFESIONAL_NO_ENCONTRADO: id inexistente, no UUID y ficha no publicada`
- `409 CONTACTO_PROPIO` y `409 NO_RECIBE_CONSULTAS`
- `400 con canal ausente o inválido`
- `204 y crea el evento; cualquier rol con sesión puede`
- `el mismo canal del mismo usuario en la misma hora no duplica el evento; otro canal sí`
- `peticiones simultáneas del mismo usuario y canal registran un solo evento`
- `superar THROTTLE_CONTACTOS_LIMIT responde 429 DEMASIADAS_SOLICITUDES`

Admin (`test/admin.e2e-spec.ts` ampliado o `test/admin-profesionales.e2e-spec.ts`):
- `GET /admin/profesionales: solo admin; filtra por estado, verificado, activo y q; pagina; ordena en_revision primero`
- `la forma de ProfesionalAdmin tiene las claves exactas`
- `PATCH verificado:true publica la ficha y aparece en GET /profesionales; fija verificadoEn`
- `PATCH verificado:true sobre ficha incompleta: 409 FICHA_INCOMPLETA con detalles`
- `PATCH verificado:false la saca del directorio`
- `PATCH activo:false la deja desactivada y fuera del directorio; activo:true la reactiva`
- `PATCH repetido con el mismo valor es idempotente`
- `PATCH sin campos: 400 SIN_CAMBIOS; id inexistente o no UUID: 404 PROFESIONAL_NO_ENCONTRADO; no admin: 403`
- `resumen.atencion.profesionalesPorVerificar cuenta solo en_revision de usuarios activos con rol`
- `lo que requiere atención` (existente) actualizado con `profesionalesPorVerificar: 0`
- `PATCH /admin/usuarios/:id a profesional crea la ficha vacía y es idempotente; el usuario queda con exactamente un rol (una fila en usuarios_roles)`
- `PATCH /admin/usuarios/:id con rol ya profesional y ficha ausente la repara`
- `quitar el rol conserva la ficha, borra la verificación y la saca del directorio; devolver el rol exige verificar de nuevo`
- `desactivar al usuario saca la ficha del directorio sin tocar la ficha`

### Migraciones (`src/database/migrador.spec.ts` y `test/migraciones-profesionales.e2e-spec.ts`)

- `la 0100.down vacía TODAS las tablas de negocio de las migraciones de esquema`
- `el relleno de fichas heredadas es idéntico en la 0003 y en la 0101`
- `toda columna NOT NULL que agrega la 0003 tiene DEFAULT`
- `0001, 0002 y 0100 están congeladas (sha256 del .up.sql)`
- e2e: `actualización (como Easypanel hoy)`, `la 0101 posterior es idempotente`, `base nueva con datos demo: mismo estado final que la actualización`, `base nueva sin datos demo`, `el trigger no deja verificar una ficha incompleta`, `reversión en cadena 0101, 0100 y 0003`

### Front

- `core/http/profesionales.http.spec.ts`: `listar sin filtro` (sin params), `listar con especialidad, municipio y q` (params exactos), `listar omite q vacía y no envía 'todas'`, `miPerfil`, `guardarMiPerfil` (PUT con cuerpo completo), `registrarContacto` (POST `/profesionales/p-1/contactos` con `{ canal }`), `codifica el id en la ruta`, errores: `propaga VALIDACION_FALLIDA (400) con detalles`, `propaga SIN_PERMISO (403)`, `propaga CONTACTO_PROPIO (409)`.
- `core/http/admin.http.spec.ts` (ampliar): `profesionales con filtros y paginación`, `actualizarProfesional (PATCH con cuerpo)`, `propaga FICHA_INCOMPLETA (409)`.
- `core/http/provide-http-api.spec.ts`: `enlaza los 11 contratos REST` (ProfesionalesService → `ProfesionalesHttpService`) y `no enlaza las maquetas pendientes (transporte y agrogestión siguen simuladas)`.
- `app.config.spec.ts`: cableado real de `crearAppConfig` (modo mockup: los tres contratos con su mock; modo API: Profesionales por HTTP, Transporte y Agrogestión simulados) y `mocks/provide-mocks.spec.ts`.
- `core/auth/auth.spec.ts`: `renovar` cierra y navega; `renovar({ redirigir: false })` cierra sin navegar; un fallo de red no cierra la sesión.
- `features/profesionales/*.spec.ts`: `infoEspecialidad devuelve respaldo ante código desconocido o null`, `enlace de WhatsApp (10 dígitos, con 57, formato inválido)`, `textoDias`, `el directorio no se rompe con una especialidad desconocida`, `modal sin sesión no muestra tel ni correo`, `estadoFicha muestra el aviso correspondiente`.
- `mocks/profesionales.mock.spec.ts`: paridad (§12).

## 14. Fuera de alcance, riesgos aceptados y decisiones por defecto

**Fuera de alcance en 2A:**

- Ficha pública `/profesionales/:id` y SEO por profesional. El `sitemap.xml` es estático y lista solo la ruta `/profesionales`; no incluye fichas individuales.
- Calificar profesionales: `calificacion` y `numCalificaciones` valen `0`/`0` en todos los datos reales y de demostración.
- Citas, pagos, mensajería, notificaciones, subir foto o documentos, motivo de desactivación, auditoría de quién verificó, control de concurrencia optimista del `PUT`, paginación del directorio.
- Marca de «ficha de demostración» en la API y su insignia en el front, `noindex` condicional del directorio y límite de peticiones propio en E1.
- Autorización de tratamiento de datos guardada (Ley 1581 de 2012), política de tratamiento de datos y canal de soporte (el texto del estado `desactivada` dice «Escribe a soporte de Zu-Agroo»: el canal real lo define el dueño).
- **Edición del nombre, el correo y el teléfono de la cuenta del profesional.** `PATCH /auth/me` acepta solo nombre, teléfono, finca y municipio (nunca el correo, que es el identificador de acceso) y en el front `/cuenta/perfil` es solo del rol `comprador`. El teléfono de la ficha (`profesionales.telefono`) es una copia independiente de `usuarios.telefono` y se edita solo desde la ficha.

**Riesgos aceptados:** obtención masiva de contactos por un usuario registrado (D2); edición de una ficha ya verificada sin volver a revisión (Q1); el JWT desactualizado tras un cambio de rol (§3.1: ≤ 15 minutos o hasta que el front renueve); sin compresión de respuestas en el back (recomendar gzip en el proxy: el directorio puede pesar ≈ 750 KB con 300 fichas).

**Decisiones por defecto adoptadas** (el dueño puede cambiarlas después; ninguna bloquea la implementación):

- Q1. Un profesional con ficha **verificada** que cambia su título o su especialidad **no** pierde la verificación (sigue `publicada`); el admin puede quitarla a mano.
- Q2. El correo que ven los usuarios con sesión es el **correo de la cuenta** (el de inicio de sesión). El front muestra el aviso de privacidad; **no** hay casilla de consentimiento (requiere decisión legal y de producto).
- Q3. Con `INCLUIR_DATOS_DEMO=true` (valor por defecto) las 5 fichas verificadas de la 0100 (teléfonos y correos `@demo.zuagroo.test`) aparecen en el directorio público de esa instancia, con el contacto visible solo bajo sesión; no aparecen en el `sitemap.xml`. Qué hacer con ellas en una instancia real es una decisión operativa del despliegue (SPEC-FINAL §6).
- Q4. Sin mecanismo de calificación se muestra «Aún sin opiniones» cuando `numCalificaciones === 0`.

