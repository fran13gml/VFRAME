# velneo-builder

Framework constructor de aplicaciones web (Next.js) para backends **Velneo 38**, conectado mediante la **API REST de instancia** de vServer ("FlutterFlow para Velneo").

Diseño y decisiones: documentos del proyecto (`MODELO-APLICACION.md`, `CONECTOR-DISENO.md`, `HALLAZGOS-API-V38.md`…).

## Paquetes

| Paquete | Estado |
|---|---|
| `packages/conector` — cliente de la API de instancia e importador de esquema | Lectura, escrituras (alta, modificación por clave, baja, alta masiva), objetos, procesos, búsquedas, estáticas, fechas e importador de esquema (`velneo-esquema`). Pendiente: inspector |
| `packages/modelo` — formato JSON de la app, validador y operaciones de edición | Formato 0.2: fórmulas con sintaxis Velneo, propiedades comunes (roles, condiciones, estilos), login y sesión, fichas (`formulario`, `campo`), `boton`, `seccion`, `texto`, `rejilla`; `prop.*` (cada propiedad dice cómo editarse); operaciones de edición con deshacer/rehacer |
| `packages/runtime` — app Next.js que interpreta la definición | Páginas, rejilla, fichas con alta/modificación/baja, login con usuarios de Velneo, seguridad por rol en el servidor |
| `packages/editor` — editor visual | Primera versión local: tus apps y «Nueva app», carpetas y páginas, «Nueva página» con plantillas, propiedades generadas por declaración, ventana de fórmulas con autocompletado, acciones, fuentes, problemas, vista previa en vivo, deshacer/rehacer, guardar |

## Requisitos

- Node.js 22 o superior (`node --version`).
- Una ruta **"Apirest instancia"** en vAdmin con un perfil de seguridad (API Key estática).

## Primeros pasos (Windows / PowerShell)

```powershell
npm install
npm test          # tests con respuestas reales de los sondeos (sin conexión)
npm run build
```

### Probar contra tu instancia

```powershell
$env:VELNEO_URL = "https://77.216.204.2:4443/fwk_api"
$env:VELNEO_KEY = "TU_CLAVE"
node packages/conector/ejemplos/probar.mjs
```

### Ver el ejemplo de artículos en el navegador

```powershell
# 1. Configura el ejemplo (una vez)
copy ejemplos\articulos\.env.example ejemplos\articulos\.env   # y pon tu clave en VELNEO_KEY
$env:VELNEO_URL = "https://77.216.204.2:4443/fwk_api"
$env:VELNEO_KEY = "TU_CLAVE"
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"                         # solo con el certificado propio, solo pruebas
npm run build -w @velneo-builder/conector
node packages/conector/dist/cli/velneo-esquema.js --salida ejemplos/articulos/esquema.lock.json --rol admin=VELNEO_KEY

# 2. Arranca el runtime apuntando a la app
$env:VFRAME_APP = "$PWD\ejemplos\articulos"
npm run dev
```

Abre http://localhost:3000. Edita `ejemplos/articulos/paginas/articulos.json` y recarga: los cambios se ven al momento, y si algo no cuadra con tu Velneo (un campo mal escrito, un proceso sin acceso web…) el runtime te lo dice en pantalla.

### Generar el esquema de tu solución

```powershell
$env:VELNEO_URL = "https://77.216.204.2:4443/fwk_api"
$env:VELNEO_KEY = "CLAVE_DEL_PERFIL_DE_DISEÑO"
node packages/conector/dist/cli/velneo-esquema.js --salida C:\pruebas\esquema.lock.json
```

Con roles: `--rol comercial=VELNEO_KEY_COMERCIAL` (repetible; cada variable con la clave de ese perfil). Si el fichero ya existe, muestra los cambios respecto a la versión anterior. Las claves se leen siempre de variables de entorno, nunca como argumento.

### Certificado propio del vServer

Node rechaza los certificados que no son de una entidad reconocida (igual que el navegador). Para confiar solo en el de tu servidor:

1. En Chrome, abre `https://77.216.204.2:4443/fwk_api/docs`, pulsa el aviso de seguridad junto a la dirección → **Certificado** → **Detalles** → **Exportar** → formato **Base64 (PEM)**. Guárdalo, por ejemplo, en `C:\certs\vserver.pem`.
2. Antes de lanzar Node:
   ```powershell
   $env:NODE_EXTRA_CA_CERTS = "C:\certs\vserver.pem"
   ```

Si aun así falla con `ERR_TLS_CERT_ALTNAME_INVALID`, el certificado no está emitido para esa IP. Solo para pruebas en tu máquina, en esa ventana de PowerShell: `$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"`. **Nunca** en producción: allí, certificado real con dominio.

### Editor (primera versión, local)

```powershell
npm run editor
```

Abre **http://127.0.0.1:3100**. Arranca a la vez el editor y el runtime de la vista previa (:3000).

- **Tus apps** viven en una carpeta de trabajo separada del código de Velella: `C:\VFRAME-apps` por defecto
  (otra con `$env:VFRAME_APPS = "D:\mis-apps"`). Una carpeta por app con su `app.json`, `paginas/`,
  `esquema.lock.json` y `.env` (la conexión; no se sube a git).
- **Nueva app**: conexión de desarrollo (dirección de la ruta «Apirest instancia» + clave + «Probar conexión»;
  casilla «Certificado propio del vServer» si hace falta), nombre y crear. Velella crea la carpeta, guarda la
  clave en su `.env`, lee el esquema de Velneo y abre el editor con una página «Inicio» en blanco.
- **Añadir una app existente**: copia a la carpeta de trabajo una app de otra carpeta (por ejemplo
  `C:\VFRAME\ejemplos\articulos`, con su `.env` y su esquema); el original no se toca.
- La vista previa sigue a la app abierta en el editor. Usa una instancia **de pruebas**: lo que hagas en la
  vista previa se graba de verdad.

En el editor: a la izquierda, carpetas y páginas (arriba) y los componentes de la página abierta (abajo), y la
pestaña Velneo; en el centro, la app de verdad; a la derecha, las propiedades; abajo, los problemas. Todo
cambio se puede deshacer (Ctrl+Z / Ctrl+Shift+Z); Ctrl+S guarda. Detalle en el documento del proyecto
`claude/EDITOR.md`.

## Pruebas

```powershell
npm test                 # tests de cada paquete (modelo, conector, runtime, editor)
npm run typecheck        # tipos de todo, también las pruebas de punta a punta
npx playwright install chromium   # la primera vez
npm run e2e              # punta a punta: simulador de Velneo + app + editor
npm run e2e -- pasos     # solo las que coincidan
npm run e2e:informe      # informe de la última ejecución (con trazas de las que fallan)
```

- **No necesitan Velneo.** `pruebas/simulador` imita la API REST de instancia (tabla `ART_M`, búsquedas, el proceso `FWK_PRUEBA`) y apunta lo que la app graba, para comprobarlo. `npm run simulador` lo arranca suelto, en el puerto 8766.
- `pruebas/app-e2e` es la app de pruebas: una página por funcionalidad. Se copia a una carpeta temporal en cada ejecución.
- Usan puertos y una carpeta de compilación propios (`.next-e2e`), así que se pueden lanzar con el editor abierto.
- Cada prueba empieza con los datos del simulador y las preferencias de usuario como al principio, y **falla si la página da un error de consola**.
- En GitHub se lanzan solas en cada subida (`.github/workflows/pruebas.yml`).

## Seguridad y fiabilidad del servidor

- Cabeceras de seguridad en todas las páginas (CSP con nonce, sin marcos ajenos salvo el editor). HSTS solo si se sirve por https.
- Login con límite de intentos: tras 5 fallos de un usuario (o 20 desde una dirección), espera creciente de 30 s a 15 min.
- Registro de quién cambia qué: una línea por alta, modificación, baja o proceso, con los nombres de los campos y nunca sus valores.
- Velneo lento o caído: la página nunca espera más de su plazo; tras varios fallos seguidos se deja de insistir unos segundos; los errores de conexión dicen qué revisar (en producción, al usuario solo «avisa al administrador»).

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `VFRAME_AUDITORIA` | Carpeta del registro de auditoría (`no` lo apaga) | `~/.vframe/auditoria` |
| `VFRAME_LOGIN_FALLOS` / `VFRAME_LOGIN_FALLOS_DIRECCION` | Fallos de login sin espera, por usuario / por dirección | 5 / 20 |
| `VFRAME_LIMITE_ESCRITURAS` / `_PROCESOS` / `_EXPORTACIONES` | Máximo por usuario y minuto | 300 / 120 / 10 |
| `VFRAME_PLAZO_PAGINA_MS` / `VFRAME_PLAZO_LECTURA_MS` | Tiempo máximo esperando a Velneo por página / por lectura | 8000 / 10000 |
| `VFRAME_CORTACIRCUITOS_FALLOS` / `_ESPERA_MS` | Fallos seguidos que hacen dejar de insistir / cuánto tiempo | 5 / 10000 |
| `VFRAME_DETALLE_ERRORES` | `1`: en producción, el usuario ve el diagnóstico de conexión completo (para la puesta en marcha) | — |
| `VFRAME_VERSION_FIJA` | `1`: la app se carga una vez; cambia solo al publicar (SIGHUP) y solo si la nueva es válida | — |
| `VFRAME_SESIONES` | Carpeta de las sesiones cifradas (sobreviven a reinicios); sin ella, en memoria | — |
| `VFRAME_CLAVE_SESIONES` | Clave de ese fichero (32 bytes en base64); si no, se genera junto a él | — |
| `VFRAME_SESION_MAXIMA_HORAS` | Caducidad absoluta de una sesión | 24 |
| `VFRAME_ORIGENES_PERMITIDOS` | Hosts extra (separados por comas) si el proxy no reenvía `x-forwarded-host` | — |

## Documentación

- `docs/BITACORA.md`: qué se hizo en cada sesión de trabajo.
- `docs/CAMBIOS-MODELO.md`: cambios del formato de las apps por versión.
- Diseño y decisiones: documentos del proyecto (visión, arquitectura, modelo, fórmulas, versionado…).

## Reglas del repositorio

- Las credenciales van en variables de entorno o `.env` (ignorado por git), nunca en el código.
- Las apps hechas con el framework viven en **sus propios repos**, no aquí.
