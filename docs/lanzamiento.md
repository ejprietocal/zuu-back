# Lanzamiento de Zu Agro: de la demostración a la plataforma real

Esta guía explica, paso a paso y sin dar por hecho que sabes programar, cómo pasar Zu Agro de la **demostración** que hoy está
publicada a la **plataforma real**, con usuarios de verdad. Es la misma en los dos repositorios (`zuu-back/docs/lanzamiento.md` y
`zuu-front/docs/lanzamiento.md`).

> **Decisión vigente: «preparar y activar luego».** El código ya está listo para el lanzamiento, pero producción sigue mostrando
> la demostración (`https://zu-agroo.teslo-server-oracle.com`) hasta que el grupo compre el dominio y el dueño decida activarlo.
> Nada de lo que está aquí se ha hecho todavía en el servidor.

Cuando un paso diga «pídele a quien programa», es porque hay que cambiar código y volver a desplegar; todo lo demás se hace desde
el panel de Easypanel, desde el proveedor del dominio o desde el panel de administración de Zu Agro.

---

## Resumen (lista para marcar)

- [ ] 1. Resolver los pendientes que **bloquean** el lanzamiento (términos, política de datos, contacto, planes) — sección 1.
- [ ] 2. Comprar el dominio y crear sus registros DNS — sección 2.
- [ ] 3. Sacar una copia de seguridad de la base de la demostración — sección 3.
- [ ] 4. Crear una **base de datos nueva y vacía** (no borrar filas de la actual) — sección 4.
- [ ] 5. Configurar y desplegar la API con sus variables — sección 5.
- [ ] 6. Crear el primer administrador con el comando `crear-admin` — sección 6.
- [ ] 7. Configurar y desplegar el front con sus variables — sección 7.
- [ ] 8. Crear los planes de membresía y la configuración desde el panel — sección 8.
- [ ] 9. Hacer la comprobación final — sección 9.

---

## 1. Pendientes que bloquean el lanzamiento (no técnicos)

Sin esto no se debe abrir la plataforma al público, aunque técnicamente funcione:

| Pendiente | Qué hay hoy | Qué falta |
| --- | --- | --- |
| **Términos y condiciones** | No existen en la plataforma y el registro no pide aceptarlos. | Redactarlos (idealmente con un abogado): qué es Zu Agro, que la venta es entre comprador y vendedor, que la membresía es el único cobro, reglas de publicación, suspensión de cuentas, responsabilidades. Luego, pídele a quien programa una página pública y la casilla «Acepto» en el registro. |
| **Política de tratamiento de datos personales** (Ley 1581 de 2012 y sus decretos reglamentarios) | No hay política publicada. Solo el formulario de Experiencias pide autorizar el uso de los datos para responder esa solicitud. | Redactar la política: quién es el responsable (razón social, NIT, dirección, correo), qué datos se recogen (nombre, correo, teléfono, municipio, finca), para qué se usan, los derechos del titular (conocer, actualizar, rectificar, suprimir y revocar la autorización), el canal y los plazos para atender consultas y reclamos. Publicarla y pedir la autorización en el registro (pídele a quien programa). Consulta con un abogado si la empresa debe inscribir sus bases de datos en el Registro Nacional de Bases de Datos de la Superintendencia de Industria y Comercio (depende del tamaño de la empresa). |
| **Datos de contacto oficiales** | El bloque «Contacto» del pie de página está vacío y no se muestra. | Definir el correo y el WhatsApp oficiales de Zu Agro y pedirle a quien programa que los ponga en `zuu-front/src/app/core/config/contacto.ts`. Ese correo es también el canal para la política de datos y para soporte. |
| **Recuperación de contraseña** | La pantalla «¿Olvidaste tu contraseña?» dice que envía un enlace, pero **no se envía ningún correo** (la API no tiene servicio de correo). | Decidir antes de abrir: o se implementa el envío de correos (pídele a quien programa; hace falta un proveedor de correo), o se anuncia un canal manual (WhatsApp o correo de soporte). Las cuentas de administrador sí se pueden recuperar con el comando de la sección 6. |
| **Planes y precios de membresía** | La base nueva arranca **sin planes**. | Decidir nombres, precios mensuales (hoy el rango permitido es de $19.900 a $39.900; se puede cambiar en el panel), a qué roles aplica cada uno y qué incluye. Se crean en la sección 8. |
| **Cómo se cobran las membresías** | El administrador registra los pagos a mano (transferencia, Nequi, Daviplata, efectivo o cortesía). | Definir las cuentas donde se recibe el dinero y cómo se avisa al aliado. |
| **Dominio** | Aún no se ha comprado. | Comprarlo (sección 2). |

---

## 2. Dominio y DNS

1. **Compra el dominio** en un registrador (por ejemplo, un dominio `.co` o `.com.co`). En esta guía se usa `tudominio.co` como
   ejemplo: cámbialo siempre por el real.
2. **Decide las direcciones.** La recomendación es:
   - Sitio (front): `https://tudominio.co` (y `https://www.tudominio.co`, que puede apuntar al mismo sitio).
   - API: `https://api.tudominio.co`.
3. **Crea los registros DNS** en el panel del registrador (sección «DNS» o «Zona DNS»). Necesitas la **IP pública del servidor**
   donde está Easypanel (la ves en el panel de Easypanel o te la da quien administra el servidor):

   | Tipo | Nombre | Valor |
   | --- | --- | --- |
   | A | `@` (el dominio solo) | IP del servidor |
   | A | `www` | IP del servidor |
   | A | `api` | IP del servidor |

4. **Espera la propagación**: suele tardar minutos, a veces unas horas. Puedes comprobarla con cualquier «verificador de DNS» en
   línea: los tres nombres deben responder con la IP del servidor.
5. **HTTPS**: no hay que comprar certificados. Cuando agregues el dominio a cada servicio en Easypanel (secciones 5 y 7) con
   HTTPS activado, Easypanel pide uno gratis (Let's Encrypt) por su cuenta. Si usas Cloudflare delante del servidor, configura
   el modo SSL «Full (strict)».

---

## 3. Copia de seguridad de la demostración

Aunque la demostración no se va a borrar, saca una copia antes de tocar cualquier cosa:

- Si el servicio Postgres de Easypanel tiene configuradas las copias de seguridad («Backups»), lanza una manual.
- Si no, abre la **consola** del servicio Postgres de la demostración y ejecuta (cambia `<usuario>` y `<base>` por los del
  servicio):

  ```bash
  pg_dump -Fc -U <usuario> <base> > /tmp/respaldo-demostracion.dump
  ```

  y descarga el archivo o pídele a quien administra el servidor que lo guarde fuera del contenedor.

---

## 4. Base de datos nueva y vacía

**No borres filas de la base de la demostración.** Tiene 134 usuarios ficticios con una contraseña pública (`demo1234`), cientos
de pedidos, fotos y el registro de las migraciones de demostración; vaciarla a mano deja restos y es fácil equivocarse. Una base
nueva arranca limpia y la demostración queda intacta por si hay que volver atrás.

1. En Easypanel, dentro del proyecto: **+ Service → Postgres**. Llámalo, por ejemplo, `db-produccion`, con una contraseña larga
   y aleatoria.
2. Abre el servicio y copia su **URL de conexión interna** (forma `postgres://usuario:clave@proyecto_db-produccion:5432/base`).
   Es el valor de `DATABASE_URL` de la sección 5. No la compartas por chat ni la pegues en documentos.
3. No hace falta crear tablas: la API las crea sola al arrancar.

---

## 5. La API (zuu-back)

Lo más seguro es crear **servicios nuevos** para producción (por ejemplo `api` y `web` en un proyecto `zu-agro`) y dejar
los de la demostración como están hasta que todo funcione. Si prefieres reutilizar los servicios de la demostración, cambia sus
variables tal como se indica aquí (y su base deja de ser la de la demostración).

1. **+ Service → App**, fuente GitHub: repositorio `zuu-back`, rama `main`, método **Dockerfile** (igual que la demostración;
   detalle en `docs/despliegue-easypanel.md` del front).
2. **Variables de entorno** (pestaña «Environment»). Copia esta lista y cambia los valores:

   ```env
   DATABASE_URL=postgres://usuario:clave@proyecto_db-produccion:5432/base
   JWT_ACCESS_SECRET=<secreto nuevo de 32 o más caracteres>
   JWT_REFRESH_SECRET=<otro secreto nuevo, distinto del anterior>
   CORS_ORIGINS=https://tudominio.co,https://www.tudominio.co
   INCLUIR_DATOS_DEMO=false
   SEED_ON_START=false
   BCRYPT_ROUNDS=12
   ```

   | Variable | Valor en producción | Para qué sirve |
   | --- | --- | --- |
   | `DATABASE_URL` | La URL interna de la base **nueva** (sección 4) | Dónde guarda la API los datos. |
   | `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` | Dos secretos **nuevos** (no los de la demostración), distintos entre sí, de 32 o más caracteres | Firman las sesiones. Genéralos en un computador con `openssl rand -hex 32` (una vez para cada uno) o pídeselos a quien programa. Si faltan o son cortos, la API no arranca y lo dice en el registro. |
   | `CORS_ORIGINS` | Las direcciones exactas del sitio, separadas por coma, con `https://`, sin barra final | Solo esas páginas pueden hablar con la API. Si el sitio responde con y sin `www`, pon las dos. |
   | `INCLUIR_DATOS_DEMO` | `false` | **Obligatorio desde el primer arranque.** Sin ella, la base nueva se llena con la demostración. Si se te olvidó, borra la base nueva y empieza la sección 4 otra vez. |
   | `SEED_ON_START` | `false` (o no ponerla) | Si fuera `true`, cargaría usuarios de prueba. |
   | `BCRYPT_ROUNDS` | `12` | Qué tan costoso es descifrar una contraseña robada. Por defecto es `10`. |
   | `TRUST_PROXY` | No hace falta (vale `1` en producción) | Para que el límite de intentos de inicio de sesión vea la IP real de cada persona. |
   | `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL` | Opcionales (`900` y `604800`) | Duración de la sesión en segundos: 15 minutos y 7 días. |
   | `THROTTLE_LOGIN_LIMIT`, `THROTTLE_GENERAL_LIMIT`, `THROTTLE_CONTACTOS_LIMIT`, `THROTTLE_SOLICITUDES_LIMIT`, `THROTTLE_EVENTOS_LIMIT` | Opcionales | Límites de peticiones por minuto y por IP (los valores por defecto sirven para empezar). |

   `NODE_ENV=production` y `PORT=3000` ya vienen en la imagen. **No hay variables de correo**: la API todavía no envía correos
   (ver la sección 1).

3. **Dominio** (pestaña «Domains»): agrega `api.tudominio.co`, puerto **3000**, con HTTPS.
4. **Deploy.** En el registro («Logs») debe aparecer, entre otras:

   ```
   → Aplicando migraciones…
   Migración aplicada: 0001_inicial
   …
   Migración aplicada: 0009_datos_referencia
   …
   Migración aplicada: 0107_marca_zu_agro
   → Iniciando la API en el puerto 3000…
   ```

   Si ves `Migración aplicada: 0100_datos_demo`, la variable `INCLUIR_DATOS_DEMO=false` no estaba: detén la API, borra la base
   nueva, créala otra vez y vuelve a desplegar.
5. **Comprueba**: abre `https://api.tudominio.co/api/v1/health`; debe decir `"estado":"ok"` y `"baseDeDatos":"ok"`.

### Qué trae la base nueva

Con `INCLUIR_DATOS_DEMO=false` la base queda lista para operar, sin un solo dato ficticio:

- Los 6 roles (comprador, vendedor, administrador, transportador, profesional y anfitrión) con sus permisos.
- 23 departamentos y 153 municipios con su código DANE (los que ha usado la plataforma hasta hoy) y las 7 categorías del
  marketplace (avicultura, ganadería, porcicultura, piscicultura, agricultura, maquinaria y agroindustria). Si falta un
  municipio o una categoría, pídele a quien programa que lo agregue con una migración nueva.
- La configuración de membresías con el rango de precios de $19.900 a $39.900 y «Exigir membresía» **encendido**.
- **Ningún** usuario, tienda, producto, pedido, plan de membresía ni establecimiento: el primer usuario es el administrador de la
  sección 6.

---

## 6. Crear el primer administrador

El registro público solo crea compradores, vendedores, anfitriones y transportadores; el primer administrador se crea con un
comando que trae la propia API.

1. En Easypanel abre el servicio de la **API** de producción → pestaña **Console** (consola o terminal del contenedor).
2. Escribe:

   ```bash
   cd /app && node dist/database/cli/crear-admin.js
   ```

3. Responde lo que pregunta:

   ```
   Crear administrador de Zu Agro
   Base de datos: base en proyecto_db-produccion:5432

   Nombre completo: Marcela Quintero
   Correo electrónico: marcela@tudominio.co
   Contraseña (mínimo 8 caracteres; no se ve al escribirla):
   Repite la contraseña:
   Administrador creado: Marcela Quintero <marcela@tudominio.co>.
   Municipio: Bogotá D.C. (Bogotá D.C.) (para otro, repite el comando con ADMIN_MUNICIPIO=<código DANE o nombre>).
   Ya se puede iniciar sesión en Zu Agro con ese correo y la contraseña que escribiste.
   ```

   La contraseña **no se ve mientras la escribes** (es normal) y el comando nunca la muestra ni la guarda en claro. Usa una
   contraseña larga y única (no la de la demostración). Revisa que la línea «Base de datos» sea la base nueva.

**Si la consola no permite escribir respuestas** (el comando dice «No hay una terminal para preguntar los datos»), pásale los datos
en la misma línea. Ojo: así la contraseña queda escrita en la orden, por eso es la segunda opción; no la guardes como variable
permanente del servicio:

```bash
cd /app && ADMIN_NOMBRE='Marcela Quintero' ADMIN_EMAIL='marcela@tudominio.co' ADMIN_PASSWORD='<contraseña>' node dist/database/cli/crear-admin.js
```

Más cosas que conviene saber:

- **Se puede repetir sin miedo.** Con los mismos datos dice «no hubo cambios». Con el mismo correo y otra contraseña (o otro
  nombre) la actualiza: así se **recupera el acceso** de un administrador que olvidó su contraseña.
- **Municipio**: por defecto queda en Bogotá D.C.; para otro agrega `ADMIN_MUNICIPIO=05001` (código DANE) o
  `ADMIN_MUNICIPIO=Medellín` antes de `node`.
- **Correo ya registrado como comprador**: la cuenta pasa a ser administradora (una cuenta tiene un solo rol, así que deja de
  ser compradora). Si el correo es de un vendedor, anfitrión, profesional o transportador, el comando se niega, porque esa cuenta
  perdería su tienda, establecimiento o ficha: usa otro correo.
- Si dice que faltan las migraciones, la API no ha terminado de arrancar o la `DATABASE_URL` apunta a otra base.
- En un computador con el código (desarrollo) el mismo comando es `npm run admin:crear`.

---

## 7. El sitio (zuu-front)

1. **+ Service → App**, fuente GitHub: repositorio `zuu-front`, rama `main`, método **Dockerfile**.
2. **Variables de entorno**:

   ```env
   API_URL=https://api.tudominio.co/api/v1
   SITE_URL=https://tudominio.co
   MOSTRAR_DEMO=false
   USAR_MOCKS=false
   ```

   | Variable | Valor en producción | Para qué sirve |
   | --- | --- | --- |
   | `API_URL` | `https://api.tudominio.co/api/v1` (con `/api/v1`, sin barra final) | Dónde está la API. |
   | `SITE_URL` | `https://tudominio.co` (sin barra final) | La dirección pública del sitio: la usan la vista previa al compartir enlaces, `robots.txt` y `sitemap.xml`. |
   | `MOSTRAR_DEMO` | `false` | Quita del inicio de sesión los accesos «Entrar como (demostración)» y la contraseña pública, y los textos de «maqueta» y «datos de ejemplo» de «Mi finca». |
   | `USAR_MOCKS` | `false` | Usa la API real (con `API_URL` ya es así; ponerla deja claro que no hay datos simulados). |

   El sitio lee estas variables cada vez que arranca: cambiarlas solo pide reiniciar el servicio, no reconstruirlo.
3. **Dominio**: agrega `tudominio.co` (y `www.tudominio.co`), puerto **8080**, con HTTPS.
4. **Deploy** y abre `https://tudominio.co`.

---

## 8. Primeros pasos en el panel de administración

Inicia sesión en `https://tudominio.co/auth/login` con el correo y la contraseña del administrador. Entrarás a `/admin/panel`.

1. **Membresías → Configuración** (`/admin/membresias/configuracion`): revisa el rango de precios y decide si **exiges membresía**.
   Con «Exigir membresía» encendido (así arranca), una tienda, un establecimiento o una ficha de profesional **solo aparece en
   los listados públicos si su dueño tiene una membresía vigente**. Como al principio no hay planes ni membresías, nadie
   aparecería: o creas los planes antes de invitar a los aliados, o apagas la exigencia durante el arranque y la enciendes cuando
   todos tengan su membresía.
2. **Membresías → Planes** (`/admin/membresias/planes`): crea los planes decididos en la sección 1 (nombre, precio mensual,
   roles a los que aplica, prioridad en los resultados, insignia «Destacado», límites de publicaciones y fotos, video).
3. **Aliados** (`/admin/aliados`): cada vendedor que se registra queda «pendiente»; apruébalo para que su tienda se vea.
4. **Experiencias** y **Profesionales**: publica o verifica los establecimientos y las fichas cuando estén completos.
5. **Membresías**: aprueba las solicitudes y registra los pagos a medida que lleguen.

---

## 9. Comprobación final

- [ ] `https://api.tudominio.co/api/v1/health` responde `ok`.
- [ ] `https://tudominio.co/config.json` muestra `"apiUrl":"https://api.tudominio.co/api/v1"`, `"usarMocks":false` y
      `"mostrarDemo":false`.
- [ ] El inicio de sesión **no** muestra «Entrar como (demostración)» ni la contraseña `demo1234`.
- [ ] `admin@demo.zuagroo.test` con `demo1234` **no** entra (esa cuenta no existe en la base nueva).
- [ ] El administrador entra y ve el panel.
- [ ] Al registrarte como comprador, la lista de municipios trae los 153 y la de categorías las 7.
- [ ] Un vendedor de prueba se registra, el administrador lo aprueba y su tienda aparece (con la membresía que corresponda).
      Al terminar, desactiva esa cuenta de prueba desde **Usuarios**.
- [ ] En el navegador (herramientas de desarrollo, pestaña Red) no hay errores de CORS.
- [ ] `https://tudominio.co/robots.txt` termina en `Sitemap: https://tudominio.co/sitemap.xml`.
- [ ] Al compartir `https://tudominio.co` por WhatsApp se ve la tarjeta de Zu Agro.

---

## 10. Si algo sale mal

- **Volver a la demostración**: la base y los servicios de la demostración siguen intactos. Mientras no se arregle, deja el
  dominio apuntando a la demostración o apaga los servicios nuevos.
- **La API se reinicia una y otra vez**: mira el registro; casi siempre es una variable que falta (`JWT_…`, `DATABASE_URL`) o
  mal escrita. El mensaje dice cuál.
- **«No pudimos cargar la información» en el sitio**: revisa `CORS_ORIGINS` (debe coincidir exactamente con la dirección del
  sitio) y `API_URL`.
- **Te equivocaste al crear el administrador**: repite el comando con el mismo correo y los datos correctos.
- **Nunca** ejecutes la reversión de migraciones (`migrate.js down`) en la base de producción.

---

## Pendientes técnicos conocidos

No impiden publicar, pero conviene tenerlos presentes (detalle en el README de `zuu-back`):

- La recuperación de contraseña no envía correos (ver la sección 1).
- La documentación técnica de la API (`/api/docs`) queda pública.
- Una sesión no se puede cerrar a distancia: si desactivas un usuario, conserva el acceso hasta 15 minutos.
- No se suben fotos: las imágenes se ponen por enlace.
- «Mi finca» (agrogestión) guarda los datos solo en el navegador de cada productor; revisa con el equipo qué otros módulos
  siguen en versión preliminar antes de anunciarlos.
- Los municipios son 153, no los más de 1.100 de Colombia.
