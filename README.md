# velneo-builder

Framework constructor de aplicaciones web (Next.js) para backends **Velneo 38**, conectado mediante la **API REST de instancia** de vServer ("FlutterFlow para Velneo").

Diseño y decisiones: documentos del proyecto (`MODELO-APLICACION.md`, `CONECTOR-DISENO.md`, `HALLAZGOS-API-V38.md`…).

## Paquetes

| Paquete | Estado |
|---|---|
| `packages/conector` — cliente de la API de instancia e importador de esquema | Lectura, escrituras (alta, modificación por clave, baja, alta masiva), objetos, procesos, búsquedas, estáticas, fechas e importador de esquema (`velneo-esquema`). Pendiente: inspector |
| `packages/modelo` — formato JSON de la app, validador y operaciones de edición | Formato 0.2: fórmulas con sintaxis Velneo, propiedades comunes (roles, condiciones, estilos), login y sesión, fichas (`formulario`, `campo`), `boton`, `seccion`, `texto`, `rejilla`; `prop.*` (cada propiedad dice cómo editarse); operaciones de edición con deshacer/rehacer |
| `packages/runtime` — app Next.js que interpreta la definición | Páginas, rejilla, fichas con alta/modificación/baja, login con usuarios de Velneo, seguridad por rol en el servidor |
| `packages/editor` — editor visual | Primera versión local: árbol, propiedades generadas por declaración, editor de fórmulas en vivo, acciones, fuentes, problemas, vista previa en vivo, deshacer/rehacer, guardar |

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
$env:VELNEO_URL = "https://77.216.204.2/fwk_api"
$env:VELNEO_KEY = "TU_CLAVE"
node packages/conector/ejemplos/probar.mjs
```

### Ver el ejemplo de artículos en el navegador

```powershell
# 1. Configura el ejemplo (una vez)
copy ejemplos\articulos\.env.example ejemplos\articulos\.env   # y pon tu clave en VELNEO_KEY
$env:VELNEO_URL = "https://77.216.204.2/fwk_api"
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
$env:VELNEO_URL = "https://77.216.204.2/fwk_api"
$env:VELNEO_KEY = "CLAVE_DEL_PERFIL_DE_DISEÑO"
node packages/conector/dist/cli/velneo-esquema.js --salida C:\pruebas\esquema.lock.json
```

Con roles: `--rol comercial=VELNEO_KEY_COMERCIAL` (repetible; cada variable con la clave de ese perfil). Si el fichero ya existe, muestra los cambios respecto a la versión anterior. Las claves se leen siempre de variables de entorno, nunca como argumento.

### Certificado propio del vServer

Node rechaza los certificados que no son de una entidad reconocida (igual que el navegador). Para confiar solo en el de tu servidor:

1. En Chrome, abre `https://77.216.204.2/fwk_api/docs`, pulsa el aviso de seguridad junto a la dirección → **Certificado** → **Detalles** → **Exportar** → formato **Base64 (PEM)**. Guárdalo, por ejemplo, en `C:\certs\vserver.pem`.
2. Antes de lanzar Node:
   ```powershell
   $env:NODE_EXTRA_CA_CERTS = "C:\certs\vserver.pem"
   ```

Si aun así falla con `ERR_TLS_CERT_ALTNAME_INVALID`, el certificado no está emitido para esa IP. Solo para pruebas en tu máquina, en esa ventana de PowerShell: `$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"`. **Nunca** en producción: allí, certificado real con dominio.

### Editor (primera versión, local)

```powershell
$env:VFRAME_APP = "$PWD\ejemplos\articulos"
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"   # solo si el vServer usa certificado propio
npm run editor
```

Abre **http://127.0.0.1:3100**. Arranca a la vez el runtime (vista previa en :3000) y el editor, sobre la
misma carpeta. A la izquierda, las páginas y su árbol de componentes y los objetos de Velneo; en el centro, la
app de verdad; a la derecha, las propiedades del elemento elegido (salen de la declaración de cada
componente); abajo, los problemas del validador. Todo cambio se puede deshacer (Ctrl+Z / Ctrl+Shift+Z);
Ctrl+S guarda en los ficheros y la vista previa se actualiza. Supr borra, Alt+↑/↓ mueve.

## Documentación

- `docs/BITACORA.md`: qué se hizo en cada sesión de trabajo.
- `docs/CAMBIOS-MODELO.md`: cambios del formato de las apps por versión.
- Diseño y decisiones: documentos del proyecto (visión, arquitectura, modelo, fórmulas, versionado…).

## Reglas del repositorio

- Las credenciales van en variables de entorno o `.env` (ignorado por git), nunca en el código.
- Las apps hechas con el framework viven en **sus propios repos**, no aquí.
