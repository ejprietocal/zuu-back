# CONTRATO · Membresías y retiro de comisiones · v1.0

Rama `membresias` (sobre `experiencias`) en `zuu-back` y `zuu-front` · Base: `/api/v1`.

**Reestructuración del cobro.** Zu-Agroo **deja de cobrar comisión por pedido**. El único ingreso es una **membresía mensual** que pagan quienes ofrecen algo en la plataforma. Cada nivel de membresía lo parametriza el administrador (precio, exposición y límites). El comprador nunca paga membresía. Este documento fija el modelo, las reglas, las rutas y el retiro de las comisiones. Las formas exactas de los objetos viven en `zuu-front/src/app/core/models/membresias.ts` y los contratos de servicio en `zuu-front/src/app/core/api/membresias.service.ts`; si algo choca, gana este documento y se corrige aquí.

Convenciones: las de Profesionales y Experiencias (camelCase, arreglos `[]`, la clave nula siempre viaja, COP entero, fechas de día `AAAA-MM-DD` con `to_char`, instantes con `-05:00`, errores `{ codigo, mensaje, detalles? }`, español de Colombia).

## 0. Decisiones ya tomadas (no se reabren)

1. **Quién paga:** los cuatro roles con oferta: `vendedor` (su tienda), `anfitrion` (su establecimiento), `profesional` (su ficha) y `transportador` (solo queda el modelo listo: todavía no tiene listados ni límites propios).
2. **Qué parametriza el admin en cada nivel:** nombre, descripción, **precio mensual**, a qué roles aplica, **prioridad** en resultados, **insignia y zonas destacadas**, **límite de publicaciones** y **límite de fotos y video**.
3. **Precio:** entre **$19.900 y $39.900** (valores iniciales de `membresia_config`, editables por el admin). Un plan fuera de ese rango se rechaza.
4. **Pago manual:** no hay pasarela. El usuario **solicita** un nivel; el admin **aprueba y registra el pago** (transferencia, Nequi, Daviplata, efectivo, cortesía u otro) con su vigencia. Los periodos promocionales («seis meses de aliados fundadores») son pagos de método `cortesia` con monto 0.
5. **Comisiones: se eliminan por completo** (código, pantallas, tablas y datos).
6. **Sin membresía activa no hay exposición:** la tienda, el establecimiento o la ficha deja de aparecer en los listados públicos hasta tener una membresía vigente (interruptor `exigirMembresia`, activo por defecto). El dueño puede entrar a su panel y preparar su perfil. Lo que no tiene dueño (lo administra Zu-Agroo, p. ej. un establecimiento creado por el admin) queda **exento**: visible, sin prioridad ni insignia.

## 1. Modelo de datos (migración `0005_membresias`)

- **`membresia_config`** (una sola fila, `id = 1`): `precio_minimo` (19900), `precio_maximo` (39900), `exigir_membresia` (`true`), `updated_at`.
- **`membresia_planes`**: `id`, `codigo` (único, kebab), `nombre`, `descripcion`, `precio_mensual numeric(14,2)`, `roles text[]` (subconjunto no vacío de `vendedor|anfitrion|profesional|transportador`), `prioridad smallint` (0–100; mayor = sale antes), `destacado boolean`, `limite_publicaciones integer` (NULL = sin límite), `limite_fotos integer` (NULL = sin límite; máximo técnico del contrato de Experiencias: 12 del establecimiento y 8 de la experiencia), `permite_video boolean`, `activo boolean`, `orden integer`, `created_at`, `updated_at`.
- **`membresias`**: `id`, `usuario_id` (FK `usuarios`), `plan_id` (FK), `estado` (`solicitada|activa|rechazada|cancelada`), `mensaje_solicitud`, `precio_mensual` (copia del plan al aprobar), `solicitada_en`, `inicio_en date`, `vence_en date`, `aprobada_en`, `motivo` (de rechazo o cancelación), `nota_admin`, `created_at`, `updated_at`. **Índices únicos parciales:** una sola `activa` y una sola `solicitada` por `usuario_id`.
- **`membresia_pagos`**: `id`, `membresia_id` (FK `CASCADE`), `monto numeric(14,2)` (≥ 0), `meses smallint` (1–24), `metodo` (`transferencia|nequi|daviplata|efectivo|cortesia|otro`), `referencia`, `pagado_en date`, `periodo_desde date`, `periodo_hasta date`, `registrado_por` (FK `usuarios`), `created_at`.
- Estado **efectivo** (derivado, no almacenado): una membresía `activa` con `vence_en < hoy` (día de `America/Bogota`) es **`vencida`**. La API devuelve siempre `estado` ya resuelto (`solicitada|activa|vencida|rechazada|cancelada`).
- Los límites de la propuesta de Experiencias que hoy son listas fijas (`plan` `gratis|basico|premium`, `destacado` manual del establecimiento y `destacada` manual de la experiencia) **desaparecen** y pasan a derivarse de la membresía del dueño (§4).

## 2. Reglas de negocio

- **R1 Planes.** `precioMensual` debe estar entre `precioMinimo` y `precioMaximo`; `roles` no vacío; `prioridad` 0–100; `limitePublicaciones`/`limiteFotos` enteros ≥ 1 o `null`. `codigo` se genera del nombre y no cambia. Un plan **no se borra**: se desactiva (`activo = false`); los activos con membresías siguen vigentes y ya no se pueden solicitar. Cambiar el precio de un plan **no** altera las membresías ya aprobadas (guardan su `precioMensual`). Mover `precioMinimo`/`precioMaximo` no re-valida planes existentes (solo los nuevos y los editados).
- **R2 Solicitud.** Cualquier usuario con uno de los 4 roles pide un plan **activo que incluya su rol** (`POST /membresias/solicitudes`). Máximo **una solicitud abierta** por usuario. Si ya tiene una `activa` del mismo plan vigente, `409 MEMBRESIA_VIGENTE`. Pedir otro plan con una activa es un **cambio de nivel**. El usuario puede **retirar** su solicitud (`DELETE`).
- **R3 Aprobación (admin).** Aprobar exige `meses` (1–24), `metodo`, `monto` (≥ 0; `cortesia` ⇒ 0) y opcionales `referencia`, `pagadoEn` (defecto hoy), `nota`. Efecto: crea el pago, pasa a `activa`, `inicioEn` = hoy, `venceEn` = `inicioEn` + `meses` meses − 1 día (el último día del periodo pagado, inclusive; p. ej. inicio 5 de marzo y 1 mes vence el 4 de abril), copia el `precioMensual` del plan. Si tenía otra `activa`, esa pasa a `cancelada` con motivo «Cambio de nivel» (no hay prorrateo automático; el admin lo ajusta con `monto`). **Rechazar** exige `motivo` (5–300).
- **R4 Renovación.** `POST /admin/membresias/:id/pagos` registra otro pago y **extiende** `venceEn` desde el mayor entre hoy y el `venceEn` actual (si ya venció, cuenta desde hoy). Solo a una membresía `activa` (aunque esté vencida) o que se reactive así; no a `rechazada`/`cancelada`.
- **R5 Cancelar** (admin, con `motivo`): pasa a `cancelada`; deja de dar exposición de inmediato. Vencer no requiere acción.
- **R6 Asignación directa (admin).** `POST /admin/membresias` crea una membresía `activa` para un usuario (aliados fundadores, cortesías): mismas reglas de R3 sin pasar por solicitud. Si el usuario ya tiene una `activa` se cancela como en el cambio de nivel; si tiene una `solicitada` queda atendida por esta (pasa a `cancelada` con motivo «Atendida por el administrador»).
- **R7 Efectos de la membresía efectiva** (cuando `exigirMembresia = true`; con `false` no hay filtro, ni prioridad, ni límites, ni insignia):
  - **Visibilidad:** la tienda del vendedor, el establecimiento del anfitrión y la ficha del profesional solo salen en los listados y detalles públicos si su dueño tiene membresía `activa` (efectiva, no `vencida`). Aplica a: `GET /aliados`, `/aliados/:idOSlug` (+ productos y calificaciones), el catálogo y búsqueda de productos, el detalle y el comparador (los productos de tiendas ocultas desaparecen), `/categorias` (conteos), el directorio de profesionales y el catálogo de Experiencias. Crear un pedido con productos de una tienda oculta falla con `409 ALIADO_SIN_MEMBRESIA`. Lo **sin dueño** queda exento (ver §0.6).
  - **Prioridad:** `prioridad` del plan ordena de mayor a menor *antes* de los demás criterios: en `GET /aliados`, en el orden «relevancia» de productos, en el catálogo de Experiencias (`relevancia`) y en el directorio de profesionales. Sin membresía o exentos: 0.
  - **Destacado:** el plan con `destacado = true` marca `destacado: true` en tienda (`Aliado`), producto (vía su aliado: `ProductoConAliado.aliado.destacado`), establecimiento (`EstablecimientoResumen`) y ficha de profesional. Aparece la insignia «Destacado» y entra a las secciones destacadas del inicio de cada módulo.
  - **Límite de publicaciones:** `limitePublicaciones` cuenta **activos a la vez**: productos del vendedor, experiencias del anfitrión, servicios del profesional. Crear o reactivar por encima del límite → `409 LIMITE_MEMBRESIA` («Tu membresía permite {n} publicaciones activas. Mejora tu nivel para publicar más.»). Bajar de plan no desactiva nada de golpe: solo impide agregar más.
  - **Fotos y video:** `limiteFotos` recorta lo que se acepta en `galeria` (establecimiento y experiencia) y `permiteVideo = false` rechaza `videoUrl` (`409 LIMITE_MEMBRESIA` con `detalles`). Las imágenes principales no cuentan.
- **R8 Quién soy.** `GET /membresias/mia` devuelve la vigente, la solicitud abierta, los pagos y el uso de límites; el panel de cada rol la usa para el aviso «Tu perfil aún no es visible».
- **R9 Transportador.** Puede solicitar y tener membresía, pero hoy no tiene exposición ni límites que aplicar.

## 3. Endpoints

| # | Método y ruta | Quién | Éxito |
|---|---|---|---|
| P1 | `GET /membresias/planes?rol=` | público | 200 `PlanMembresia[]` (solo activos; con `rol`, solo los que lo incluyen; orden `orden`, `precioMensual`) |
| U1 | `GET /membresias/mia` | `vendedor`/`anfitrion`/`profesional`/`transportador` | 200 `MiMembresia` |
| U2 | `POST /membresias/solicitudes` `{ planId, mensaje? }` | los 4 roles | 201 `Membresia` |
| U3 | `DELETE /membresias/solicitudes/mia` | los 4 roles | 204 |
| A1 | `GET /admin/membresias/planes` | `admin` | 200 `PlanMembresiaAdmin[]` (todos, con `membresiasActivas`) |
| A2 | `POST /admin/membresias/planes` | `admin` | 201 `PlanMembresiaAdmin` |
| A3 | `PUT /admin/membresias/planes/:id` | `admin` | 200 `PlanMembresiaAdmin` |
| A4 | `PATCH /admin/membresias/planes/:id` `{ activo }` | `admin` | 200 `PlanMembresiaAdmin` |
| A5 | `GET /admin/membresias/config` · `PUT /admin/membresias/config` | `admin` | 200 `ConfigMembresias` |
| A6 | `GET /admin/membresias?estado=&rol=&planId=&q=&porVencer=&page=&perPage=` | `admin` | 200 `Paginado<MembresiaAdmin>` (defecto `perPage` 20, máx. 100; `porVencer=true` = activas que vencen en ≤ 30 días; primero las solicitadas, luego por `venceEn`) |
| A7 | `POST /admin/membresias` (asignación directa, R6) | `admin` | 201 `MembresiaAdmin` |
| A8 | `PATCH /admin/membresias/:id` `{ accion: 'aprobar' \| 'rechazar' \| 'cancelar', … }` | `admin` | 200 `MembresiaAdmin` |
| A9 | `POST /admin/membresias/:id/pagos` | `admin` | 201 `PagoMembresia` (la membresía queda extendida) |
| A10 | `GET /admin/membresias/:id/pagos` | `admin` | 200 `PagoMembresia[]` |
| A11 | `GET /admin/membresias/resumen` | `admin` | 200 `ResumenMembresias` (activas, por vencer, solicitudes, ingresos del mes, MRR, por plan y por rol, serie de 12 meses) |
| A12 | `GET /admin/reportes/membresias?desde=&hasta=` (meses `YYYY-MM`) | `admin` | 200 `ReporteMembresias` (ingresos por mes, plan y rol) |
| A13 | `GET /admin/resumen` | `admin` | **cambia:** se quita el bloque `comisiones` y `atencion.comisionesPorLiquidar`/`liquidacionesPorPagar`; se suma `membresias: { activas, porVencer, solicitudes, ingresosMes, mrr }` y `atencion.membresiasPorAprobar` |

Errores nuevos: `PLAN_NO_ENCONTRADO` 404, `PLAN_NO_DISPONIBLE` 409 (inactivo o no incluye tu rol), `PRECIO_FUERA_DE_RANGO` 400 (con `detalles.precioMensual`), `SOLICITUD_EXISTENTE` 409, `MEMBRESIA_VIGENTE` 409, `MEMBRESIA_NO_ENCONTRADA` 404, `SIN_SOLICITUD` 404 (retirar sin solicitud), `ESTADO_INVALIDO` 409 (acción no permitida en ese estado), `USUARIO_SIN_ROL_ELEGIBLE` 409 (A7 a un comprador o admin), `LIMITE_MEMBRESIA` 409, `ALIADO_SIN_MEMBRESIA` 409. Mensajes en español, con `detalles` por campo cuando aplique. Todos los permisos por rol se evalúan en base de datos, como en Profesionales.

## 4. Cambios en lo que ya existe

- **Experiencias:** se quitan `plan` (de `EstablecimientoResumen`, `EstablecimientoAdmin`, `ControlEstablecimiento` y el filtro `plan`), `destacado` manual y `destacada` manual de la experiencia (`CambiosExperienciaAdmin`, que se reduce a `CambiosExperiencia`) y los controles de plan/destacado en el panel del admin. `destacado: boolean` en `EstablecimientoResumen` pasa a derivarse de la membresía (R7). La lista del admin muestra el nombre del plan vigente del dueño. El peso del plan en el orden `relevancia` pasa a ser `prioridad`.
- **Aliado:** gana `destacado: boolean` (derivado). **Profesional:** gana `destacado: boolean`.
- **Registro:** sin cambios de campos; tras registrarse, el panel del rol muestra el aviso y la pantalla «Mi membresía».

## 5. Retiro de comisiones (migración `0103_retirar_comisiones`)

Todo lo relacionado con comisiones y liquidaciones desaparece:

- **BD:** una migración nueva que corre **después** de la `0100` (la `0100` está congelada y aún inserta en esas tablas): `DROP` de `comisiones`, `liquidaciones` y `comision_config`, y borrado de los permisos `comisiones.*` y sus `roles_permisos`; ajustar la lista del `TRUNCATE` de `0100_datos_demo.down.sql` (y `0101`/`0102` si la mencionan) para que la reversión siga funcionando. Quitar de `roles.descripcion` la palabra «comisiones» donde aparezca. No se edita ningún `.up.sql` ya aplicado.
- **Back:** módulo `comisiones`, `reglas-comision`, el cálculo y la creación de comisiones al crear un pedido, `pedido.comision` en los DTO, los endpoints `/comisiones`, `/liquidaciones`, `/admin/comisiones/config`, `/admin/liquidaciones/:id/pagar`, `/admin/reportes/comisiones`, los bloques de comisión del resumen y de los reportes, y las referencias en el generador de datos de demostración, las pruebas y el README.
- **Front:** páginas «Comisiones» del vendedor y del admin (incluido el simulador), servicios y modelos (`comision.ts`, `comisiones.service.ts`, `comisiones.http.ts`, `core/utils/comisiones.ts`), ítems de menú, tarjetas y gráficos de comisión en los paneles y en los reportes (`exportar.ts`), el desglose de comisión en el detalle de pedido del vendedor y del comprador, y los mocks y datos asociados.

## 6. Datos de demostración (migración `0104_membresias_datos_demo`)

Con sufijo `_datos_demo` (la omite `INCLUIR_DATOS_DEMO=false`), después de la `0100`–`0103`. Fuente única: `zuu-back/src/database/seeds/data/membresias.json` con copia idéntica en `zuu-front/src/app/mocks/data/membresias.json`.

- **3 planes** para los 4 roles: «Esencial» $19.900 (prioridad 10, 30 publicaciones, 3 fotos, sin video, sin destacado), «Visible» $29.900 (prioridad 50, 150 publicaciones, 8 fotos, video, sin destacado) y «Premium» $39.900 (prioridad 90, sin límite, 12 fotos, video, **destacado**). Más 1 plan inactivo («Fundador 2026», $19.900) para mostrar planes desactivados.
- **Membresías** para todos los dueños de la demo (las 35 tiendas aprobadas, los 5 anfitriones, las profesionales publicadas, el transportador): mayoría `activa` con vigencias repartidas (algunas por vencer en < 30 días), 4 `vencida`, 3 `solicitada`, 1 `rechazada`, 1 `cancelada`; unas pocas con pago `cortesia`. Historial de pagos de los últimos 12 meses para que el resumen y el reporte tengan serie. Las tiendas y fichas **suspendidas o pendientes** de la demo siguen como están.
- Ids determinísticos (UUID v5 con espacio de nombres propio) y fechas **relativas a hoy** (`inicioHaceDias`, `venceEnDias`) resueltas con `now()` en SQL y con la fecha actual en el mock.
- Los establecimientos de Experiencias sin dueño quedan exentos (§0.6).

## 7. Front: rutas y pantallas

| Ruta | Quién | Pantalla |
|---|---|---|
| `/admin/membresias` | admin | Membresías y solicitudes: pestañas Pendientes / Vigentes / Por vencer / Todas, filtros (rol, plan, texto), acciones aprobar (con pago), rechazar, cancelar, renovar, asignar directa |
| `/admin/membresias/planes` | admin | Lista y formulario de planes (todos los parámetros de R1, activar/desactivar) |
| `/admin/membresias/configuracion` | admin | Rango de precios e interruptor `exigirMembresia` |
| `/admin/membresias/ingresos` | admin | Resumen e ingresos (tarjetas, serie de 12 meses, por plan y por rol, exportar CSV) |
| `/vendedor/membresia`, `/anfitrion/membresia`, `/profesional/membresia`, `/transportador/membresia` | cada rol | «Mi membresía»: una sola pantalla compartida (`features/membresias/mi-membresia`): estado, vigencia, uso de límites, planes disponibles para su rol con «Solicitar» o «Cambiar de nivel», historial de pagos |
| `/planes` | público | Niveles y precios por rol (solo lectura); enlazada desde el pie, el registro y «Ofrece experiencias» |

- **Menús:** «Membresías» (ícono `Award`) en el menú del admin **en lugar de** «Comisiones»; «Mi membresía» en los cuatro menús de rol (el del vendedor reemplaza «Comisiones»).
- **Aviso global:** `PanelShell` muestra, a los roles con oferta sin membresía activa, una franja «Tu {tienda/establecimiento/ficha} aún no es visible: solicita tu membresía» (o «Tu membresía venció el …») con enlace a «Mi membresía». Con `exigirMembresia = false` no se muestra.
- **Panel del admin:** las tarjetas y gráficos de comisión se reemplazan por los de membresías (MRR, ingresos del mes, activas, por vencer, solicitudes por aprobar). Los reportes cambian «Comisiones» por «Membresías».
- **Insignia «Destacado»** en tarjetas de tienda/producto, de Experiencias y de profesionales cuando `destacado` es `true`.

## 8. Pruebas esperadas

Back: dominio puro (rango de precios, vigencia y estado efectivo, aprobación y renovación, cambio de nivel, límites) y e2e (planes, solicitud, aprobación, pagos, efectos de visibilidad/prioridad/límites en cada módulo, retiro de comisiones, migraciones 0103/0104 con y sin demo). Front: lógica del mock, servicios HTTP, pantallas clave, rutas y roles. Todo pasa `typecheck`, `lint` y `test`.
