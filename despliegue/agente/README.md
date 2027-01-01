# Agente de Velella (junto al vServer del cliente)

El agente sirve las apps publicadas de un cliente en **su** servidor, cada una en su subdominio (`pedidos.cliente.es`), con las claves de Velneo que solo tiene ese servidor. Se conecta él a la nube cada 30 segundos: **el cliente no abre puertos hacia la nube**, y si la nube cae, las apps siguen funcionando. Diseño: `NUBE-MINIMA.md` §13.

Requisitos: Linux con Docker y el plugin compose, los puertos **80 y 443** libres en ese servidor, y el vServer con la ruta «Apirest instancia» en un puerto interno (p. ej. 4443, como en la nube).

## 1. Código para emparejar

En la nube: menú de tu cuenta → **Agentes** → «Añadir un agente» → nombre → «Crear código». Sirve una vez y caduca en 10 minutos.

## 2. Instalar

```bash
sudo mkdir -p /opt/velella-agente && cd /opt/velella-agente
# Estos tres ficheros del repo (despliegue/agente): docker-compose.yml, Caddyfile y env.ejemplo
cp env.ejemplo .env && chmod 600 .env && nano .env      # NUBE y EMAIL_AVISOS
sudo mkdir -p datos && sudo chown 10001 datos && sudo chmod 700 datos
docker compose pull
docker compose run --rm agente emparejar ABCD-EFGH-JKLM
docker compose up -d
```

`emparejar` guarda en `datos/agente.json` la credencial del agente y la clave de firma de tu espacio: el agente **solo** pondrá en marcha versiones firmadas por tu espacio.

## 3. Cada app

1. **DNS:** el subdominio de la app (registro A) apunta a la IP de este servidor.
2. **En el editor:** Publicar → «Servir en un agente» → este agente y el subdominio. Si la app ya tiene versiones, el agente descarga la última en su siguiente vuelta; si no, al publicar.
3. **Claves de producción** en este servidor (las dice el panel «Preparar Velneo» de la app; modelo en `app.env.ejemplo`):
   ```bash
   sudo mkdir -p datos/apps/<app> && sudo nano datos/apps/<app>/.env
   sudo chown -R 10001 datos/apps && sudo chmod 600 datos/apps/<app>/.env
   ```
   Se leen en cada petición: no hace falta reiniciar.
4. Abre `https://<subdominio>`: el primer acceso tarda unos segundos (Caddy pide su certificado).

## Comprobar

```bash
docker compose run --rm agente estado       # qué apps sirve, en qué subdominio y qué versión
docker compose logs -f agente               # cada vuelta con la nube
```

En la nube, «Agentes» muestra cuándo se vio por última vez a cada agente y qué versión tiene de cada app.

## Seguridad

- La credencial del agente (en `datos/agente.json`) solo sirve para leer **sus** despliegues. Si se pierde el servidor, quita el agente en la nube.
- Las claves de Velneo (`datos/apps/*/.env`) nunca salen de este servidor.
- Caddy solo pide certificados para los subdominios de sus apps.

**[VALIDAR]** en un servidor real: Let's Encrypt «on demand» y el acceso del contenedor al vServer por `host.docker.internal`.
