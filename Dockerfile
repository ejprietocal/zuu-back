# zuu-back · API de Zu Agro (NestJS) lista para Easypanel. Escucha en el puerto 3000.
#
# Variables de entorno (ver .env.example y docs de despliegue):
#   DATABASE_URL            postgres://usuario:clave@host:5432/base   (o DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME)
#   JWT_ACCESS_SECRET       secreto aleatorio de 32+ caracteres
#   JWT_REFRESH_SECRET      otro secreto distinto, de 32+ caracteres
#   CORS_ORIGINS            dominio(s) del front, separados por coma (p. ej. https://zuu.tudominio.com)
#   SEED_ON_START           true = además de migrar, siembra los datos de demostración si la base está vacía
#   INCLUIR_DATOS_DEMO      false = base real, sin datos de demostración (desde el primer arranque; ver docs/lanzamiento.md)
# Al arrancar, el contenedor aplica las migraciones pendientes (docker-entrypoint.sh).
# Primer administrador (desde la consola del contenedor): cd /app && node dist/database/cli/crear-admin.js

# ---- 1) Compilar ----
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

# ---- 2) Ejecutar ----
FROM node:22-alpine AS runtime
# Commit con el que se construyó (Easypanel lo pasa al construir desde GitHub). Lo muestra GET /api/v1/health como
# `version`: así el despliegue automático (ci.yml → desplegar) confirma que producción ya corre el commit nuevo.
ARG GIT_SHA=dev
LABEL org.opencontainers.image.revision="$GIT_SHA"
ENV NODE_ENV=production \
    PORT=3000 \
    GIT_SHA=$GIT_SHA
WORKDIR /app

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" >/dev/null || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
