#!/bin/bash
# Restaurar una copia (copia.sh). Necesita tu clave PRIVADA de age (cópiala al VPS solo para esto y bórrala después).
#   ./restaurar.sh --listar
#   ./restaurar.sh --prueba vframe-2027-01-05.dump.age clave-age.txt   → la restaura en una base APARTE y cuenta filas
#   ./restaurar.sh --de-verdad vframe-2027-01-05.dump.age clave-age.txt → SUSTITUYE la base de Velella (para el editor antes)
set -euo pipefail
cd "$(dirname "$0")"
set -a; source ./copias.env; set +a
modo=${1:-}
if [ "$modo" = "--listar" ]; then rclone lsl "copias:${CUBO}/diarias"; rclone lsl "copias:${CUBO}/semanales"; exit 0; fi
fichero=${2:?indica el fichero (./restaurar.sh --listar)}
clave=${3:?indica el fichero con tu clave privada de age}
carpeta=diarias; rclone lsf "copias:${CUBO}/diarias/${fichero}" | grep -q . || carpeta=semanales
bajar() { rclone cat "copias:${CUBO}/${carpeta}/${fichero}" | age -d -i "$clave"; }
case "$modo" in
  --prueba)
    docker compose exec -T postgres psql -U vframe -d vframe -qc "DROP DATABASE IF EXISTS vframe_prueba_restaurar" -c "CREATE DATABASE vframe_prueba_restaurar"
    bajar | docker compose exec -T postgres pg_restore -U vframe -d vframe_prueba_restaurar --no-owner
    docker compose exec -T postgres psql -U vframe -d vframe_prueba_restaurar -c \
      "SELECT (SELECT count(*) FROM espacios) AS espacios, (SELECT count(*) FROM cuentas) AS cuentas, (SELECT count(*) FROM apps) AS apps"
    docker compose exec -T postgres psql -U vframe -d vframe -qc "DROP DATABASE vframe_prueba_restaurar"
    echo "La copia se restaura bien." ;;
  --de-verdad)
    read -r -p "Esto SUSTITUYE la base de datos de Velella por la copia ${fichero}. Escribe SÍ para seguir: " ok
    [ "$ok" = "SÍ" ] || exit 1
    docker compose stop editor vista
    bajar | docker compose exec -T postgres pg_restore -U vframe -d vframe --clean --if-exists
    docker compose start editor vista
    echo "Restaurada." ;;
  *) echo "Uso: --listar | --prueba <fichero> <clave> | --de-verdad <fichero> <clave>"; exit 1 ;;
esac
