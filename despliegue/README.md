# Velella — Publicar y desplegar (modo directo)

> Estado: **implementado el 2026-12-19** (v1). Primer destino: el VPS de Contabo, junto al vServer.
> Se apoya en `ARQUITECTURA-AGENTE-NUBE.md` (§6 manifiesto, §10 publicar, §11 orden: modo directo primero), `VERSIONADO.md` y `VISION-PRODUCTO.md` §10 (Ubuntu, puertos, Caddy).

## 1. Decisiones

| Tema | Decisión |
|---|---|
| Qué se publica | La app **guardada** (si hay cambios sin guardar, no se publica), validada: **con errores no se publica** |
| Versión publicada | Paquete JSON inmutable: número correlativo, nota, autor, fecha, formato del modelo, `runtimeMinimo`, componentes usados, huella del esquema y la definición (app, páginas, formularios, esquema y recursos en base64). **Nunca el `.env`** |
| Firma | **Ed25519** con `node:crypto` (sin dependencias). Clave privada del espacio de trabajo en el editor (`.vframe-firma/privada.pem`, 0600); el servidor solo tiene la **pública** (`VFRAME_CLAVE_PUBLICA`) |
| Envío | **Push** del editor al runtime de producción por HTTPS con **token** (`VFRAME_TOKEN_PUBLICAR`) **y firma**: con el token robado no basta |
| Activación | Validación en el servidor con su `.env` → cambio **atómico** (`ACTUAL`) **sin reiniciar ni perder sesiones**; si la versión no arranca, sigue la anterior |
| Volver atrás | A cualquier versión del historial: si el servidor ya no la guarda, el editor se la vuelve a enviar |
| Servidor | Imagen **Docker** del runtime + **Caddy** en el 443 (Let's Encrypt); vServer en un puerto interno |

**Contradicción señalada y resuelta.** Lo acordado (A4) es que el agente **descarga** versiones (pull) porque el cliente no abre puertos. En modo directo el editor está en el ordenador del desarrollador y no hay nube de la que descargar, así que **envía** (push). El paquete y la firma son los mismos: el agente con pull de más adelante los reutiliza sin cambios.

## 2. Formato del paquete (`modelo/src/publicacion.ts`)

```jsonc
{
  "formato": "1", "app": "art", "version": 7, "nota": "Columna de precio",
  "publicada": "2026-12-19T20:00:00Z", "por": "frankie",
  "modelo": "0.3", "runtimeMinimo": "0.1.0", "componentes": ["rejilla", "seccion"],
  "esquemaHuella": "sha256:…",
  "definicion": { "app": {…}, "paginas": [ … ], "formularios": [ … ], "esquema": {…}, "recursos": { "logo.svg": "<base64>" } },
  "firma": { "algoritmo": "ed25519", "clave": "<huella de la pública>", "valor": "<base64>" }
}
```

- La firma cubre **todo menos la firma**, en **JSON canónico** (claves ordenadas): mismos bytes en el editor y en el servidor.
- `VERSION_RUNTIME` (modelo) es la versión del runtime; un paquete con `runtimeMinimo` mayor se rechaza («actualiza el servidor antes de publicar»).
- Límites: recursos 20 MB, paquete 30 MB.

## 3. Servidor de producción (`runtime/lib/publicadas.ts`)

```
VFRAME_PUBLICADAS/            (en Docker: /srv/vframe = despliegue/datos)
├─ .env                       VELNEO_URL y claves de producción (solo aquí)
├─ APP                        id de la app que sirve este servidor (la fija la primera versión)
├─ ACTUAL                     número de la versión en marcha
├─ versiones/0007.vframe.json paquete firmado tal como llegó
├─ versiones/0007/            su definición desplegada
├─ sesiones/ preferencias/ auditoria/
```

- `GET /api/vf-publicacion` → app, versión en marcha, runtime y versiones guardadas. `POST` → recibir y poner en marcha. `POST /api/vf-publicacion/activar {version}` → volver atrás. Todas con `Authorization: Bearer <token>`; sin token configurado no existen (404); 20 fallos por minuto como máximo.
- Comprobaciones al recibir: formato (Zod) → firma → runtime → app de este servidor → mismo número con otro contenido (409; el mismo contenido se acepta: reintento) → desplegar → **cargar y validar con el `.env` del servidor** → `ACTUAL` → en marcha. Se guardan 10 versiones además de la que está en marcha.
- Al volver atrás se vuelve a verificar la firma del paquete guardado y se despliega de nuevo desde él (la carpeta podría haberse tocado a mano).
- **Identidad estable:** sesiones y preferencias van con la carpeta base, no con la de la versión: publicar no cierra sesiones ni pierde vistas guardadas.
- En producción la definición se carga **una vez** (versión fija) y solo cambia al publicar.
- `/api/salud` responde 503 hasta que hay una versión en marcha.

## 4. Editor (`editor/lib/publicar.ts`, botón **Publicar**)

- **Destinos** por app en `destinos.json` (id, nombre, URL: `https`, o `http` solo a localhost). El **token** se guarda en el `.env` de la app como `VFRAME_DESTINO_<ID>_TOKEN`: nunca en git ni en el navegador.
- **Publicar:**
  1. Pregunta el estado a cada destino elegido. Si alguno no responde, sirve otra app o el token es malo, no se congela nada.
  2. Congela la versión: número mayor que el que tienen los destinos, nota obligatoria, autor (`VFRAME_AUTOR` o el usuario del sistema).
  3. La firma y la guarda en `publicadas/`.
  4. La envía a los destinos.
- **Historial** con «Poner en <destino>» por versión; se ve qué versión está en marcha en cada destino.
- **Clave pública para el servidor:** se copia desde la ventana (con su huella).

## 5. Pruebas

- Modelo: JSON canónico, firma (tocada, clave ajena, clave rota), versiones del runtime.
- Runtime: primera versión, `.env` del servidor, identidad estable, firma, reintento idéntico, número repetido, runtime viejo, otra app, versión que no valida (sigue la anterior), volver atrás, poda.
- Editor: destinos y token en `.env`, congelar (firma, sin `.env`, recursos, formularios, número), errores bloquean, publicar contra un servidor simulado, otra app.
- e2e con un **cuarto servidor** (runtime en modo producción, clave de pruebas fija): publicar dos versiones desde el editor, ver la app en producción y volver atrás; token malo (401); versión manipulada con token bueno (403).
- CI: construye la **imagen Docker** y comprueba que arranca (también probado `next build` + `next start` publicando una versión).

## 6. Guía de instalación: Ubuntu (VPS de Contabo, junto al vServer)

**Requisitos:** Docker con el plugin compose, un **dominio** apuntando a la IP del VPS (p. ej. `app.midominio.es`), y los puertos 80 y 443 libres. El vServer usa hoy el 443 para la API.

1. **vServer a un puerto interno.** En vAdmin, mueve el servicio HTTPS de la API (ruta `/fwk_api`) del 443 a **4443**. Cierra el 4443 en el cortafuegos hacia fuera (`ufw deny 4443`): solo lo usa esta máquina. **[VALIDAR]** si Velneo permite un host sin SSL solo en localhost; si se puede, mejor.
2. **Código y configuración** (en `/opt/velella`):
   ```bash
   git clone https://github.com/fran13gml/VFRAME.git /opt/velella && cd /opt/velella/despliegue
   cp vframe.env.ejemplo vframe.env
   openssl rand -base64 36        # → VFRAME_TOKEN_PUBLICAR en vframe.env
   # VFRAME_CLAVE_PUBLICA: editor → Publicar → «Clave pública para el servidor»
   mkdir -p datos && sudo chown 10001 datos && chmod 700 datos
   ```
3. **Conexión de producción con Velneo** en `datos/.env` (permisos 600, dueño 10001):
   ```
   VELNEO_URL=https://host.docker.internal:4443/fwk_api/
   VELNEO_KEY=<clave del perfil de producción del rol principal>
   # una línea por rol: VELNEO_KEY_ALMACEN=…
   ```
   Para el certificado propio del vServer: copia su certificado a `datos/vserver.crt` y en `vframe.env` pon `NODE_EXTRA_CA_CERTS=/srv/vframe/vserver.crt`. No apagues la comprobación del certificado.
4. **Arrancar:**
   ```bash
   DOMINIO=app.midominio.es docker compose up -d --build
   docker compose logs -f runtime     # «Todavía no hay ninguna versión publicada» es lo normal al principio
   ```
   Caddy obtiene el certificado solo. `https://app.midominio.es/api/salud` dará 503 hasta la primera publicación.
5. **Publicar desde el editor:** Publicar → Añadir destino (`produccion`, `https://app.midominio.es`, el token) → nota → «Publicar versión 1».
6. **Actualizar Velella en el servidor** (runtime nuevo): `git pull && DOMINIO=… docker compose up -d --build`. Las versiones, sesiones y preferencias están en `datos/` y no se pierden.
7. **Copia de seguridad:** la carpeta `datos/` (contiene las claves de Velneo: cifrada y fuera del VPS).

## 7. Pendiente y deuda

- **[VALIDAR] con Velneo real:** API del vServer en 4443 con `host.docker.internal`, certificado propio con `NODE_EXTRA_CA_CERTS`, y una app real publicada de punta a punta.
- La validación al publicar usa el esquema del editor (una sola instancia hoy). Con un Velneo de pruebas distinto del de producción, el servidor tendrá que validar contra **su** esquema (lo hará el agente: `ARQUITECTURA-AGENTE-NUBE.md` §10).
- Comprobar que el runtime conoce los componentes de la versión (hoy solo se mira `runtimeMinimo`).
- Agente con pull, canal y emparejamiento: siguiente fase, con el mismo paquete.
- Imagen más ligera (podar dependencias de desarrollo) cuando haga falta.
