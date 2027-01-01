# Runtime de producción de Velella (PUBLICAR-Y-DESPLEGAR.md). Sirve solo las versiones publicadas desde el editor.
#   docker build -f despliegue/runtime.Dockerfile -t velella-runtime .
# Se configura con variables de entorno (ver despliegue/vframe.env.ejemplo) y un volumen en /srv/vframe.

FROM node:22-bookworm-slim AS construir
WORKDIR /vframe
# Dependencias primero (capa que se reutiliza mientras no cambie el package-lock).
COPY package.json package-lock.json ./
COPY packages/conector/package.json packages/conector/
COPY packages/modelo/package.json packages/modelo/
COPY packages/runtime/package.json packages/runtime/
COPY packages/editor/package.json packages/editor/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/conector packages/conector
COPY packages/modelo packages/modelo
COPY packages/runtime packages/runtime
RUN npm run build -w @velneo-builder/conector \
 && npm run build -w @velneo-builder/modelo \
 && NEXT_TELEMETRY_DISABLED=1 npm run build -w @velneo-builder/runtime

FROM node:22-bookworm-slim
# Enlaza la imagen con el repositorio en ghcr.io (permisos de la CI y página del paquete).
LABEL org.opencontainers.image.source="https://github.com/fran13gml/VFRAME"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 VFRAME_PUBLICADAS=/srv/vframe PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /vframe
COPY --from=construir /vframe/node_modules node_modules
COPY --from=construir /vframe/package.json ./
COPY --from=construir /vframe/packages/conector/package.json packages/conector/
COPY --from=construir /vframe/packages/conector/dist packages/conector/dist
COPY --from=construir /vframe/packages/modelo/package.json packages/modelo/
COPY --from=construir /vframe/packages/modelo/dist packages/modelo/dist
COPY --from=construir /vframe/packages/runtime packages/runtime
# Órdenes del agente (docker compose run --rm agente emparejar <CÓDIGO> · estado).
RUN printf '#!/bin/sh\nexec node /vframe/packages/runtime/scripts/agente.mjs emparejar "$@"\n' > /usr/local/bin/emparejar \
 && printf '#!/bin/sh\nexec node /vframe/packages/runtime/scripts/agente.mjs estado "$@"\n' > /usr/local/bin/estado \
 && chmod 755 /usr/local/bin/emparejar /usr/local/bin/estado
# Usuario sin privilegios; el volumen de versiones y preferencias, suyo.
RUN useradd --system --uid 10001 --home /srv/vframe vframe && mkdir -p /srv/vframe && chown -R vframe /srv/vframe
USER vframe
VOLUME ["/srv/vframe"]
WORKDIR /vframe/packages/runtime
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:3000/api/vf-publicacion').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["node", "../../node_modules/next/dist/bin/next", "start", "-p", "3000"]
