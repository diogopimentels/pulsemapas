#!/usr/bin/env bash
# LEGADO: sobe Postgres+Nginx via Docker. O backend atual é SQLite e
# ignora DATABASE_URL — este script NÃO é o caminho de produção.
# VPS: Caddyfile + brasil-mapas.service + SQLite em /opt/brasil_mapas.
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env — edit POSTGRES_PASSWORD before production."
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

DUMP_DIR=${DUMP_DATA_DIR:-../viewer/data}
if [[ ! -f "$DUMP_DIR/catalog.json" ]]; then
  echo "Missing dump at $DUMP_DIR/catalog.json"
  echo "Run: cd ../viewer && python3 dump_catalog.py --images"
  exit 1
fi

docker compose up -d --build db api web
echo "Waiting for API…"
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${HTTP_PORT:-8080}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

docker compose --profile tools run --rm import

echo
echo "Up:  http://SERVER_IP:${HTTP_PORT:-8080}/"
echo "API: http://SERVER_IP:${HTTP_PORT:-8080}/health"
