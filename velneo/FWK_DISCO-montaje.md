# FWK_DISCO y FWK_DISCO_TMP — montaje para el sondeo 9


Los nombres de comando son los de Velneo 38 tal como los conocemos; si alguno se llama distinto en tu versión, usa el equivalente.

### 9.1 Tabla `FWK_DISCO_TMP` (proyecto de datos, no en memoria)

| Campo | Tipo | Notas |
|---|---|---|
| `ID` | Numérico, clave, autonumérico | |
| `TOKEN` | Alfa 40 | Índice **TOKEN**, clave única |
| `NAME` | Alfa 128 | Nombre del fichero |
| `FICHERO` | Objeto binario | |
| `ALT_TIM` | Fecha/hora | Contenido inicial: ahora |

Perfil de la ruta `/fwk_api`: permitir la tabla con alta, lectura y borrado.

### 9.2 Proceso `FWK_DISCO` (lenguaje Velneo, sin origen, acceso web, no privado)

Variables locales, todas no privadas:
- alfa: `OPERACION`, `RUTA`, `DESTINO`, `TOKEN`, `RESULTADO`, `ERROR`, `TMP`, `CUR`, `SEP`;
- numéricas: `MAXIMO`, `BYTES`, `N`;
- booleanas: `OK`, `ES_DIR`, `SOLO_LEC`;
- fecha `FCH` y hora `HOR`.

**Sin JSON** (las fórmulas de Velneo no admiten comillas simples y escapar `"` es incómodo). `RESULTADO` es **texto con separadores**:
- `¦` (barra partida) entre campos y `¶` (calderón) entre entradas, dos caracteres que no salen en nombres de fichero;
- VFRAME lo interpreta.

```
Set ( ERROR, "" )
Set ( RESULTADO, "" )
Set ( SEP, "" )
Set ( TMP, tempPath() + "/vframe_" + TOKEN )

If ( OPERACION = "carpetas" )
    Sdv: recorrer carpetas del servidor ( Normales, CUR )
        Set ( RESULTADO, RESULTADO + SEP + CUR + "¦normal" )
        Set ( SEP, "¶" )
    Sdv: recorrer carpetas del servidor ( Datos instancias, CUR )
        Set ( RESULTADO, RESULTADO + SEP + CUR + "¦instancias" )
        Set ( SEP, "¶" )

Else If ( OPERACION = "listar" )
    Set ( N, 0 )
    Sdv: recorrer directorio del servidor ( RUTA, CUR, ES_DIR, SOLO_LEC )
        If ( MAXIMO > 0 & N >= MAXIMO )
            Finalizar bucle
        SDV: get atributos de fichero en el servidor ( CUR, FCH, HOR, BYTES, ES_DIR, OK )
        Set ( RESULTADO, RESULTADO + SEP + CUR + "¦" + ES_DIR + "¦" + SOLO_LEC + "¦" + BYTES + "¦" + FCH + "¦" + HOR )
        Set ( SEP, "¶" )
        Set ( N, N + 1 )

Else If ( OPERACION = "atributos" )
    SDV: get atributos de fichero en el servidor ( RUTA, FCH, HOR, BYTES, ES_DIR, OK )
    If ( OK )
        Set ( RESULTADO, BYTES + "¦" + ES_DIR + "¦" + FCH + "¦" + HOR )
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
        Set ( RESULTADO, TOKEN )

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
        Set ( ERROR, "no se pudo subir (¿existe el TOKEN?, ¿permiso de escritura?)" )
    Else
        Set ( RESULTADO, RUTA )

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

- Si `+` entre texto y número o booleano no convierte solo, usa `numToString(BYTES)` o la conversión que uses normalmente. Las fechas y horas, en el formato que salgan: el sondeo nos dirá cuál es.
- **[VALIDAR]** en el sondeo:
  - si `recorrer directorio` devuelve la ruta completa o solo el nombre;
  - formato de `FCH`/`HOR`;
  - que `Sdv: recorrer carpetas` acepta el tipo «Normales» y «Datos instancias» por separado.

## 9.3 Lanzar el sondeo

```
.\velneo-v38-sondeo9-disco.ps1 -BaseUrl https://77.216.204.2/fwk_api -ApiKey TU_CLAVE -SkipCertificateCheck -Carpeta VFRAME -OutDir C:\sondeos\disco
```
