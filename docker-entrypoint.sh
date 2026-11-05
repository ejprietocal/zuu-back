#!/bin/sh
# Arranque del contenedor: aplica las migraciones pendientes y, opcionalmente, siembra los datos de demostración.
set -eu

echo "→ Aplicando migraciones…"
node dist/database/cli/migrate.js up

if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "→ Sembrando datos de demostración (solo si la base está vacía)…"
  node dist/database/cli/seed.js --si-vacia
fi

echo "→ Iniciando la API en el puerto ${PORT:-3000}…"
exec "$@"
