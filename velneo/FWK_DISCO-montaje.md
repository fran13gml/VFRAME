# FWK_DISCO y FWK_DISCO_TMP — montaje para el sondeo 9


El proceso va en **JavaScript** (§9.2): se pega el script y listo. La versión en lenguaje Velneo queda en el anexo por si hiciera falta.

### 9.1 Tabla `FWK_DISCO_TMP` (proyecto de datos, no en memoria)

| Campo | Tipo | Notas |
|---|---|---|
| `ID` | Numérico, clave, autonumérico | |
| `TOKEN` | **Alfa 256**, longitud 40 | Índice **TOKEN** (identificador `TOKEN`, clave única) — **imprescindible**. No uses Alfa 40/64: pasan a mayúsculas y el token no casaría |
| `NAME` | **Alfa UTF-8**, longitud 255 | Nombre del fichero (guiones bajos, acentos…). Alfa 128 no admite «_» (sondeo 9) |
| `FICHERO` | Objeto binario | |
| `ALT_TIM` | Fecha/hora | Contenido inicial: ahora |

Perfil de la ruta `/fwk_api`: permitir la tabla con alta, lectura y borrado.

### 9.2 Proceso `FWK_DISCO` (JavaScript, sin origen, acceso web, no privado)

1. En el proyecto que ve `FWK_DISCO_TMP`, añade el fichero de script `FWK_DISCO.js` (está en `velneo/FWK_DISCO.js` del repo) y pega su contenido tal cual.
2. Crea el proceso **`FWK_DISCO`** de tipo JavaScript apuntando a ese fichero: sin origen, sin salida, **Acceso web** marcado y **sin** estilo privado.
3. Variables locales del proceso, todas **no privadas**:
   - alfanuméricas: `OPERACION`, `RUTA`, `DESTINO`, `TOKEN`, `RESULTADO`, `ERROR`;
   - numérica: `MAXIMO`.
4. Revisa arriba del script la lista `CARPETAS`: cada carpeta compartida que VFRAME puede usar, con la **senda física** que tiene en vAdmin. Ahora: `VFRAME: "/opt/velneo/VFRAME"`. Nunca pongas ahí la carpeta de datos de las instancias.
5. Perfil de la ruta `/fwk_api`: permite ejecutar `FWK_DISCO`.

Operaciones (`OPERACION`): `entorno`, `carpetas`, `listar`, `atributos`, `bajar`, `subir`, `mover`, `borrar`, `crearDirectorio`. `RUTA` y `DESTINO` empiezan por el nombre de la carpeta compartida (`VFRAME/ART_M/4/factura.pdf`). `RESULTADO` es JSON y `ERROR` queda vacío si todo va bien.

Qué cambia frente al lenguaje Velneo:
- El script lee y escribe en la senda física de la carpeta, no por los comandos `Sdv:`. Por eso **los grupos de vAdmin de la carpeta no se aplican**: lo que se puede tocar lo deciden la lista `CARPETAS` del script (rutas absolutas, `..` y `\` se rechazan) y los roles de VFRAME.
- El usuario del sistema con el que corre vServer necesita permiso de lectura y escritura en `/opt/velneo/VFRAME`.
- `entorno` dice qué funciones de VFile, VDir, VRegister y VRegisterList existen en tu vServer. Es lo primero que lanza el sondeo, para confirmar los nombres marcados **[VALIDAR]** en el script.

## 9.3 Lanzar el sondeo

```
.\velneo-v38-sondeo9-disco.ps1 -BaseUrl https://77.216.204.2/fwk_api -ApiKey TU_CLAVE -SkipCertificateCheck -Carpeta VFRAME -OutDir C:\sondeos\disco
```

## Anexo

### Proceso en lenguaje Velneo (alternativa, sin usar)

Variables locales, todas no privadas:
- alfa: `OPERACION`, `RUTA`, `DESTINO`, `TOKEN`, `RESULTADO`, `ERROR`, `TMP`, `CUR`, `OBJ`;
- numéricas: `MAXIMO`, `BYTES`, `N`;
- booleanas: `OK`, `ES_DIR`, `SOLO_LEC`;
- fecha `FCH` y hora `HOR`.

`RESULTADO` es JSON, montado con las **funciones JSON de Velneo**: `jsonAddToObject(json, clave, valor, tipo)` y `jsonAddToArray(json, valor, tipo)`, con tipo `"string"`, `"number"`, `"bool"`, `"object"` o `"array"`. Así las comillas y los caracteres raros los escapa Velneo.

```
Set ( ERROR, "" )
Set ( RESULTADO, "" )
Set ( TMP, tempPath() + "/vframe_" + TOKEN )

If ( OPERACION = "carpetas" )
    Sdv: recorrer carpetas del servidor ( Normales, CUR )
        Set ( OBJ, jsonAddToObject("", "nombre", CUR, "string") )
        Set ( OBJ, jsonAddToObject(OBJ, "tipo", "normal", "string") )
        Set ( RESULTADO, jsonAddToArray(RESULTADO, OBJ, "object") )
    Sdv: recorrer carpetas del servidor ( Datos instancias, CUR )
        Set ( OBJ, jsonAddToObject("", "nombre", CUR, "string") )
        Set ( OBJ, jsonAddToObject(OBJ, "tipo", "instancias", "string") )
        Set ( RESULTADO, jsonAddToArray(RESULTADO, OBJ, "object") )

Else If ( OPERACION = "listar" )
    Set ( N, 0 )
    Sdv: recorrer directorio del servidor ( RUTA, CUR, ES_DIR, SOLO_LEC )
        If ( MAXIMO > 0 & N >= MAXIMO )
            Finalizar bucle
        SDV: get atributos de fichero en el servidor ( CUR, FCH, HOR, BYTES, ES_DIR, OK )
        Set ( OBJ, jsonAddToObject("", "ruta", CUR, "string") )
        Set ( OBJ, jsonAddToObject(OBJ, "directorio", ES_DIR, "bool") )
        Set ( OBJ, jsonAddToObject(OBJ, "soloLectura", SOLO_LEC, "bool") )
        Set ( OBJ, jsonAddToObject(OBJ, "bytes", BYTES, "number") )
        Set ( OBJ, jsonAddToObject(OBJ, "fecha", FCH, "string") )
        Set ( OBJ, jsonAddToObject(OBJ, "hora", HOR, "string") )
        Set ( RESULTADO, jsonAddToArray(RESULTADO, OBJ, "object") )
        Set ( N, N + 1 )
    If ( RESULTADO = "" )
        Set ( RESULTADO, "[]" )

Else If ( OPERACION = "atributos" )
    SDV: get atributos de fichero en el servidor ( RUTA, FCH, HOR, BYTES, ES_DIR, OK )
    If ( OK )
        Set ( RESULTADO, jsonAddToObject("", "bytes", BYTES, "number") )
        Set ( RESULTADO, jsonAddToObject(RESULTADO, "directorio", ES_DIR, "bool") )
        Set ( RESULTADO, jsonAddToObject(RESULTADO, "fecha", FCH, "string") )
        Set ( RESULTADO, jsonAddToObject(RESULTADO, "hora", HOR, "string") )
    Else
        Set ( ERROR, "no existe o sin permiso" )

Else If ( OPERACION = "bajar" )
    SDV: descargar fichero a local ( RUTA, TMP, OK )
    If ( !OK )
        Set ( ERROR, "no se pudo descargar: no existe o sin permiso" )
    Else
        Crear nueva ficha en memoria ( FICHA, FWK_DISCO_TMP )
            Modificar campo ( TOKEN, TOKEN )
            Modificar campo ( NAME, getPathFileName(RUTA) )
            [importar el fichero TMP al campo objeto binario FICHERO]
            Alta de ficha
        Eliminar fichero ( TMP )
        Set ( RESULTADO, jsonAddToObject("", "token", TOKEN, "string") )

Else If ( OPERACION = "subir" )
    Set ( OK, 0 )
    Cargar lista ( FWK_DISCO_TMP, TOKEN, TOKEN )
        Recorrer lista lectura/escritura
            [exportar el campo objeto binario FICHERO al fichero TMP]
            SDV: subir fichero al servidor ( TMP, RUTA, OK )
            Eliminar fichero ( TMP )
            Baja de ficha
            Finalizar bucle
    If ( !OK )
        Set ( ERROR, "no se pudo subir: no existe el TOKEN o sin permiso de escritura" )
    Else
        Set ( RESULTADO, jsonAddToObject("", "ruta", RUTA, "string") )

Else If ( OPERACION = "mover" )
    SDV: renombrar o mover fichero en el servidor ( RUTA, DESTINO, OK )
    If ( !OK )
        Set ( ERROR, "no se pudo mover" )

Else If ( OPERACION = "borrar" )
    SDV: eliminar fichero en el servidor ( RUTA, OK )
    If ( !OK )
        Set ( ERROR, "no existe o sin permiso" )

Else
    Set ( ERROR, "OPERACION desconocida: " + OPERACION )
```

- **[VALIDAR]** `jsonAddToArray(…, OBJ, "object")` con un objeto en texto: la documentación admite el tipo `"object"` pero no trae un ejemplo de array de objetos.
- La fecha y la hora van como texto, en el formato en que las dé Velneo; el sondeo nos dirá cuál es.
- **[VALIDAR]** en el sondeo:
  - si `recorrer directorio` devuelve la ruta completa o solo el nombre;
  - formato de `FCH`/`HOR`;
  - que `Sdv: recorrer carpetas` acepta el tipo «Normales» y «Datos instancias» por separado.

