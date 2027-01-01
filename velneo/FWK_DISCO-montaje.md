# Ficheros en Velella: lo que se monta en Velneo

Para que una app de Velella suba, vea y guarde ficheros (componentes «Documentos» y «Explorador de disco», comandos «Subir fichero al disco», «Descargar fichero del disco»…), la solución Velneo necesita **tres piezas**:

1. una **carpeta compartida** propia en vAdmin;
2. la **tabla de paso `FWK_DISCO_TMP`**, creada a mano en el proyecto de datos;
3. el **proceso JavaScript `FWK_DISCO`**: se pega el script que da Velella.

Si la solución no tiene tabla de documentos y quieres el componente «Documentos», hay una cuarta pieza (§4). vERP ya la tiene: `DOC_W`.

El editor de Velella enseña el estado de cada pieza y descarga los scripts con las carpetas de la app ya escritas: **Probar conexión › Piezas de Velneo**. Si la IA propone algo con ficheros, las mismas instrucciones salen en «Qué hacer en Velneo».

---

## 1. Carpeta compartida (vAdmin)

vAdmin › Disco › Carpetas compartidas › **Nueva**:

| Opción | Valor |
|---|---|
| Nombre | El de `app.json › documentos` (p. ej. `DOCUMENTOS`; en las pruebas, `Velella`) |
| Senda | Una propia, p. ej. `/opt/velneo/documentos` |
| Ver directorios, Leer ficheros, Escribir ficheros, Borrar ficheros, Crear/borrar directorios | Marcados |
| **Crear instancias** | **Sin marcar** |
| **Destino de copias** | **Sin marcar** |

**Nunca uses la carpeta de las instancias** (la de `Velneo-vServer/DataBase`): un error de ruta o un borrado tocaría la base de datos. `FWK_DISCO.js` se niega a trabajar en una carpeta que tenga proyectos de Velneo (`.vca`, `.vcd`), y el validador de Velella lo marca como error.

El usuario del sistema con el que corre vServer necesita leer y escribir en esa senda.

## 2. Tabla `FWK_DISCO_TMP` (vDevelop, proyecto de datos)

Es la tabla por la que viajan los ficheros: Velella da de alta una ficha con el fichero, `FWK_DISCO` lo pasa al disco y la borra (y al revés para bajar).

1. Proyecto de **datos** › Nueva tabla › Identificador `FWK_DISCO_TMP`, nombre «Ficheros en tránsito (Velella)».
2. **No en memoria**: tiene que durar entre una llamada y otra.
3. Campos:

| Campo | Nombre | Tipo | Longitud | Notas |
|---|---|---|---|---|
| `ID` | Código | Numérico | — | Clave primaria, **autonumérico** |
| `TOKEN` | Token | **Alfa 256** | 40 | No uses Alfa 40 ni Alfa 64: pasan a mayúsculas y el token no casaría |
| `NAME` | Nombre del fichero | **Alfa UTF-8** | 255 | Alfa 128 no admite «_» (la API rechaza el alta) |
| `FICHERO` | Fichero | **Objeto binario** | — | |
| `ALT_TIM` | Alta | Fecha/hora | — | Contenido inicial: ahora. Velella borra lo de más de una hora |

4. Índices:

| Índice | Tipo | Partes |
|---|---|---|
| `ID` | Clave primaria | `ID` |
| **`TOKEN`** | **Clave única** | `TOKEN` (completo) — **imprescindible**: sin él, `FWK_DISCO` no encuentra el fichero |

5. Marca **«Acceso web»** en la tabla.
6. vAdmin › ruta de la API › perfil de cada rol de la app: la tabla con **alta, lectura y baja**.

## 3. Proceso `FWK_DISCO` (JavaScript)

1. En vDevelop, en el proyecto que ve `FWK_DISCO_TMP`: **Nuevo fichero de script** `FWK_DISCO.js`. Pega el contenido de `velneo/FWK_DISCO.js` (o el que descarga el editor, que ya lleva las carpetas de la app).
2. Arriba del script, revisa **`CARPETAS`**: cada carpeta compartida de la app con su **senda física de vAdmin**.
   ```js
   var CARPETAS = {
     DOCUMENTOS: "/opt/velneo/documentos"
   };
   ```
3. **Nuevo proceso** `FWK_DISCO`, de tipo **JavaScript**, apuntando a ese fichero: sin origen, sin salida, **«Acceso web» marcado** y **sin** estilo privado.
4. Variables locales del proceso, **todas no privadas**:

| Variable | Tipo |
|---|---|
| `OPERACION` | Alfanumérica |
| `RUTA` | Alfanumérica |
| `DESTINO` | Alfanumérica |
| `TOKEN` | Alfanumérica |
| `RESULTADO` | Alfanumérica |
| `ERROR` | Alfanumérica |
| `MAXIMO` | Numérica |

5. vAdmin › perfil de la ruta de la API: permite ejecutar `FWK_DISCO`.
6. En Velella: **Actualizar esquema**. Así Velella pregunta a `FWK_DISCO` qué carpetas tiene, si existen y si alguna es de instancias, y el validador lo comprueba antes de publicar.

**Operaciones** (`OPERACION`): `entorno`, `carpetas`, `listar`, `atributos`, `bajar`, `subir`, `mover`, `borrar`, `crearDirectorio`. `RUTA` y `DESTINO` empiezan por el nombre de la carpeta compartida (`DOCUMENTOS/ART_M/4/plano.pdf`), como en los comandos SDV de Velneo. `RESULTADO` es JSON; `ERROR` queda vacío si todo va bien.

**Seguridad**: el script trabaja sobre la senda física, así que los grupos de vAdmin de la carpeta no se aplican. Lo que se puede tocar lo deciden la lista `CARPETAS` (se rechazan rutas absolutas, `..`, `\` y caracteres de control) y los roles de `app.json › documentos`, que el servidor de Velella comprueba en cada petición.

## 4. Tabla de documentos (solo si la solución no la tiene)

El componente «Documentos» guarda, por cada fichero, un registro con la tabla y la clave de la ficha y la ruta del fichero. vERP ya tiene `DOC_W` y Velella la rellena sola al añadir el componente. En otra solución, créala así (mismos nombres que vERP, así sirve el mismo concepto):

| Campo | Nombre | Tipo | Longitud | Notas |
|---|---|---|---|---|
| `ID` | Código | Numérico | — | Clave primaria, autonumérico |
| `TAB` | Tabla | Alfa 256 | 128 | De qué tabla es (Velella guarda `proyecto/ID`, como vERP) |
| `CLV` | Claves | Alfa 256 | 128 | Clave de la ficha, en texto |
| `NAME` | Nombre | Alfa UTF-8 | 128 | Título que se enseña |
| `FIC_URL` | Ruta | Alfa UTF-8 | 512 | Dónde está el fichero (`CARPETA/ART_M/4/plano.pdf`) |
| `FIC_NOM` | Nombre del fichero | Alfa UTF-8 | 255 | |
| `FIC_SND` | Nombre original | Alfa UTF-8 | 512 | En vClient, la senda local; en la web, el nombre |
| `FIC_TAM` | Tamaño | Numérico | — | Bytes |
| `FCH_HOR` | Fecha y hora | Fecha/hora | — | De la subida |

Índice `TAB_CLV` (múltiple): partes `TAB` y `CLV`. «Acceso web» marcado. En el perfil de cada rol: alta, lectura, modificación y baja según lo que pueda hacer.

## 5. En Velella (`app.json › documentos`)

```json
"documentos": {
  "maximoMB": 7,
  "destinos": {
    "disco": {
      "tipo": "disco",
      "carpetas": {
        "DOCUMENTOS": { "leer": ["*"], "escribir": ["admin"], "borrar": ["admin"] }
      }
    }
  },
  "porDefecto": "disco"
}
```

- `maximoMB`: 7 MB por defecto (≈ 9,3 MiB en base64, dentro del límite de 10 MiB del cuerpo de la API). Para más, sube primero el límite del cuerpo en el perfil de la ruta de vAdmin.
- `"*"` = todos los roles.
- Gestor documental de la solución (S3, Drive, Dropbox, OneDrive en vERP): destino `{"tipo": "proceso", "subir": …, "bajar": …, "borrar": …}` con procesos propios de la solución (contrato en `claude/DISCO-VIRTUAL.md` §8.1).

## 6. Comprobarlo (sondeo 9)

```
.\velneo-v38-sondeo9-disco.ps1 -BaseUrl https://SERVIDOR/fwk_api -ApiKey TU_CLAVE -SkipCertificateCheck -Carpeta DOCUMENTOS -OutDir C:\sondeos\disco
```

Ida y vuelta de 1 y 7 MB con la misma huella SHA-256; el de 12 MB debe dar 413 (límite del cuerpo).
