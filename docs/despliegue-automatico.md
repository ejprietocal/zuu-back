# Despliegue automático (GitHub Actions → Easypanel)

Cada `push` a `main` despliega solo, **si el CI pasa**. Un CI rojo no despliega.

```
push a main ──▶ CI (tipos, lint, pruebas, build e imagen Docker) ──▶ job «Desplegar en Easypanel»
                                                      1. espera a que la API corra el último commit de zuu-back
                                                      2. llama al webhook de despliegue de Easypanel
                                                      3. espera a que el sitio sirva este commit (/version.txt)
```

La API (`zuu-back`) hace lo mismo con su CI (lint, pruebas unitarias, e2e y build) y espera a que `GET /api/v1/health`
responda con el commit nuevo en `version`. Como el front espera a la API, **el orden API → front es automático**: aunque
subas los dos repos a la vez, el front no sale antes que la API que necesita.

## Configuración (una sola vez, en cada repo)

1. **Easypanel**: abre la app (la API en `zuu-back`, el sitio en `zuu-front`) → pestaña **Deployments** → copia la URL
   **Deploy webhook** (`https://<tu-easypanel>/api/deploy/…`).
2. **GitHub**: el repo → **Settings → Environments → production → Environment secrets** → `EASYPANEL_DEPLOY_URL` con esa
   URL. Cada repo lleva la de **su** app. (El secret ya existe en los dos repos: si no sabes de qué app es, reemplázalo.)
3. **Easypanel**: en cada app, **apaga «Auto Deploy»** (despliegue automático al hacer *push*). Si queda encendido, Easypanel
   despliega en cada push aunque el CI falle, y dos veces por push.
4. Opcional, **Settings → Environments → production → Environment variables** (solo si cambian los dominios, p. ej. al
   comprar el dominio propio):

   | Variable | Repo | Por defecto | Para qué |
   | --- | --- | --- | --- |
   | `URL_SALUD_API` | los dos | `https://api-zu-agroo.teslo-server-oracle.com/api/v1/health` | Dónde confirmar la versión de la API |
   | `URL_SITIO` | front | `https://zu-agroo.teslo-server-oracle.com` | Dónde confirmar la versión del sitio (`/version.txt`) |
   | `REPO_API` | front | `ejprietocal/zuu-back` | Repo de la API (público) cuyo último commit se espera |
   | `ESPERAR_API` | front | `true` | `false` despliega el front sin esperar a la API |

Sin `EASYPANEL_DEPLOY_URL` el job falla con un mensaje que dice qué falta. Es el mismo esquema de `quotes_back`.

## Día a día

- **Ver el avance**: pestaña **Actions** → la ejecución de **CI** del commit → job **Desplegar en Easypanel**. Muestra qué
  versión responde producción mientras espera.
- **Volver a desplegar** el mismo commit (p. ej. tras cambiar una variable en Easypanel): en esa ejecución, **Re-run** del job
  **Desplegar en Easypanel**, o **Actions → CI → Run workflow** sobre `main` (corre las pruebas y despliega). Para un despliegue a mano sin GitHub sigue sirviendo el botón **Deploy** de Easypanel.
- **Si falla**:
  - «La API no está al día» (front): el CI o el despliegue de la API fallaron. Arregla la API; cuando esté al día, **Re-run**
    del job del front.
  - «La API/El sitio no llegó a la versión nueva»: Easypanel no terminó el despliegue. Mira los registros del despliegue en
    Easypanel (build, migraciones o arranque).
  - «Sin número de versión»: Easypanel no pasó `GIT_SHA` al construir; el despliegue se da por hecho sin poder confirmarlo.

Los `deploy.yml` de cada repo son otra vía, opcional y manual: construyen una **imagen** en GHCR y llaman al mismo webhook.
Solo sirven si la app de Easypanel usa *Source → Docker image*; con *Source → GitHub* (lo actual) no hacen falta.
