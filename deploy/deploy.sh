#!/usr/bin/env bash
# Деплой SunFly -> https://sunfly.spi.ski
#
# Второй адрес рядом с Firebase, а не вместо него: сборка одна, адресов два.
# Что публикуется — решает единственный список исключений в `firebase.json`,
# он же используется здесь (см. `deploy/asset-excludes.cjs`).
#
# ПЕРЕД ПЕРВЫМ запуском в центральном Caddyfile должен появиться блок
# sunfly.spi.ski (см. Caddyfile.snippet) и быть применён:
#   cd ../Spi.Ski && bash ./synch_to_server.sh --caddy
set -euo pipefail

SERVER="${SERVER:-root@155.212.245.24}"
SSH="ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=30 -o ServerAliveCountMax=20"
HOST="sunfly.spi.ski"
REMOTE="/srv/static/${HOST}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PUBLIC="${ROOT}/public"

# Ассеты весят ~1.3 ГБ до исключений и живут в той же папке, что и сборка.
# Поэтому два прохода: сайт с --delete (без ассетов), ассеты без --delete.
EXCLUDES_FILE="$(mktemp)"
trap 'rm -f "$EXCLUDES_FILE"' EXIT
# --assets: шаблоны от корня источника второго прохода (public/assets/).
node "${ROOT}/deploy/asset-excludes.cjs" --assets > "$EXCLUDES_FILE"

echo "[sunfly] build"
( cd "${ROOT}" && npm run build )

echo "[sunfly] ensure ${REMOTE} on ${SERVER}"
$SSH "$SERVER" "mkdir -p '${REMOTE}' '${REMOTE}/assets'"

echo "[sunfly] site (--delete, ассеты исключены)"
rsync -rlptDz --delete --no-owner --no-group \
  --exclude 'assets/' \
  -e "$SSH" "${PUBLIC}/" "${SERVER}:${REMOTE}/"

echo "[sunfly] assets (без --delete; список исключений из firebase.json)"
rsync -rlptDz --no-owner --no-group \
  --exclude-from="$EXCLUDES_FILE" \
  -e "$SSH" "${PUBLIC}/assets/" "${SERVER}:${REMOTE}/assets/"

echo "[sunfly] verify"
$SSH "$SERVER" "test -s '${REMOTE}/index.html'"
$SSH "$SERVER" "curl -sS -o /dev/null -w 'https %{http_code}\n' https://${HOST}/ 2>/dev/null || true"
echo "[sunfly] done -> https://${HOST}/"
