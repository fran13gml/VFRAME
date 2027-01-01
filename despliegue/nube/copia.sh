#!/bin/bash
# Copia de seguridad de la nube de Velella (NUBE-MINIMA.md §9): volcado de PostgreSQL, CIFRADO con tu clave pública
# de age y subido a Contabo Object Storage. Se guardan 14 diarias y 8 semanales (las del domingo).
# Sin ficheros temporales: el volcado va cifrado directamente a la nube.
#   Cada noche (crontab -e):  17 3 * * * /opt/velella/despliegue/nube/copia.sh >> /var/log/vframe-copias.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"
set -a; source ./copias.env; set +a
: "${AGE_DESTINATARIO:?falta AGE_DESTINATARIO en copias.env}"
fecha=$(date +%F)
nombre="vframe-${fecha}.dump.age"
echo "$(date -Is) copia ${nombre}…"
docker compose exec -T postgres pg_dump -U vframe -d vframe -Fc \
  | age -r "$AGE_DESTINATARIO" \
  | rclone rcat "copias:${CUBO}/diarias/${nombre}"
# Que la copia existe y no está vacía.
tam=$(rclone size --json "copias:${CUBO}/diarias/${nombre}" | sed -E 's/.*"bytes":([0-9]+).*/\1/')
if [ "${tam:-0}" -lt 1000 ]; then echo "$(date -Is) ERROR: la copia ocupa ${tam:-0} bytes" >&2; exit 1; fi
if [ "$(date +%u)" = "7" ]; then rclone copyto "copias:${CUBO}/diarias/${nombre}" "copias:${CUBO}/semanales/${nombre}"; fi
rclone delete --min-age 15d "copias:${CUBO}/diarias"
rclone delete --min-age 57d "copias:${CUBO}/semanales"
echo "$(date -Is) copia hecha (${tam} bytes)"
