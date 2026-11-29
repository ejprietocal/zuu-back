# CONTRATO REST · Transporte y logística · v1.0

Base: `/api/v1` (el front antepone `apiUrl`, que ya incluye `/api/v1`). Copia idéntica en `zuu-front/docs/contrato-transporte.md`.

Origen: la reunión con el cliente («ausencia de opciones de transporte y logística en el menú principal» → «añadir la sección de logística de
transporte»). Las **formas exactas** de cada objeto están en TypeScript en `zuu-front/src/app/core/models/transporte.ts` y los contratos de
servicio en `zuu-front/src/app/core/api/transporte.service.ts`: el back las replica campo por campo (`src/modules/transporte/dto`). Este documento
fija reglas, permisos, errores y rutas. Sigue el modelo de Experiencias (`contrato-experiencias.md`): directorio público, solicitudes sin cuenta
con límite por IP, panel del dueño con bandeja y moderación del admin, con la membresía decidiendo la visibilidad (`contrato-membresias.md`, R7).

Convenciones (las de Experiencias): camelCase, arreglos siempre `[]` (nunca `null`), la clave nula **siempre viaja**, pesos y capacidades en
**kilos enteros**, fechas de día `AAAA-MM-DD`, instantes con `-05:00`, errores `{ codigo, mensaje, detalles? }`, textos en español de Colombia.

## 0. Decisiones

1. **Un transportador = un perfil** (`transportadores.usuario_id` único, tabla de la `0001` ampliada por la `0008`). Rol `transportador` (ya existía y ya pagaba membresía).
2. **Visibilidad derivada, no guardada:** sale en el directorio quien tiene la cuenta activa **con el rol** (leído de la base), `activo = true` (interruptor del admin),
   el perfil **completo** (§4.2) y una membresía que lo expone (`membresia_expone(usuario_id)`; sin exigir membresía, todos los completos).
3. **Zonas por departamento o municipio:** una zona es un departamento completo (`municipioId: null`) o un municipio de ese departamento.
4. **Solicitudes de flete sin cuenta** al transportador elegido (no hay «bolsa» de fletes para todos), con autorización de datos y límite por IP.
   No es una reserva ni un pago: el transportador contacta al visitante; Zu Agro no cobra ni interviene en el precio del flete.
5. **Fotos por enlace (URL)**, como el resto de la plataforma. **No hay** documentos del vehículo, calificaciones, rutas con días de salida ni viajes ligados a
   pedidos: la maqueta anterior del front (rutas, viajes `VJ-…`, documentos) se retiró; las «rutas» quedaron como las zonas del perfil.
6. **Verificado ≠ certificación:** `verificado` significa «información validada por Zu Agro» y la interfaz lo aclara. Verificar exige el perfil completo.
7. **Placa privada:** la ven el dueño y el admin; nunca sale en el directorio ni en el perfil público.

## 1. Roles y acceso

| Quién | Qué puede |
|---|---|
| Visitante (sin sesión) | Directorio, perfil público y «Solicitar flete» |
| `transportador` | Solo SU perfil (lo ve y lo edita) y SU bandeja de solicitudes |
| `admin` | `/admin/transporte/*`: lista con estado, verificar, activar o desactivar y ver todas las solicitudes (solo lectura) |

- El rol y la cuenta se evalúan **en la base** además del JWT: a quien le quitan el rol o lo desactivan pierde el acceso de inmediato (`SIN_PERMISO` o `USUARIO_INACTIVO`).
- **Alta:** `POST /auth/register` acepta `rol: 'transportador'` (la llamada a la acción del directorio lleva a `/auth/registro?rol=transportador`), o el admin le cambia el
  rol a un usuario. El perfil se crea **vacío** la primera vez que abre su panel (`GET /transportador/perfil`, 200): nombre = `usuarios.finca` o «Transportes {nombre}»,
  municipio de salida = el de la cuenta, teléfono = el de la cuenta y WhatsApp si ese teléfono es un celular. La creación es a prueba de carreras (candado consultivo).

## 2. Modelo de datos (migración `0008_transporte_publico`)

`transportadores` (de la `0001`) gana columnas **NULL o con DEFAULT** (en una base nueva la `0100` congelada corre después e inserta sin ellas):

| Columna | Tipo | Notas |
|---|---|---|
| `slug` | text NOT NULL, único | Estable. Lo pone el trigger `transportadores_slug` (BEFORE INSERT) desde el nombre, sin tildes; si existe, `-2`, `-3`… La `0008` rellena las filas que ya existían |
| `vehiculo` | text NULL, CHECK vocabulario §3 | Tipo para filtrar. `tipo_vehiculo` (texto libre de la `0001`) queda como **detalle** (`vehiculoDetalle`, máx. 120, DEFAULT `''`) |
| `capacidad_kg` | integer (de la `0001`) | El servicio exige 50 a 60.000 |
| `placa` | text (de la `0001`) | Privada. Formato `ABC123` o `ABC12D` |
| `municipio_base_id` | uuid (de la `0001`) | Desde donde sale |
| `descripcion` | text NOT NULL DEFAULT `''` | Máx. 1000 |
| `telefono` | text NULL | 7 a 20 caracteres |
| `whatsapp` | text NULL, CHECK `^573[0-9]{9}$` | Forma canónica |
| `foto` | text NULL, CHECK `^https?://` y ≤ 500 | Enlace |
| `verificado`, `verificado_en` | boolean DEFAULT false, timestamptz NULL | CHECK `verificado = (verificado_en IS NOT NULL)` |
| `activo` | boolean (de la `0001`) | Interruptor del admin |

- `transportador_zonas (transportador_id → transportadores ON DELETE CASCADE, departamento_id → departamentos, municipio_id → municipios NULL, created_at)`, único
  `NULLS NOT DISTINCT (transportador_id, departamento_id, municipio_id)`. `municipio_id NULL` = todo el departamento. Que el municipio sea del departamento lo
  garantiza el servicio (deriva y compara).
- `flete_solicitudes (id, transportador_id → transportadores ON DELETE CASCADE, nombre 2–80, telefono 7–20, origen_municipio_id, destino_municipio_id, fecha date,
  tipo_carga CHECK §3, peso_kg 1–100.000 NULL, notas ≤ 1000, acepta_datos CHECK true, estado nueva|atendida|descartada, nota_interna ≤ 500, atendida_en,
  created_at, updated_at)`, CHECK `(estado = 'nueva') = (atendida_en IS NULL)`, trigger `flete_solicitudes_set_updated_at`.
- La `0100.down` (reversión encadenada de la demostración) incluye las dos tablas nuevas en su `TRUNCATE`. La `0008.down` quita tablas, columnas, `CHECK`, trigger y
  funciones (`transportador_slug_base`, `transportador_slug_libre`, `transportadores_asignar_slug`); las filas de `transportadores` se conservan.

## 3. Vocabularios cerrados

| `TipoVehiculo` | Nombre | Capacidad orientativa |
|---|---|---|
| `motocarro` | Motocarro | hasta 500 kg |
| `camioneta` | Camioneta | hasta 1,5 t |
| `camion_pequeno` | Camión pequeño (NHR) | de 2 a 4 t |
| `turbo` | Turbo | de 4 a 6 t |
| `camion_sencillo` | Camión sencillo | de 6 a 10 t |
| `doble_troque` | Doble troque | de 10 a 18 t |
| `tractomula` | Tractomula | más de 18 t |

`TipoCarga`: `animales_vivos`, `cosecha`, `concentrado_insumos`, `maquinaria_equipos`, `refrigerada`, `materiales`, `otra`.
`EstadoSolicitudFlete`: `nueva` → `atendida` | `descartada` (y de vuelta a `nueva`).
`EstadoPerfilTransporte` (derivado, en este orden): `desactivado` (`activo = false` o cuenta sin el rol / inactiva) → `incompleto` → `sin_membresia` → `visible`.

## 4. Perfil del transportador

### 4.1 `CambiosTransportador` (`PUT /transportador/perfil`, reemplazo total)

`{ nombre, vehiculo | null, vehiculoDetalle, capacidadKg | null, placa | null, municipioBaseId, zonas: [{ departamentoId, municipioId | null }], telefono | null,
whatsapp | null, foto | null, descripcion }`. Nunca cambia `activo`, `verificado`, el slug ni el dueño (si llegan, se ignoran).

Validación de **forma** (`400 VALIDACION_FALLIDA` con `detalles` por campo; las zonas por índice: `zonas.0`): nombre 3–80; `vehiculo` del vocabulario; detalle ≤ 120;
capacidad entero 50–60.000; placa `ABC123`/`ABC12D`; municipio de salida existente; máximo 60 zonas, cada una con departamento existente y, si trae municipio, que sea
de ese departamento («Ese municipio no pertenece al departamento»); teléfono válido (7 a 15 dígitos); WhatsApp celular colombiano (se acepta `300 123 4567`, `+57…`
y se guarda `573001234567`); foto `http(s)` ≤ 500; descripción ≤ 1000. Las zonas se **depuran**: repetidas fuera y, si el departamento está completo, sus municipios sueltos fuera.

### 4.2 Completitud (para salir en el directorio y para verificar)

Nombre (≥ 3), tipo de vehículo, capacidad, **al menos una zona**, teléfono **o** WhatsApp y descripción de **al menos 30 caracteres**. `completitud.faltantes` usa las
claves `nombre | vehiculo | capacidadKg | zonas | contacto | descripcion`, en ese orden. Un perfil incompleto **se guarda igual**: solo no sale en el directorio.

### 4.3 `TransportadorGestion` (panel y admin)

`Transportador` (§5.1) + `placa`, `activo`, `estado`, `completitud { completo, faltantes }`, `planVigente` (nombre del plan de la membresía vigente o `null`),
`solicitudesNuevas`, `solicitudesTotal` y `propietario { id, nombre, email, telefono, activo }`.

## 5. Público (sin cuenta)

### 5.1 Formas

- `TransportadorResumen`: `{ id, slug, nombre, foto, vehiculo, capacidadKg, municipioBaseId, municipioBase, departamentoBase, zonas: ZonaTransporte[], telefono,
  whatsapp, verificado, destacado }`. `ZonaTransporte = { departamentoId, departamento, municipioId | null, municipio | null }`, ordenadas por departamento y, dentro,
  el departamento completo primero. `destacado` sale del plan de la membresía (`membresia_destacada`). Sin placa, dueño ni estado.
- `Transportador` = resumen + `descripcion`, `vehiculoDetalle`, `verificadoEn`, `miembroDesde`.

### 5.2 Rutas

| Método y ruta | Qué hace |
|---|---|
| `GET /transporte/transportadores?departamentoId=&municipioId=&vehiculo=&capacidadMinKg=&page=&perPage=` | Visibles, paginados (12 por defecto, **máx. 50**). `departamentoId`: cubre ese departamento (completo o alguno de sus municipios). `municipioId`: cubre ese municipio o todo su departamento. `capacidadMinKg` 1–60.000. Orden: prioridad del plan del dueño (`membresia_prioridad`), verificados y nombre. Filtro mal formado → `400 VALIDACION_FALLIDA` |
| `GET /transporte/transportadores/:slug` | Perfil público. No visible o inexistente → `404 TRANSPORTADOR_NO_ENCONTRADO` (no se revela que existe) |
| `POST /transporte/transportadores/:slug/solicitudes` | `NuevaSolicitudFlete` → **201 sin cuerpo**. Límite por IP: `THROTTLE_SOLICITUDES_LIMIT` (el mismo de Experiencias, 5 por minuto por defecto; contador propio de esta ruta) → `429 DEMASIADAS_SOLICITUDES` |

`NuevaSolicitudFlete`: `{ nombre (2–80), telefono, origenMunicipioId, destinoMunicipioId, fecha (AAAA-MM-DD, de hoy a un año, hora de Colombia), tipoCarga,
pesoKg | null (entero 1–100.000), notas (≤ 1000), aceptaDatos: true }`. Origen y destino deben existir («No encontramos ese municipio de origen»). Sin `aceptaDatos: true` →
`detalles.aceptaDatos`. El directorio solo tiene el límite general de peticiones.

## 6. Panel del transportador (`@Roles('transportador')`, rol comprobado en la base)

| Método y ruta | Qué hace |
|---|---|
| `GET /transportador/perfil` | `TransportadorGestion` (lo crea vacío si no existe; 200) |
| `PUT /transportador/perfil` | `CambiosTransportador` → `TransportadorGestion` |
| `GET /transportador/solicitudes?estado=&page=&perPage=` | `Paginado<SolicitudFlete>` de las suyas, las más nuevas primero (20 por defecto, máx. 100) |
| `PATCH /transportador/solicitudes/:id` | `{ estado?, notaInterna? (≤ 500) }` → `SolicitudFlete`. Ninguno → `400 SIN_CAMBIOS`. `atendidaEn` se fija al salir de `nueva` y se limpia al volver. Una ajena o un id no UUID → `404 SOLICITUD_NO_ENCONTRADA` |

`SolicitudFlete`: `{ id, transportadorId, transportador, transportadorSlug, nombre, telefono, origenMunicipioId, origen («Rionegro, Antioquia»), destinoMunicipioId,
destino, fecha, tipoCarga, pesoKg, notas, estado, notaInterna, creadaEn, atendidaEn }`.

## 7. Administración (`@Roles('admin')`, bajo `/admin/transporte`)

| Método y ruta | Qué hace |
|---|---|
| `GET /transportadores?q=&estado=&verificado=&activo=&page=&perPage=` | `Paginado<TransportadorGestion>` de todos; primero los completos sin verificar, luego por nombre. `q` busca sin tildes en nombre, dueño, correo y municipio |
| `PATCH /transportadores/:id` | `{ verificado?, activo? }` en una operación con la fila bloqueada. Ninguno → `400 SIN_CAMBIOS`. Verificar uno incompleto → `409 PERFIL_INCOMPLETO` con `detalles` de lo que falta. Desactivar lo saca del directorio sin borrar nada. Inexistente → `404 TRANSPORTADOR_NO_ENCONTRADO` |
| `GET /solicitudes?estado=&transportadorId=&page=&perPage=` | Todas las solicitudes de flete, **solo lectura** |

## 8. Errores

| Código | HTTP | Cuándo |
|---|---|---|
| `TRANSPORTADOR_NO_ENCONTRADO` | 404 | Slug o id inexistente, o no visible en lo público |
| `SOLICITUD_NO_ENCONTRADA` | 404 | Inexistente o de otro transportador |
| `PERFIL_INCOMPLETO` | 409 | Verificar un perfil incompleto (con `detalles`) |
| `VALIDACION_FALLIDA` | 400 | Forma inválida, con `detalles` por campo |
| `SIN_CAMBIOS` | 400 | `PATCH` sin campos |
| `SIN_PERMISO` / `USUARIO_INACTIVO` | 403 | Sin el rol en la base / cuenta desactivada |
| `DEMASIADAS_SOLICITUDES` | 429 | Límite por IP de las solicitudes |

## 9. Datos de demostración (`0109_transporte_datos_demo`, generada)

`npm run db:sql-transporte` la genera desde `src/database/seeds/data/transporte.json` (copia idéntica en `zuu-front/src/app/mocks/data/transporte.json`; una prueba exige que
el SQL esté al día). Completa el perfil de los **5 transportadores de la `0100`** (Transportes Agudelo —`wilmer@demo.zuagroo.test`, verificado—, Fletes Sabana, Transportes
Llanos —verificado—, Carga Pacífico y Fletes Huila) **solo si aún no lo tienen** (`vehiculo IS NULL`), agrega 26 zonas y 9 solicitudes (6 de Agudelo en los tres estados).
Con las membresías de la `0104` salen en el directorio Agudelo (Premium, destacado), Pacífico y Llanos; Sabana solo solicitó su membresía y Huila no tiene. Su `.down` borra
por id las solicitudes, quita solo las zonas de la demostración y vacía el perfil que siga igual al de la demostración. `INCLUIR_DATOS_DEMO=false` la omite.

En el **mock** del front, Huila también sale: la semilla de membresías del mock da una membresía Esencial «de relleno» a los dueños que el JSON de membresías no trae.

## 10. Pendientes

Sin documentos del vehículo (SOAT, revisión técnico-mecánica), calificaciones, seguimiento de viajes ni pagos; sin notificaciones (las solicitudes solo se ven en el panel);
fotos por enlace (sin subida de archivos); las solicitudes guardan datos personales con autorización pero sin plazo de retención; el perfil público no está en el `sitemap.xml`
(solo `/transporte`); quitarle el rol a un transportador no borra su perfil (deja de salir porque la cuenta ya no tiene el rol).
