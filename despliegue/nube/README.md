# La nube de Velella en el VPS (N1.4)

En un solo `docker compose`: **PostgreSQL**, el **editor**, la **vista previa** y **Caddy** (HTTPS automático). Va en el mismo VPS que el vServer, con límites de memoria y CPU para no quitarle recursos a Velneo. Diseño en `NUBE-MINIMA.md` §9.

- `https://editor.TUDOMINIO`: el editor.
- `https://vista.TUDOMINIO`: la vista previa, una por persona y app. Va en otro subdominio para que el código de una app no pueda tocar la sesión del editor.
- `https://app.TUDOMINIO`: la app **publicada** (runtime de producción). Sirve una app; su conexión con Velneo de producción está solo en este servidor (`produccion.env`).
- Las imágenes las construye GitHub (CI) y se publican en `ghcr.io/fran13gml/velella-editor` y `velella-runtime`. **El VPS no compila nada.**
- **Copias de seguridad:** se hacen cada noche, cifradas con tu clave, y se suben a Contabo Object Storage.

## 0. Antes de empezar (una vez)

1. **Dominio.** Cómpralo y crea tres registros **A** que apunten a la IP del VPS: `editor`, `vista` y `app`.
2. **Imágenes públicas.** Tras la primera subida a `main` con la CI en verde, haz esto con los dos paquetes, `velella-editor` y `velella-runtime`:
   - entra en GitHub → tu perfil → **Packages** → el paquete;
   - pulsa **Package settings** → **Change visibility** → **Public**.

   Así el VPS los descarga sin token. El código ya es público.
3. **Contabo Object Storage.** En el panel de Contabo:
   - contrata Object Storage en una región de la UE;
   - crea un cubo (*bucket*) llamado `vframe-copias`;
   - saca las credenciales S3: *Access Key* y *Secret Key*, y la dirección (*endpoint*) de tu región.

## 1. Docker y cortafuegos

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo ufw status
```
Si `ufw` está inactivo, abre primero **tu puerto SSH** y después el resto:
```bash
sudo ufw allow 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 690/tcp && sudo ufw enable
```

## 2. Código y configuración

```bash
sudo git clone https://github.com/fran13gml/VFRAME.git /opt/velella
cd /opt/velella/despliegue/nube
sudo cp nube.env.ejemplo .env && sudo chmod 600 .env
openssl rand -hex 24      # → PG_CLAVE_DUENO
openssl rand -hex 24      # → PG_CLAVE_EDITOR
openssl rand -base64 32   # → VFRAME_CLAVE_MAESTRA  (¡guárdala también en tu gestor de contraseñas!)
openssl rand -hex 32      # → VFRAME_SECRETO_VISTA
sudo nano .env            # DOMINIO, EMAIL_AVISOS y las cuatro de arriba
```
**Sin `VFRAME_CLAVE_MAESTRA` no se pueden leer las claves de desarrollo guardadas.** Si se pierde, habrá que volver a poner la conexión de cada app.

## 3. Liberar el 443: la API del vServer a un puerto interno

Hoy la API está en el 443, que es donde tiene que ir Caddy.
1. En **vAdmin**, mueve el servicio HTTPS de la ruta `/fwk_api` al puerto **4443**.
2. Que solo lleguen el propio VPS y los contenedores:
   ```bash
   sudo ufw allow from 172.16.0.0/12 to any port 4443 proto tcp   # la red de Docker [VALIDAR]
   sudo ufw deny 4443/tcp
   ```
3. Copia el certificado del vServer (lo pegarás en el editor, en el paso 6):
   ```bash
   openssl s_client -connect 127.0.0.1:4443 -showcerts </dev/null 2>/dev/null | openssl x509
   ```

## 4. Arrancar y crear tu cuenta

Todo desde `/opt/velella/despliegue/nube`. Primero, el token de la app publicada (Compose lo exige en `.env` para cualquier orden) y su fichero de conexión:
```bash
echo "APP_TOKEN_PUBLICAR=$(openssl rand -hex 32)" >> .env
cp produccion.env.ejemplo produccion.env
```
Después:
```bash
sudo docker compose pull
sudo docker compose up -d postgres
sudo docker compose run --rm editor npm run nube --silent -- migrar
sudo docker compose run --rm editor npm run nube --silent -- espacio "Nombre de tu empresa"   # → id del espacio
```

**La app publicada (`app.TUDOMINIO`)**: la clave pública de firma del espacio y el certificado del vServer en su conexión de producción, que vive solo en este servidor:
```bash
echo "APP_CLAVE_PUBLICA=$(sudo docker compose run --rm editor npm run nube --silent -- clave-publica <id-del-espacio> | tail -1)" >> .env
CA=$(openssl s_client -connect 127.0.0.1:4443 -showcerts </dev/null 2>/dev/null | openssl x509 | base64 -w0)
sed -i "s|^VELNEO_CA=.*|VELNEO_CA=$CA|" produccion.env
chown 10001 produccion.env && chmod 600 produccion.env
```
- La clave pública hace que el runtime solo acepte versiones firmadas por tu editor.
- La clave del perfil de **producción** de Velneo (`VELNEO_KEY=`) se pone más adelante, cuando tengas la app: `sudo nano produccion.env` y después `sudo docker compose up -d app`. El runtime corre con el usuario 10001 (sin privilegios): por eso el fichero es suyo.
- `produccion.env` tiene que existir antes de arrancar: si no, Docker crearía una carpeta con ese nombre.

**Tu cuenta y arrancar:**
```bash
sudo docker compose run --rm editor npm run nube --silent -- propietario tu@email.es "Tu nombre" <id-del-espacio>   # → enlace
sudo docker compose up -d
```
Abre el enlace (sirve una vez y dura 1 hora), pon tu contraseña y entra. Después, si quieres, activa el segundo factor en **Mi cuenta**.

**Publicar** (cuando tengas una app): en la app → **Publicar** → **Añadir destino**:
- Dirección: `http://app:3000` (la red interna: la versión no sale a internet);
- Token: el de `APP_TOKEN_PUBLICAR` (`sudo grep APP_TOKEN .env`).

Después, nota y **Publicar versión 1**. La app queda en `https://app.TUDOMINIO`.

## 5. Pasar tus apps a la nube

1. En Windows, sobre la carpeta `C:\VFRAME-apps` (o sobre la carpeta de una app): clic derecho → **Comprimir en archivo ZIP**.
2. En el editor: **Importar un .zip**. Se pasa todo:
   - la definición y el esquema;
   - la conexión de desarrollo (viaja por HTTPS y se guarda cifrada);
   - las imágenes, las versiones, el diario, el historial y las propuestas.

   Lo que ya existe en el espacio no se toca.

## 6. La conexión de cada app con el vServer

En el editor, en cada app: **Velneo → Probar conexión → Cambiar la conexión**:
- Dirección: `https://host.docker.internal:4443/fwk_api`;
- Certificado: **Confiar en el certificado propio**, y pega lo que sacaste en el paso 3.

Después, **Probar otra vez**: todo en verde.

## 7. Copias de seguridad

```bash
sudo apt install -y age rclone
age-keygen -o /root/clave-age.txt          # muestra la clave PÚBLICA (age1…)
sudo cat /root/clave-age.txt               # copia TODO a tu gestor de contraseñas (es la privada)
sudo shred -u /root/clave-age.txt          # la privada NO se queda en el VPS
sudo cp copias.env.ejemplo copias.env && sudo chmod 600 copias.env
sudo nano copias.env                       # claves S3, endpoint, cubo y AGE_DESTINATARIO=age1…
sudo ./copia.sh                            # la primera, a mano
sudo crontab -e                            # añade: 17 3 * * * /opt/velella/despliegue/nube/copia.sh >> /var/log/vframe-copias.log 2>&1
```
**Prueba que se puede restaurar.** Copia tu clave privada al VPS solo para esto y bórrala después:
```bash
sudo ./restaurar.sh --listar
sudo ./restaurar.sh --prueba vframe-AAAA-MM-DD.dump.age /root/clave-age.txt && sudo shred -u /root/clave-age.txt
```

## 8. Correo (opcional): Brevo

Sin correo todo funciona: las invitaciones y las contraseñas nuevas son enlaces que se copian. Con correo, además: la invitación llega por correo, «¿Has olvidado tu contraseña?» en la pantalla de entrar y avisos de soporte al equipo.

1. **Cuenta en Brevo** (brevo.com, plan gratuito: 300 correos al día).
2. **Verificar el dominio:** *Senders, Domains & Dedicated IPs → Domains → Add a domain* → `tentacode.es`. Brevo da unos registros (TXT de verificación, DKIM y SPF): créalos en la zona DNS de Contabo tal cual. Sin esto, los correos acaban en spam.
3. **Remitente:** *Senders → Add a sender* → `avisos@tentacode.es` (no hace falta que exista el buzón).
4. **Clave SMTP:** *SMTP & API → SMTP* → el usuario (login) y *Generate a new SMTP key*.
5. **En `.env`:**
   ```
   CORREO=smtp
   SMTP_USUARIO=<login de Brevo>
   SMTP_CLAVE=<clave SMTP>
   CORREO_DE=Velella <avisos@tentacode.es>
   ```
6. `docker compose up -d editor` y prueba: «¿Has olvidado tu contraseña?» con tu email.

**Qué viaja por Brevo:** emails y nombres de tu equipo, enlaces de un solo uso y números de incidencia. **Nunca** lo que escribe un cliente en «Ayuda».

## 9. PDF de los informes (opcional): el impresor

Lo mismo que en el agente (`despliegue/agente/README.md` §4), para el runtime «app» de este servidor:

1. En el `.env`, activa `COMPOSE_PROFILES=impresor` e `IMPRESOR=http://impresor:3000`.
2. Ejecuta `docker compose up -d`.

El impresor vive en la red interna `impresion`, sin salida a internet, y solo puede abrir páginas del runtime «app».

## Actualizar

```bash
cd /opt/velella && sudo git pull && cd despliegue/nube
sudo docker compose pull && sudo docker compose up -d
sudo docker compose run --rm editor npm run nube --silent -- migrar
```
Para fijar una versión, pon `VFRAME_VERSION=sha-xxxxxxx` en `.env`.

## Si algo va mal

- `sudo docker compose ps` y `sudo docker compose logs -f editor` (o `vista`, `caddy`).
- **Caddy no saca el certificado:** comprueba que los registros DNS apuntan a la IP del VPS y que los puertos 80 y 443 están libres (no puede tenerlos el vServer).
- **La vista previa dice «Abre la app en el editor»:** recarga el editor. La vista es de tu sesión y se cierra al salir.
- **Contraseña olvidada:**
  ```bash
  sudo docker compose run --rm editor npm run nube --silent -- restablecer tu@email.es
  ```
