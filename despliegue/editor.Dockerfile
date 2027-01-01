# Editor de Velella para la nube (NUBE-MINIMA.md §9). Lo construye la CI y lo publica en ghcr.io: el VPS no compila.
#   docker build -f despliegue/editor.Dockerfile -t velella-editor .
# Se configura con variables (despliegue/nube/nube.env.ejemplo). Las herramientas: `npm run nube --silent -- <orden>`.

FROM node:22-bookworm-slim AS construir
WORKDIR /vframe
COPY package.json package-lock.json ./
COPY packages/conector/package.json packages/conector/
COPY packages/modelo/package.json packages/modelo/
COPY packages/runtime/package.json packages/runtime/
COPY packages/editor/package.json packages/editor/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages/conector packages/conector
COPY packages/modelo packages/modelo
COPY packages/editor packages/editor
RUN npm run build -w @velneo-builder/conector \
 && npm run build -w @velneo-builder/modelo \
 && NEXT_TELEMETRY_DISABLED=1 VFRAME_ALMACEN=postgres npm run build -w @velneo-builder/editor

FROM node:22-bookworm-slim
# Enlaza la imagen con el repositorio en ghcr.io (permisos de la CI y página del paquete).
LABEL org.opencontainers.image.source="https://github.com/fran13gml/VFRAME"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 VFRAME_ALMACEN=postgres
WORKDIR /vframe
COPY --from=construir /vframe/node_modules node_modules
COPY --from=construir /vframe/package.json ./
COPY --from=construir /vframe/tsconfig.base.json ./
COPY --from=construir /vframe/packages/conector/package.json packages/conector/
COPY --from=construir /vframe/packages/conector/dist packages/conector/dist
COPY --from=construir /vframe/packages/modelo/package.json packages/modelo/
COPY --from=construir /vframe/packages/modelo/dist packages/modelo/dist
COPY --from=construir /vframe/packages/editor packages/editor
RUN useradd --system --uid 10001 --home /vframe vframe && chown -R vframe /vframe/packages/editor
USER vframe
WORKDIR /vframe/packages/editor
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/entrar').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
# El puerto sale de PORT (3000 por defecto).
CMD ["sh", "-c", "exec node ../../node_modules/next/dist/bin/next start -p ${PORT:-3000}"]
