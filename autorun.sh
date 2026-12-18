#!/usr/bin/env bash
# JS Sandbox Bypass Exercises — arranque en una sola línea.
# Uso: ./autorun.sh   (o  PORT=9090 ./autorun.sh)
set -euo pipefail
cd "$(dirname "$0")"

echo "==> Instalando dependencias de los ejercicios (si faltan)..."
for d in exercises/*/; do
  if [ -f "$d/package.json" ] && [ ! -d "$d/node_modules" ]; then
    echo "    npm install -> $d"
    (cd "$d" && npm install --no-audit --no-fund)
  fi
done

echo "==> Hub en http://localhost:${PORT:-8080} (los niveles se crean bajo demanda)"
exec node server.js
