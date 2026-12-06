# velneo-builder

Framework constructor de aplicaciones web (Next.js) para backends **Velneo 38**, conectado mediante la **API REST de instancia** de vServer ("FlutterFlow para Velneo").

Diseño y decisiones: documentos del proyecto (`MODELO-APLICACION.md`, `CONECTOR-DISENO.md`, `HALLAZGOS-API-V38.md`…).

## Paquetes

| Paquete | Estado |
|---|---|
| `packages/conector` — cliente de la API de instancia e importador de esquema | Lectura, objetos, procesos, búsquedas, estáticas, fechas e importador de esquema (`velneo-esquema`). Pendiente: escrituras e inspector |
| `packages/modelo` — formato JSON de la app y validador | Pendiente |
| `packages/runtime` — app Next.js que interpreta la definición | Pendiente |
| `packages/editor` — editor visual | Pendiente |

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

## Reglas del repositorio

- Las credenciales van en variables de entorno o `.env` (ignorado por git), nunca en el código.
- Las apps hechas con el framework viven en **sus propios repos**, no aquí.
