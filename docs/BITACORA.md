# Bitácora de VFRAME

Una entrada por sesión de trabajo: qué se hizo, qué se decidió y qué queda. Lo más reciente, arriba.
Diseño y decisiones de fondo: documentos del proyecto (`claude/*.md`). Hoja de ruta: `claude/HOJA-DE-RUTA-FASE-1.md`.

---

## 2027-01-02 · Correos de las apps por el servidor de correo del cliente

**Hecho**
- Modelo: `app.json › correos` con plantillas (asunto y cuerpo con `{{ fórmula | formato }}`, tabla del registro, informe adjunto en PDF). El cuerpo se escribe como la ayuda y sale en HTML sencillo y en texto; los datos van siempre escapados y no pueden cambiar la estructura ni meter cabeceras. Validador: campos contra el esquema, sin `$sesión`, informe y parámetros, la bandeja de salida con sus campos.
- Velneo: la tabla `FWK_CORREO_COLA` campo a campo y `FWK_CORREO.js` para pegar (da de alta la fila en la transacción de quien llama), en «Preparar Velneo».
- Runtime: el cartero (agente y producción; en desarrollo con `VFRAME_CARTERO=1`) lee la bandeja cada 10 s, pone el cerrojo (ENVIANDO y PROX_TIM +10 min), compone, adjunta el informe con el impresor y un pase, y envía con nodemailer por el SMTP del `.env` (`CORREO_MODO=smtp|fichero`). Reintentos a 1, 5, 15, 60 y 360 min; lo que reintentar no arregla va a ERROR. Límite por minuto y app.
- «Enviar correo» en la web: escribe la fila (origen WEB) después de comprobar direcciones (10 como mucho), datos que usa la plantilla, que el usuario puede leer el registro con sus reglas y que su rol ve el informe adjunto.
- Agente: en su informe a la nube van solo cifras de correos y el tipo del último error; «Agentes» lo enseña.
- Editor: vista «Correos» con ajustes, plantillas y vista previa con datos de muestra; controles del comando.
- De paso: la lista de informes del editor ya no aplasta los nombres.

**Decisiones**
- `APP` y `PLANTILLA` son Alfa 256 (no Alfa 40: pasaría los id a mayúsculas). `ORIGEN` en mayúsculas (VELNEO, WEB). `APP` es el id del `app.json` (admite guiones).
- El cerrojo reutiliza PROX_TIM: no hace falta un campo más.
- A la nube nunca van direcciones ni textos de error: solo el tipo (plantilla, direcciones, servidor…).

**[VALIDAR]**
- Que `FWK_CORREO` lanzado desde un trigger ve su transacción, y que el autonumérico está puesto tras `addRegister`.
- Filtro `lte` sobre fecha-hora en la v38 con PROX_TIM y el orden por PROX_TIM.
- Un Office 365 / Gmail real (TLS en 587, contraseña de aplicación).

## 2027-01-02 · Documentación D3: capturas reales con datos de muestra y guía en PDF

**Hecho**
- El lienzo se captura a sí mismo (modern-screenshot, cargado solo en modo diseño): la página con los datos de muestra, en WebP, con un marco naranja sobre un componente si se pide. Sin el botón flotante de «Ayuda».
- Editor: en «Ayuda para el usuario», «Capturar la pantalla» y «Capturar resaltando» (abre el lienzo si no está). El servidor comprueba tipo, firma del fichero (RIFF/WEBP o PNG) y tamaño (≤ 2 MB) y guarda en `recursos/capturas/<página>[-<componente>].webp`. Cada paso de una guía puede elegir una captura.
- La guía de usuario del editor lleva las capturas dentro (data:), también en «Descargar HTML».
- App: la «Ayuda» enseña la captura de la página y las de los pasos; «Ver la guía completa» (`/vf-guia`, solo lo revisado, del rol de la sesión) y «Descargar la guía en PDF» (`/api/vf-guia?formato=pdf`, el impresor con un pase de un solo uso, como los informes; sin impresor, se imprime desde el navegador).
- Server actions del editor: límite de cuerpo 3 MB (las capturas).

**Pruebas**
- modelo (imagen en la ayuda y en los pasos, ruta solo en capturas/), editor (guardar, firma, tamaño, nombres), e2e (captura real del lienzo, la guía con data:, la «Ayuda» con imágenes, /vf-guia lista para el impresor, PDF y pase gastado).

**Decisiones**
- Las capturas salen siempre del lienzo (datos inventados del esquema): nunca de la app en producción ni con datos reales.

## 2027-01-02 · Documentación D2: ayuda de las páginas, guías de usuario y «Ayuda» en la app

- **Modelo:**
  - `Pagina.ayuda`: texto y notas por componente;
  - `App.guias`: título, roles, resumen y pasos con su página y, si se quiere, su componente;
  - `origen` {persona | ia, revisado} en los dos.
- **Formato de los textos:** párrafos, «- » listas, «## » títulos y **negrita**; nunca HTML (`bloquesDeTexto`, `trozosNegrita`).
- **Borradores de la IA:** `estaRevisado()`: lo de la IA no llega a los usuarios finales hasta «Marcar como revisada». Retocar un borrador no lo da por revisado.
- **Guía de usuario por rol** (`documentacionUsuario`): sus guías y sus páginas con la ayuda de cada una.
  - En el editor sale todo, con los borradores marcados; en la app, `soloRevisado`.
  - La técnica dice qué páginas tienen ayuda y lista las guías con su estado.
- **Validador:**
  - en las guías, páginas, componentes y roles que existen;
  - avisa si los roles de la guía no ven la página de un paso;
  - en la ayuda, las notas de componentes que no existen no se enseñan.
- **IA** (`/api/ia/documentacion`, agente «documentacion»):
  - borrador de la ayuda de una página, con la página tal como está en el editor, o de una guía para un rol;
  - **solo estructura**: componentes con sus etiquetas, acciones por nombre, quién ve qué y la navegación;
  - el juez quita las notas de componentes inventados y devuelve las páginas inventadas para que las corrija;
  - mismos límites y registro que el resto de la IA.
- **Editor:**
  - «Ayuda para el usuario» en el panel de la página;
  - en Documentación, el selector «Documento» (técnica o guía de cada rol) y «Guías de usuario» (a mano o con borrador de la IA).
- **App:** el botón «Ayuda» enseña la guía de la página y las guías del rol, con enlaces a las páginas que el rol ve y que no piden parámetros.
  - Aparece aunque el soporte esté apagado, si hay algo que enseñar.
  - El servidor la calcula con la sesión (su rol) y solo con lo revisado.
- **Pruebas:** unitarias (formato, guía por rol, borradores fuera para el usuario, validador, estructura para la IA sin datos, jueces) y e2e (Ayuda en la app con enlace; editor: borrador, revisión, guía por rol, guía de la IA corregida, guía a mano).

## 2027-01-02 · Documentación D1: documentación técnica automática

- **Modelo** (`modelo/src/documentacion/`):
  - `documentacionTecnica(app cargada, esquema, {versiones})` devuelve un documento con secciones y bloques (párrafo, subtítulo, lista, tabla, código, aviso);
  - `documentoHtmlApp` lo pinta en HTML para A4, con índice, todo escapado y sin scripts.
- **Secciones:**
  1. resumen;
  2. páginas y navegación: ruta, roles, tablas, menú e inicio, saltos y sus problemas;
  3. roles y permisos: la matriz de páginas por rol y, por rol, los verbos que necesita de cada tabla, lo que le falta en Velneo y sus procesos y búsquedas;
  4. datos de Velneo: tablas con sus campos, y procesos y búsquedas con sus variables;
  5. eventos: quién los dispara y sus comandos escritos como en Velneo (`textoVelneo`);
  6. informes;
  7. piezas de Velneo que hay que instalar (las tareas de la revisión);
  8. historial de versiones.
- **Reutiliza** `calcularMapa`, `alcanceRoles`, `textoVelneo` y `revisarApp`. Se genera cada vez, así que nunca se queda vieja.
- **Seguridad:** solo estructura, sin datos de negocio; de un rol solo sale el nombre de la variable de entorno de su clave (probado).
- **Editor:** vista «Documentación» en el proyecto, con «Imprimir o guardar en PDF» (el diálogo del navegador, desde un marco sin scripts) y «Descargar HTML». Igual que la revisión y los roles, usa la app cargada, con los valores por defecto.
- **Pruebas:** unitarias con la app de las pruebas de punta a punta (secciones, tablas, historial, sin claves, HTML escapado, sin esquema) y e2e (vista, índice, matriz, datos, eventos, informes, sin datos de negocio, descarga).

## 2027-01-02 · Informes I5: personalización por el usuario final y estilo de la casa

- **Personalización** (`Informe.personalizable`, `PreferenciasInforme`):
  - **Qué puede cambiar el usuario:** solo lo que el desarrollador abre (ocultar y ordenar columnas de la tabla, filtros y orden por los campos permitidos, textos fijos marcados, quitar el logo), desde el botón «Personalizar» del visor.
  - **Dónde se guarda:** en el almacén de preferencias, el mismo que las vistas de las rejillas (`informe:<id>`). El informe original no cambia.
  - **Qué versión se usa:** la propia del usuario; si no tiene, la compartida para su rol; si no, la original. «Restablecer» borra la propia.
  - **Compartir:** los roles de `personalizable.compartir` publican su versión para roles concretos o para «*» (todos).
  - **Seguridad:** el servidor limpia siempre contra lo permitido (campos, operadores, columnas que existen; nunca todas las columnas fuera). Un valor de filtro entra como **dato**: número o booleano según el tipo del campo, o un literal de texto escapado, así que unas comillas no se cuelan como fórmula (probado).
  - **Dónde vale:** en pantalla, en Excel y CSV y en el PDF (el impresor entra con la sesión del usuario).
- **Estilo de la casa** (`tema.informes`: estilos con nombre, cabecera y pie de página, márgenes):
  - vive en el sistema de diseño (compartido por las apps que usan un sistema propio del espacio) y la app lo retoca; `resolverTema` los junta;
  - se aplica **al diseñar**, con los asistentes y con «Aplicar el estilo de la casa», y se guarda desde un informe en la app o en el sistema;
  - una hoja de etiquetas conserva sus márgenes;
  - se comprueba con el validador de la app y al guardar el sistema.
- **Detalle técnico:** el tema guarda el estilo de la casa con una forma suelta y lo comprueba `estiloCasaDeTema`. Así se evita la importación circular tema → informes → esquema de la app → tema, que rompía todas las pruebas.
- **Editor:** en «Datos», «Lo que puede personalizar el usuario»; sobre las pestañas, el cuadro «Estilo de la casa».
- **Pruebas:** unitarias (limpiar, aplicar, literales con comillas y barras, validador, estilo de la casa con sistema y app, etiquetas) y e2e (personalizar, filtro con comillas, CSV con su versión, compartir y restablecer; editor: personalizable y un estilo de la casa que trae el asistente).

## 2027-01-02 · Informes I4b: gráficos, tablas cruzadas y subinformes

- **Gráficos** (elemento `grafico`):
  - barras, barras horizontales, líneas, área, tarta y anillo, con hasta 6 series (suma, cuántos, media, mínimo, máximo);
  - se ordenan por categoría o por valor, y se pueden limitar a las N primeras (el resto, en «Otros»); llevan título, leyenda y valores encima;
  - **filas del ámbito**: en la cabecera o el pie de un grupo, las del grupo; en el título y el resumen, todas; o todas las de otra `fuente`;
  - el motor calcula la especificación (puro) y `opcionGrafico` la convierte en la opción de ECharts, con los números en español;
  - `svgDeGrafico` la dibuja con el ECharts que se le pase: en el servidor, el de Node con ssr, sin DOM (**validado aquí**); en la vista previa del editor, el del navegador.
- **Tablas cruzadas** (`banda.cruzadas`):
  - filas × columnas × valor acumulado, con la columna y la fila de totales; los totales se acumulan sobre las filas, no sobre las celdas (una media total es la de todo);
  - columnas ordenadas y con tope, y se avisa si no caben;
  - van debajo de la banda, sobre su ámbito o sobre otra fuente; si pasan de página, la cabecera se repite.
- **Subinformes** (`banda.subinformes`): otro informe de la app, con sus parámetros por fórmula.
  - Se pintan sus bandas, no su página, con sangría, y su cabecera de columnas se repite; hasta dos niveles.
  - El motor apunta lo que falta (`pendientes`); el runtime lo lee, cada combinación de informe y parámetros una vez, de 4 en 4 y hasta 300 por petición, con la clave del rol, sus reglas y los contextos del subinforme, y vuelve a construir.
  - Un subinforme que el rol no puede imprimir no se pinta.
  - El validador vigila que el informe exista, los parámetros y los bucles, también los indirectos.
- **Editor:**
  - «Gráfico» en la paleta, con sus propiedades (tipo, filas, categoría, series, orden, «Otros», título);
  - en cada banda, «Tablas cruzadas» y «Subinformes», que se ven debajo de la banda en el lienzo;
  - la vista previa dibuja los gráficos y pone los subinformes con sus datos de muestra.
- **IA de informes:** conoce los gráficos, las tablas cruzadas y los subinformes.
- **Pruebas:** unitarias (ámbito del grupo, «Otros», pivote y sus totales, subinformes con pendientes, sangría, niveles y bucles; ECharts de verdad en Node) y e2e (en la app: SVG del gráfico, tabla cruzada, subinforme filtrado, CSV; en el editor: diseñador y vista previa).

## 2027-01-02 · Informes I4a: etiquetas, códigos de barras y QR, imagen de un campo, marca de agua y formato condicional

- **Hoja de etiquetas** (`pagina.etiquetas`):
  - columnas, filas (o las que quepan), tamaño, huecos y orden por filas o por columnas;
  - **empezar en la etiqueta N** (fórmula, para aprovechar una hoja empezada) y **copias por fila** (`#CANTIDAD`, hasta 1.000);
  - cada fila es una etiqueta y la banda de detalle es su diseño; la cabecera y el pie de página siguen, y el resto no se pinta (el validador lo avisa, igual que lo que se sale de la etiqueta o no cabe en la hoja).
- **Asistente de etiquetas:** siete hojas habituales (A4 3 × 8, 3 × 7, 2 × 7, 4 × 10, 2 × 4 y rollos de 100 × 50 y 62 × 29).
  - Pone el nombre, el precio y un Code 128 del campo de código de barras; si no lo hay, un QR con la clave.
  - Añade el parámetro «Empezar en la etiqueta».
- **Códigos** (elemento `codigo`): los formatos de «Generar código», GS1 incluido, con el texto legible opcional.
  - Los dibuja **el servidor**, con ZXing en Node y el .wasm leído del disco, así el servidor no sale a internet; quedó **validado aquí**.
  - En el editor los dibuja el navegador, con el mismo ZXing, que sirve `/api/zxing`.
  - Un valor que no vale se avisa y sale como recuadro.
- **Imagen de un campo** (`imagen` con `origen: "campo"`):
  - el runtime descarga el objeto con la clave del rol y sus reglas de datos y lo incrusta como `data:`, así el impresor no necesita cookie ni red;
  - solo admite direcciones de objetos de Velneo y tipos de imagen, hasta 4 MB por imagen y 60 MB por informe;
  - cada imagen distinta se pide una vez.
- **Arrastrar un campo objeto** al diseñador crea su imagen.
- **`completarDocumentos`** (modelo): el paso asíncrono que dibuja los códigos y pone las imágenes, con el «pintor» de cada sitio.
- **Marca de agua** (`pagina.marcaAgua`): texto o fórmula (vacía no se pinta), tamaño, giro, color y opacidad.
- **Formato condicional en el diseñador:** «Condición N» con negrita, cursiva, color y fondo. El modelo ya lo tenía (`estiloSi`).
- **«Datos»:** tamaño de papel propio (rollos), hoja de etiquetas y marca de agua.
- **IA de informes:** conoce los códigos, la imagen de un campo, las etiquetas y la marca de agua. Se corrigió que le decíamos `if(c, a, b)`: en Velella es `choose(c, a, b)`.
- **Simulador:** el IMG de ART_M se enseña como la URL del objeto también después de grabarlo, como en Velneo.
- **Pruebas:** unitarias del modelo (motor, rejilla, copias, empezar en N, marca, validador, asistente con las siete hojas), del runtime (ZXing en Node: EAN-13, QR, GS1 Data Matrix, valores que no valen) y del editor; e2e de la app (etiquetas con fotos y códigos, avisos, PDF) y del editor (asistente, condición, marca, vista previa con códigos).

## 2027-01-02 · Informes I3b: IA de informes, asistentes de fichas y documento, estilos y contextos

- **IA de informes** (`modelo/src/informes/ia.ts`, `editor/lib/ia/informe.ts`, `POST /api/ia/informe`):
  - **Qué recibe:** la petición, el informe abierto (estructura) y la **estructura** de las tablas que tocan: las del informe, las que nombra la petición y sus maestros. Nunca datos.
  - **El formato en el texto del sistema** sale de los propios esquemas, pieza a pieza (`formaDe`), así no se desfasa. El formato entero, de una vez, ocupaba 18.800 caracteres y se cortaba por dentro.
  - **Cómo responde:** propone el informe entero con `proponer_informe`. El juez (esquema + validador con el esquema de Velneo) devuelve los errores y la IA tiene dos intentos más. Los avisos se enseñan pero no impiden proponer. Si solo le preguntan algo («¿por qué sale vacía?»), contesta con texto.
  - **Límites y registro:** los mismos que el generador (origen, por minuto, tope diario por app y por persona). El registro solo lleva cifras (agente «informe»).
  - **Editor:** una caja «Pedir un cambio a la IA» en cada informe y «Con IA» en «Nuevo informe». La propuesta se ve con datos de muestra antes de aceptarla, y aceptar es un cambio normal (Ctrl+Z).
- **Asistentes nuevos** (sin IA):
  - **fichas:** cada registro con sus campos en dos columnas, etiqueta encima del valor y el maestro por su nombre; opcionalmente, una por página;
  - **documento de cabecera y líneas** (albarán, factura): parámetro con la clave (admite lotes), cabecera como registro, líneas filtradas por su puntero, datos de la cabecera en un marco, tabla con totales y «Página X de Y». `lineasPosibles` encuentra las líneas por los plurales y por los punteros.
- **Fórmulas:** `leerRuta` busca la clave con puntos (el maestro ya resuelto, `CLT.NAME`) en cualquier nivel, así funciona `datos.cabecera.CLT.NAME`.
- **Contextos de datos en los informes** (`Informe.contextos`): se aplican al leer sus fuentes, como en una página (`ctx.contextosDatos`). El validador comprueba que existan.
- **«Datos»:** casillas de contextos y editor de **estilos con nombre**, con muestra.
- **Etiquetas:** pasan a I4, porque necesitan varias columnas por página y el motor aún no las tiene.
- **Pruebas:** unitarias (sistema, contexto, juez, fichas, documento con lote y maestro de la cabecera, `leerRuta`, IA en el servidor con el simulado) y e2e (nuevo con IA que se corrige, cambio aceptado y deshecho, pregunta, fichas, documento, estilos).

## 2027-01-02 · Informes I3a: diseñador visual y pestaña «Datos»

- **I3 se parte en dos:** I3a, el diseñador (esta entrada), e I3b, la IA de informes (la siguiente).
- **Pestaña «Diseño»** (se abre por defecto, `componentes/disenador-informe.tsx`):
  - lienzo de la página en mm, con las bandas apiladas en el orden en que se pintan;
  - arrastrar para mover, tirador para el tamaño y el borde de la banda para su alto;
  - ajuste a 1 mm (Alt: libre) y **guías** que pegan a los bordes de los vecinos y de la banda;
  - Mayús+clic para elegir varios; alinear (izquierda, centro, derecha, arriba, abajo, igualar ancho) y repartir;
  - teclado: flechas (Mayús: 5 mm), Supr, Ctrl+C, Ctrl+V y Ctrl+D;
  - **arrastrar un campo de Velneo** a una banda crea el texto con su fórmula y el formato de su tipo;
  - paleta: texto, línea, rectángulo, logo y número de página;
  - zoom que **ajusta la página al ancho** (o 50–150 %); el lienzo se reparte según el ancho de su hueco (container queries), no el de la pantalla.
- **Tabla rápida:** sus bandas se ven en gris tal como se desplegarán. «Convertir la tabla en bandas» las vuelve editables.
- **Propiedades:**
  - de un elemento: posición y tamaño, texto fijo o fórmula (una fórmula rota no se guarda), formato, crecer, letra, colores, estilo con nombre y «solo se ve si»;
  - de una banda: alto, fondo, crecer, mantener junto, saltos, «solo se ve si» y **listas de otra fuente** (fuente, vínculo, título, sangría, «sin datos» y columnas).
- **Pestaña «Datos»** (`informe-datos.tsx`):
  - página y márgenes;
  - fuentes (lista, registro, búsqueda o proceso, con filtros, orden y variables) y cuál recorre el detalle;
  - parámetros, variables (por fila o acumuladas, con reinicio y corrida) y grupos (orden, repetir cabecera, página nueva);
  - «ordenar por grupos» y tope de filas.
- Cada gesto es un cambio (una entrada de Ctrl+Z); los controles guardan al salir del campo o con Intro. Los cambios seguidos con la misma descripción se funden en uno: por eso el vínculo tiene «campo del vínculo» y «valor del vínculo».
- **Refactor:** `EditorColumnas` se comparte entre la tabla rápida y las listas. Lo puro del diseñador va en `lib/disenador-informe.ts`, con pruebas unitarias.
- **e2e:** convertir la tabla, arrastrar un campo, mover con ratón y flechas, propiedades, fórmula rota, copiar, pegar, borrar, fuente nueva, variable, lista vinculada, vista previa y deshacer.

## 2027-01-02 · Informes I2: PDF en el servidor, Excel y CSV, lotes

- **Impresor:** Gotenberg (Chromium) al lado del runtime o del agente. Se usa su ruta de **URL**: abre la propia página `/vf-informe`, con el mismo paginador que en pantalla, espera a `window.vfInformeListo` y la imprime con el `@page` del informe.
- **Pase de impresión** (`lib/impresion.ts`): el impresor no tiene la cookie del usuario. El servidor le da un pase:
  - de un solo uso y con 2 minutos de vida;
  - atado a la app, al informe y a la consulta exacta;
  - con la sesión (rol y variables) de quien lo pidió;
  - en memoria, guardando solo su SHA-256.
  
  En el agente, el impresor repite `X-Forwarded-Host` para que el agente sepa de qué app es.
- **`/api/vf-informe/<id>?formato=pdf|xlsx|csv`**: sesión y rol como en la página. Sin impresor, el PDF da 503 y el informe se imprime desde el navegador.
- **Excel y CSV** (`informes/exportar.ts`) salen del documento lógico: los mismos grupos, totales y listas, en las columnas de la cabecera. Los números van como números (se guarda el valor sin formatear).
  - El .xlsx se escribe con el ZIP propio, que pasa del editor al modelo: sin dependencias.
  - El CSV va con «;», coma decimal y BOM.
- **Lotes:** un parámetro con varios valores (`?pedido=1&pedido=2`) saca un documento por valor, cada uno con su «Página X de Y», en una sola vista o en un solo PDF (hasta 200). En el comando, un parámetro que da una lista (la selección de una rejilla) es un lote.
- **Comando «Informe de la app»:** destinos nuevos PDF, Excel y CSV. El visor tiene los botones PDF (si hay impresor), Excel y CSV.
- **Despliegue:**
  - servicio `impresor` opcional (perfil de Compose `impresor`) en el agente y en la nube;
  - va en una red `internal` **sin salida a internet** y con `--chromium-allow-list` solo hacia el runtime;
  - README con la explicación de los perfiles y las redes internas.
- **Pruebas:**
  - un impresor de mentira con el Chromium de Playwright implementa la misma ruta de Gotenberg: rechaza las URL no permitidas y no deja cargar nada de fuera;
  - e2e: PDF A4 de 1 página, pase gastado, Excel, CSV y lote;
  - unitarias de pases y exportación.
- **[VALIDAR] en el servidor con el Gotenberg real:** el nombre de la opción `--chromium-allow-list` y que `waitForExpression` espera al paginador.

## 2027-01-01 · Informes con varias fuentes: listas dentro de bandas

- **Lo pidió Frankie:** un informe puede tener más de un origen de datos. Ya podía leer varias fuentes, pero el detalle solo recorría una; las demás, solo como registro (`datos.X.CAMPO`).
- **Listas dentro de bandas** (`BandaInforme.listas`, `SubLista`): cualquier banda pinta debajo una o varias listas de **otra fuente**, cada una con sus columnas, sus totales, título, sangría y «sin datos»:
  - **vinculadas a la fila en curso** (`vinculo: { campo, valor }`): cada pedido con sus líneas, cada artículo con los de su familia;
  - **sueltas** (sin vínculo): una sección aparte en el título o el resumen;
  - dentro de la lista, `#CAMPO` es su fila y `padre.CAMPO` la fila de la banda. Si la lista sigue en otra página, su cabecera se repite.
- **Lectura en el servidor:** si la fuente vinculada tiene filtros propios, se lee una vez y el motor reparte las filas; si no, **una consulta por cada valor distinto del vínculo** (de 4 en 4, hasta 500), así nunca se lee la tabla entera.
- **Validador:** vínculo en una banda sin fila, `padre.` fuera de una lista, campos de la fuente de la lista, una fuente vinculada por dos campos o usada vinculada y suelta a la vez.
- **Pruebas:** unitarias (pedidos con líneas, 3 = "3" como en Velneo, cabecera repetida, datos de muestra vinculados) y e2e contra el simulador (artículos con los de su familia, pedidos por familia, catálogo en el resumen).
- **Refactor:** `piezasTabla` da las bandas de una tabla, y la usan la tabla principal y las listas.

## 2027-01-01 · Informes de la app (I1): motor por bandas, paginador y pestaña «Informes»

- **Decisión de Frankie:** el diseño de `claude/INFORMES-DISENO.md` (motor propio por bandas, paginador propio, impresor con Chromium en I2) y su orden de entregas.
- **Modelo** (`src/informes/`):
  - `app.json › informes`, con bandas, grupos, variables, tabla rápida, estilos y página. Solo se añade y no hace falta migración: el formato sigue en 0.5, como las listas; se apunta en CAMBIOS-MODELO;
  - el motor construye el documento lógico: ordena de forma estable por los grupos, calcula totales finales (un total puede ir en una cabecera) y corridos (saldo), y formatea en es-ES;
  - el paginador: textos que crecen y bajan solo lo que tienen debajo, saltos, «mantener junto», repetir la cabecera de columnas y las de grupo, «Página X de Y», totales por página y suma y sigue. Una banda no se parte;
  - el HTML va en mm, con los textos escapados y solo imágenes propias;
  - el validador revisa fuentes contra el esquema, fórmulas y su contexto, variables, estilos, roles, elementos que se salen o se solapan y la página sin sitio;
  - el asistente de tabla pide «desde» y «hasta» en los documentos y pone totales; los datos de muestra salen del esquema.
- **Runtime:**
  - `/vf-informe/<id>` exige sesión y rol, valida los parámetros por su tipo y pregunta los que faltan;
  - los datos se leen con la clave del rol y sus reglas de datos, enteros hasta `limiteFilas`, con un plazo propio (`VFRAME_PLAZO_INFORME_MS`, 60 s);
  - el visor mide con el DOM, pagina e imprime desde el navegador (también para guardar en PDF).
- **Comando nuevo «Informe de la app»** (`informeApp`): abre el informe con sus parámetros, para verlo o para imprimirlo. **Ya había un «Imprimir informe»**, el PDF de vReport hecho por un proceso, y lo dejo tal cual: los dos conviven.
- **Editor:** pestaña «Informes» con el asistente (tabla y agrupar por), columnas (título, fórmula, ancho, formato, total, orden), roles, papel, la definición en JSON y una vista previa con datos de muestra. El validador también revisa el comando.
- **Deuda (se resuelve en su entrega):**
  - el documento lógico viaja al navegador: con muchas filas pesa (I2: PDF en el servidor con el impresor);
  - las páginas de un informe no aplican los contextos de datos, solo las reglas de datos (I2);
  - sin diseñador visual ni IA de informes (I3);
  - una banda más alta que la página se corta con aviso.

## 2027-01-01 · Agente junto al vServer del cliente (N2)

- **Decisiones de Frankie:** un subdominio por app; un solo proceso para todas las apps; las claves de producción en un fichero por app en el servidor; Caddy con certificados solo para los subdominios de sus apps.
- **Runtime en modo agente** (`VFRAME_AGENTE`):
  - cada petición se sirve con la app de su subdominio (`hosts.json`); `X-Forwarded-Host` primero, porque Next pinta la página tras la redirección de una acción con el host con el que arrancó;
  - cada vuelta (30 s) informa a la nube, recibe qué servir y se pone al día: descarga, comprueba la firma con la clave fijada al emparejar y no deja entrar una versión de otra app; si no arranca, sigue la anterior; volver atrás sin descargar; **sin nube sigue sirviendo**;
  - «Ayuda» también en el agente (el token de cada app llega en la misma vuelta; en la nube se calcula con HMAC y solo se guarda su huella);
  - `/api/vf-agente/permitido` para el «on demand TLS» de Caddy; `/api/salud` dice si está emparejado y cómo fue la última vuelta.
- **Nube:** migración `005_agentes.sql` (agentes, credenciales por huella, códigos de un solo uso, despliegues); `/api/agente` (emparejar, estado, version; un agente solo ve sus despliegues); página «Agentes» (código de 10 minutos con los comandos, estado, quitar); en «Publicar», «Servir en un agente» con su subdominio y «Poner en…» para volver atrás; el registro lo apunta.
- **Instalación:** `despliegue/agente/` (compose con agente y Caddy, `env.ejemplo`, `app.env.ejemplo` y guía). La imagen trae las órdenes `emparejar` y `estado`.
- **Pruebas:** unitarias del agente (firma, otra app, volver atrás, sin nube, nombres raros) y del almacén en PostgreSQL; **e2e de la nube con un agente de verdad** (14): código → `emparejar` → servir en `art.localhost` → el agente recoge la versión → el usuario entra con su usuario de Velneo por el subdominio → «Ayuda» → volver atrás.
- **Encontrado y arreglado:** la prueba de producción daba por buena la entrada porque el título de la pantalla de entrar contiene «Artículos»; ahora mira el título exacto.
- **[VALIDAR] en un servidor real:** Let's Encrypt «on demand» y el acceso al vServer por `host.docker.internal` desde el contenedor.

## 2027-01-01 · «Preparar Velneo» y el login en JavaScript

- **Decisiones de Frankie:** los procesos del login pasan a **JavaScript** (su regla: todo en JS); los campos `FWK_*` van **directamente en USR_M**; **pantalla propia** por app.
- **Login en JS** (`velneo/FWK_LOGIN_INICIO.js`, `FWK_LOGIN.js`, `FWK_SESION_VALIDA.js`, `FWK_SESION_INICIO.js`), el mismo contrato que los de comandos (VELNEO-LOGIN-PROCESOS.md):
  - bloque de configuración que Velella rellena: tabla (con el `idRef` del inspector, p. ej. `velneo_verp_2_dat/USR_M`), índices, campos y modo de la contraseña;
  - **la contraseña se reconoce sola** («auto»): en claro (igualdad exacta) o un hash hexadecimal por su longitud (MD5, SHA-1, SHA-2, SHA-3, BLAKE2), comparando el hash de lo escrito; el hash tal cual no sirve para entrar;
  - contador de fallos con bloqueo de 15 minutos en una transacción corta; `CLAVE` se vacía siempre; usuario inexistente = clave mala;
  - `FWK_SESION_INICIO` con las variables de sesión de la app (EMPRESA de `FWK_EMPRESA`, EJERCICIO del año) y solo con un rol del usuario.
  - **[VALIDAR] en tu vERP:** `theApp.calculateHash` (texto o enumeración), `fieldToDateTime` como `Date`, `setVar` numérico y la búsqueda por `NAME` en mayúsculas.
- **Modelo:** `CAMPOS_USUARIOS`, `PROCESOS_LOGIN`, `scriptsLogin`, pasos de cada pieza.
- **Editor:** vista «Preparar Velneo» (botón junto a «Probar conexión» y dentro de su ventana). Pasos por grupos (Conexión, Roles, Piezas, Login, Documentos) comprobados en vivo y con el esquema: procesos, **sus variables** y el permiso de la clave del login. Cada paso que falta: cómo se hace, tabla de campos y el JS para descargar. «N de M listos».
- **Pruebas:** los 4 scripts ejecutados con un Velneo de mentira (claro, hash, mayúsculas, bloqueo, sin acceso, roles); pasos en unitarias; e2e de ficheros (todo listo; con Velneo caído, la conexión en rojo) y de la nube (app con login: campos y procesos, descarga de `FWK_LOGIN.js`).

## 2027-01-01 · Correo saliente (Brevo por SMTP)

- **Decisiones de Frankie:** orden correo → asistente de Velneo → agente; proveedor Brevo; **sin correo a los usuarios de las apps** (el aviso de respuesta se ve en «Ayuda»).
- **Tres modos** (`VFRAME_CORREO`): `smtp`, `fichero` (pruebas) y `apagado` (por defecto: todo sigue funcionando con enlaces para copiar). Una dependencia nueva: `nodemailer`, sin dependencias propias. Un correo que falla nunca rompe lo que lo provocó.
- **Correos:**
  - invitación con email (el enlace se sigue enseñando);
  - «¿Has olvidado tu contraseña?» en la pantalla de entrar: siempre la misma respuesta (no dice qué emails tienen cuenta) y el mismo límite que entrar (5 por email y 30 por IP cada 15 minutos);
  - avisos de soporte al equipo: incidencia nueva → editores y propietarios; el cliente escribe → quien la tiene asignada (o todos). **Sin el texto del cliente**: número, app y motivo, con enlace a `/soporte?incidencia=N`, que abre su ficha.
- **«Mi cuenta»:** casilla para apagar los avisos de soporte (migración `004_avisos.sql`).
- **Despliegue:** variables `CORREO`, `SMTP_*` y `CORREO_DE` en `.env`; guía de Brevo en `despliegue/nube/README.md` §8. Se enciende cuando esté el dominio (SPF y DKIM).
- **Pruebas:** unitarias (modos, escapado, cabeceras inyectadas, límite de peticiones, destinatarios); e2e de la nube (12) con correo en fichero: invitación por correo, contraseña olvidada (también con un email sin cuenta), apagar avisos y aviso de incidencia sin el texto del cliente.

## 2027-01-01 · Dos logins que no se mezclan; arreglo del login en la vista previa

- **Aclarado por Frankie:** el login de **Velella** va por PostgreSQL y es para los **desarrolladores**; el de **las apps generadas** va contra la **tabla de usuarios de Velneo** (`FWK_LOGIN*`). Una app sin login es modo desarrollo. Escrito en NUBE-MINIMA.md §1.1.
- **«Ayuda» solo para usuarios de Velneo con sesión:** se quita el identificador por navegador para apps sin login que se había añadido en E4.
- **Cookies separadas:** el editor sigue con `vframe_sesion`; las apps pasan a `vf_app_sesion` (y `vf_app_pendiente`). Compartían nombre y, en el mismo host (pruebas, localhost), entrar en la app cerraba la sesión del editor. Las sesiones abiertas de las apps se pierden una vez al actualizar.
- **Arreglo:** en la vista previa de la nube no se podía entrar en apps con login (entrar, cambiar de empresa o rol, abrir objetos y los documentos usaban la app fija del proceso). Ahora usan la app de la petición; una prueba de guarda impide volver a usar la fija fuera de `/api/salud`.
- **Simulador:** `FWK_LOGIN_INICIO`, `FWK_LOGIN` y `FWK_SESION_VALIDA` (usuario PEPE). La app de las pruebas de la nube lleva login; las pruebas entran con él en producción y en la vista previa.

## 2027-01-01 · Soporte (E4): «Ayuda» en las apps publicadas y tablero de incidencias

- **Decisiones de Frankie:** solo en la nube; el botón «Ayuda» lo ven todos los usuarios; se cierra cuando el cliente confirma o tras 7 días publicada sin respuesta. La IA queda fuera del chat del cliente.
- **Recorrido:** el cliente cuenta qué pasa desde la app → tarjeta en el tablero (Nueva) → el equipo responde (En análisis) → «Crear propuesta» (En curso) → «Pedir revisión» en la propuesta (En revisión) → fusionar y publicar → Publicada, con aviso al cliente → «Resuelto» (Cerrada) o «Sigue pasando» (se reabre).
- **Canal runtime ↔ nube:** al publicar, el editor entrega al runtime la dirección y un token de soporte nuevo (`/api/vf-publicacion/soporte`). El runtime lo guarda en `soporte.json`; en la nube solo queda su huella. El navegador habla solo con su servidor (`/api/ayuda`), y el servidor con la nube (`/api/soporte`, con el token). Se puede apagar por destino.
- **Quién informa:**
  - con login, el usuario de Velneo de la sesión;
  - sin login, un identificador al azar por navegador (cookie), para que cada persona vea solo lo suyo. Amplía la decisión «usuarios que han entrado»: a confirmar con Frankie.
- **Contexto adjunto:** página, versión y los últimos errores, limpios de datos (correos, textos entre comillas y números). El cliente ve qué se adjunta y que va a la nube.
- **Editor:**
  - página Soporte: columnas, filtros, métricas del servicio, ficha con conversación, notas internas, clasificación, asignación y contexto;
  - aviso con el número pendiente en el menú de la cuenta;
  - las incidencias enlazadas aparecen en la banda de la propuesta.
- **Base de datos:** migración `003_soporte.sql` (canales, incidencias y mensajes), con seguridad por fila por espacio en incidencias y mensajes.
- **Pruebas:**
  - unitarias de reglas, almacén en PostgreSQL y runtime;
  - guardas: la ruta `/api/soporte` es la única con `exigirSoporte`;
  - e2e de la nube (11): el ciclo entero, del cliente a Cerrada, con el runtime de producción.

## 2027-01-01 · Publicar en el VPS: app.DOMINIO en la nube (para la demo)

- **Decisión de Frankie:** para la demo de esta semana, publicar apps en el mismo VPS. El agente completo (N2: descarga desde la nube y funciona sin ella) sigue pendiente.
- **Compose de la nube:**
  - servicio `app` (runtime de producción, una app) con su volumen de versiones, límites de memoria y CPU;
  - conexión de producción con Velneo en `produccion.env`, solo en el servidor; lo lee el usuario 10001;
  - Caddy sirve `app.DOMINIO` y no deja pasar `/api/vf-publicacion` desde internet.
- **Publicar por la red interna:** `VFRAME_DESTINOS_INTERNOS=app` deja publicar a `http://app:3000`. Fuera de los nombres declarados, sigue siendo https:// o localhost.
- **`npm run nube -- clave-publica <espacio>`:** la clave pública de firma para `APP_CLAVE_PUBLICA`. El runtime también la lee de `VFRAME_CLAVE_PUBLICA_FICHERO`, en cada publicación.
- **Registro:** apunta también «Versión publicada» y «Versión puesta en marcha» (qué versión, a qué destinos y la nota, nunca el token).
- **Pruebas:**
  - e2e de la nube: 10, nueva la de publicar desde el editor en PostgreSQL al runtime de producción, ver la app servida con la conexión del servidor, comprobar que el token no llega al navegador y verlo en el registro;
  - unitarias de destinos internos y de la clave desde un fichero.
- **Guía** (`despliegue/nube/README.md` §4): token, clave pública, certificado del vServer en `produccion.env` y el destino `http://app:3000`.

## 2027-01-01 · El producto pasa a llamarse Velella (de TentaCode)

- **Decisión de Frankie:** VFRAME se llama **Velella** y es un producto de **TentaCode**, la empresa de Frankie y Juanjo. Motivo: VFRAME coincidía con otros productos y con un término técnico muy común. Detalles en IDENTIDAD-VFRAME.md §0.
- **Cambiado, lo que se ve:**
  - textos del editor y del runtime, títulos de página y logotipo («VELELLA»);
  - el emisor del segundo factor en la app de códigos; solo afecta a las altas nuevas;
  - el nombre del tema por defecto y los mensajes de las piezas de Velneo;
  - README y guías; ficheros de marca `docs/marca/velella-*.svg`; componente `SimboloVelella`.
- **Imágenes:** `ghcr.io/fran13gml/velella-editor` y `velella-runtime`. El compose pasa a `velella-nube` y la ruta de instalación a `/opt/velella`.
- **Sin cambiar** (nombres internos, para no migrar instalaciones):
  - variables `VFRAME_*`, cookies, papeles de PostgreSQL y carpetas `.vframe/` y `VFRAME-apps`;
  - paquetes `@velneo-builder/*`;
  - la carpeta compartida `VFRAME` del disco de pruebas de Velneo y los nombres de transacción de `FWK_DISCO.js`.
- **Pendiente (Frankie):**
  - renombrar el repositorio en GitHub (redirige el nombre antiguo);
  - comprobar en TMview las marcas Velella y TentaCode;
  - pedir la certificación negativa de TentaCode;
  - dominio.

## 2026-12-31 · Nube N1.4: vista previa por sesión, certificado por conexión, imágenes en ghcr.io y despliegue en el VPS

- **Decidido (Frankie):** dominio propio (`editor.` y `vista.`, más adelante `app.`) y copias en Contabo Object Storage.
- **Certificado del vServer por conexión** (`@velneo-builder/conector/certificado`, con undici):
  - `VELNEO_CA` (PEM o base64) o `VELNEO_CERTIFICADO=sin-comprobar`;
  - `NODE_TLS_REJECT_UNAUTHORIZED=0` ya no toca el proceso; una guarda impide volver a ponerlo;
  - probado contra un servidor HTTPS real con certificado propio.
- **Vista previa en la nube, por sesión × app:**
  - el editor da un testigo de un solo uso (5 min) y la vista lo canjea por la red interna (`/api/interna/vista/*`, con el secreto);
  - la vista recibe la definición, el esquema, las imágenes, el tema resuelto y la conexión;
  - la conexión vive **solo en memoria**; a disco (tmpfs) solo va la definición;
  - el navegador recibe una cookie propia;
  - la sesión del editor se comprueba en cada consulta: al salir, la vista se cierra.
- **Runtime:** la app se resuelve por petición (`appDeLaPeticion`, 12 sitios). Con ficheros y en producción, igual que antes.
- **En el editor de la nube:**
  - cambiar la conexión de desarrollo: dirección, clave por rol, diseño y certificado; las claves nunca vuelven al navegador;
  - importar un .zip (lector propio con límites);
  - página **Registro** para el propietario.
- **Despliegue** (`despliegue/nube/`):
  - compose con postgres, editor, vista y Caddy, con límites de memoria y CPU;
  - arranque de PostgreSQL con el usuario sin privilegios;
  - copias cifradas con age a Contabo (`copia.sh`, `restaurar.sh --prueba`);
  - guía paso a paso en `despliegue/nube/README.md`.
- **CI:** el job «Imágenes Docker» construye el runtime y el editor y los comprueba: producción, vista, y el editor migrando y arrancando. Tras las pruebas, en main, los publica en ghcr.io.
- **Pruebas:**
  - e2e de la nube: 9 en verde, con un simulador de Velneo y la vista de verdad;
  - modo ficheros: 141;
  - unitarias nuevas: certificado, conexión, zip e importar a PostgreSQL.
- **Deuda:**
  - [VALIDAR] en el VPS: la red de Docker hacia el 4443, Let's Encrypt y las copias;
  - las apps publicadas en el mismo VPS entrarán en este compose (`app.`);
  - el registro aún no apunta las publicaciones;
  - las vistas se guardan en la memoria del editor (un solo proceso).

## 2026-12-31 · Nube N1.3 (2.ª parte): pantallas de cuentas y pruebas de punta a punta en la nube

- **Acciones de cuenta** (`app/acciones-cuenta.ts`):
  - entrar, código, salir;
  - invitación (leer y aceptar), enlace de contraseña (leer y usar);
  - «Mi cuenta»: contraseña, segundo factor con QR en SVG (librería `qrcode`, JavaScript puro) y cerrar las demás sesiones;
  - miembros (invitar, cambiar permiso, quitar, enlace de contraseña) y elegir espacio.

  El nivel «publica» (sin sesión y **sin espacio**: no puede tocar ninguna app) **solo vale en ese fichero**; lo comprueba la guarda.
- **Pantallas:**
  - `/entrar` (con el paso del código), `/invitacion/<testigo>` y `/restablecer/<testigo>`, todas con `no-referrer`: el testigo no sale a otras webs;
  - `/espacios`, `/cuenta` y `/miembros` (solo el propietario);
  - menú de la cuenta en el inicio y en la barra del editor;
  - con solo lectura, el editor dice «Solo lectura», sin «Guardar», y el inicio no enseña «Nueva app»;
  - en la nube no hay «Añadir una app existente» (es del modo ficheros).
- **Herramientas:** `npm run nube -- propietario <email> "<nombre>" <espacio>` y `restablecer <email>` dan un enlace de un solo uso.
- **Pruebas de punta a punta en la nube** (`pruebas/e2e-nube`, `npm run e2e:nube`, también en CI con un servicio PostgreSQL):
  - base de datos nueva en cada ejecución, dos espacios y la app de pruebas importada;
  - 7 pruebas, todas en verde:
    - sin sesión todo lleva a entrar, y la IA responde 401;
    - el propietario pone su contraseña con el enlace (que no vale dos veces), entra y guarda;
    - invitar con solo lectura: la invitada crea su cuenta, ve lo guardado, no puede guardar ni entrar en Miembros, y la invitación no vale dos veces;
    - otro espacio no ve la app;
    - segundo factor (QR, código incorrecto, código de verdad, sin código no se entra);
    - enlace de contraseña que cierra las sesiones;
    - quitar a alguien le deja sin acceso al momento, y el único propietario no puede dejar de serlo.
- **Probado a mano con el editor de verdad en la nube:** las mismas pantallas, con capturas.
- **Arreglos:**
  - la tabla de Miembros se rompía por la columna de botones;
  - en «Mi cuenta», los botones ocupaban todo el ancho;
  - nombre accesible duplicado en el enlace creado;
  - en la nube, «Falta el .env» pasa a «Sin conexión de desarrollo».
- **Prueba unitaria que dependía de la hora:** `limites.test.ts` buscaba «99» en las entradas de auditoría, y la fecha `…05.299Z` lo contenía. Ahora se mira sin la fecha y con un valor que no sale por casualidad.
- **Prueba inestable en CI:** `ficha-erp.spec.ts` falló dos veces en CI al abrir «⋯» (el clic llegaba antes de que la página fuera interactiva); aquí pasaba siempre. El paso repite el clic hasta que se abre el menú.
- **Deuda:**
  - en la nube aún no se puede cambiar la conexión de desarrollo de una app ya creada (en ficheros, se edita su .env): para N1.4;
  - el registro de auditoría se escribe, pero no hay pantalla para verlo.

## 2026-12-31 · Nube N1.3 (1.ª parte): cuentas, sesiones y que todo compruebe sesión y permiso

Decisiones de Frankie (`claude/NUBE-MINIMA.md` §8): cuentas solo por invitación, contraseña olvidada sin correo (enlace del propietario o comando en el servidor) y segundo factor opcional (SMS, quizá más adelante).

- **Migración 002:**
  - `cuentas`, `miembros`, `sesiones`, `invitaciones`, `enlaces_clave`, `intentos` y `registro` (auditoría);
  - `miembros` con seguridad por fila «mi espacio o mi cuenta»;
  - `espacios` deja ver además los míos, para elegir uno.
- **`lib/auth/`:**
  - `claves.ts`: scrypt (2¹⁷, 8, 1), que viene con Node; **no argon2**, para no meter una dependencia nativa (señalado en §8.1). Comparación en tiempo constante, y con un email que no existe tarda lo mismo. Testigos de 32 bytes, de los que solo se guarda la huella SHA-256;
  - `totp.ts`: RFC 6238 sin dependencias, probado con los vectores del RFC;
  - `cuentas.ts`:
    - propietario con enlace para poner la contraseña;
    - entrar, con límite de 5 fallos por email y 30 por IP en 15 minutos; los mensajes no dicen si el email existe;
    - segundo factor: un mismo código no vale dos veces;
    - sesiones que caducan a las 12 horas sin uso y a los 30 días;
    - invitaciones de un solo uso, aunque dos la usen a la vez;
    - el espacio nunca se queda sin propietario; quitar a alguien le deja sin acceso al momento;
    - enlaces de contraseña de una hora; cambiar la contraseña cierra las otras sesiones.
- **`lib/sesion.ts`:** el contexto de cada petición.
  - Las **31 acciones del servidor** son ahora `accion(permiso, …)`: lectura, editor o propietario. La sesión, el segundo factor, el espacio y el permiso se comprueban antes de ejecutar nada.
  - Las páginas van por `exigirPagina`, que manda a `/entrar`, al código o a elegir espacio. Las rutas de la IA van por `exigirRuta` (401 o 403).
  - `almacenes()` toma el espacio de la sesión: **fuera de un contexto comprobado, en la nube, falla**.
  - El autor es el nombre de la cuenta.
  - En modo ficheros, todo como siempre.
- **Guarda** (`almacenes.test.ts`): toda función exportada de un fichero «use server» tiene que ser `accion(…)`, toda ruta `exigirRuta` y toda página (menos las de entrar) `exigirPagina`. Comprobado metiendo una acción sin comprobar: la prueba falla.
- **Pruebas:**
  - `auth.test.ts` (11) y `sesion.test.ts` (5), contra PostgreSQL:
    - sin sesión no se ejecuta nada;
    - con lectura no se guarda;
    - el propietario sí;
    - otro espacio no ve nada;
    - con el segundo factor pendiente, nada;
    - quitado del espacio, solo lo de su cuenta.
  - Editor: 126 pruebas con PostgreSQL.
- **Siguiente:** las pantallas: entrar, invitación, restablecer, «Mi cuenta», «Miembros» y elegir espacio, más las pruebas de punta a punta en la nube.

## 2026-12-31 · Nube N1.2: almacén en PostgreSQL, aislamiento por espacio y dos personas en la misma página

- **Base de datos** (`lib/postgres/`):
  - `001_inicial.sql`: 15 tablas, todas con `espacio`, con **seguridad por fila** (`FORCE`) y la política `espacio = current_setting('vframe.espacio')`;
  - papel `vframe_app` sin `BYPASSRLS`;
  - `migrar.ts`: migraciones numeradas, con bloqueo para que no se apliquen dos a la vez;
  - `bd.ts`: cada operación es una transacción que fija el espacio;
  - `cifrado.ts`: AES-256-GCM con `VFRAME_CLAVE_MAESTRA`. Cada valor va ligado a su sitio: un secreto copiado a otra fila no se descifra.
- **`almacenesPostgres(espacio)`:** la misma interfaz que el de ficheros. `VFRAME_ALMACEN=postgres` y, hasta que haya cuentas (N1.3), `VFRAME_ESPACIO`.
- **Prueba de contrato** (`contrato-almacen.test.ts`):
  - los mismos casos pasan en ficheros y en PostgreSQL;
  - además, en PostgreSQL:
    - **aislamiento:** desde otro espacio no se ve nada, y con SQL a mano la base de datos rechaza escribir en el espacio ajeno; el usuario del editor no puede quitar la seguridad;
    - **concurrencia;**
    - **cifrado;**
    - **importar** la app de pruebas entera, y que se cargue igual.
  - En CI corre con un servicio PostgreSQL 16; sin base de datos, esas pruebas se saltan.
- **Concurrencia optimista:**
  - cada documento tiene su revisión, y el editor guarda sobre las que cargó;
  - si otra persona guardó la misma página, no se pisa: sale «Otra persona ha guardado a la vez», con dos salidas:
    - «Guardar lo mío como propuesta»: con la **base de cuando empezaste**, así la fusión a tres bandas respeta sus cambios;
    - «Descartar lo mío y cargar lo suyo».
  - Fusionar una propuesta también guarda sobre las revisiones que acaba de leer.
- **Importar y herramientas:**
  - `lib/importar.ts`: una app de un almacén a otro, con todo (diario, historial, propuestas, versiones, imágenes…);
  - `npm run nube -w @velneo-builder/editor -- migrar | espacio <nombre> | importar <espacio> <app>…|--todas`.
- **Probado con el editor de verdad sobre PostgreSQL:**
  - la app de pruebas importada (27 páginas), guardar, el diario y el historial;
  - dos navegadores en la misma página: Ana cambia el texto y Luis la variante del mismo botón; Luis ve el aviso y lo guarda como propuesta; sin choques, fusiona, y el botón queda con las dos cosas;
  - «Descartar lo mío» recarga con lo de Ana.
- **Error encontrado:** los diálogos que se abren desde la barra superior («Guardar en una propuesta» y el de conflicto) heredaban su texto claro sobre fondo blanco. Las pruebas no lo veían porque miran el texto, no el color. Ahora se pintan fuera de la barra (portal), y todo diálogo pone su propio color.
- **Prueba inestable arreglada:** `concurrencia.spec.ts` falló una vez al borrar la carpeta de preferencias entre pruebas (`ENOTEMPTY`), porque el runtime estaba escribiendo en ella. Ahora el borrado se reintenta.
- **Deuda:**
  - las pruebas de punta a punta siguen en modo ficheros; una tanda sobre PostgreSQL llegará con N1.4;
  - el autor sigue saliendo de `VFRAME_AUTOR` hasta N1.3.

## 2026-12-31 · Nube N1.1: todo lo que guarda el editor, detrás de `almacenes()`

Decisiones de Frankie (`claude/NUBE-MINIMA.md` §3.5):
- orden: nube mínima → agente mínimo → E4 (soporte) → E3b;
- login con email y contraseña;
- `pg` con SQL a mano;
- la clave de desarrollo en la nube, cifrada;
- el mismo VPS del vServer, con aislamiento.

E4: el cliente informa desde la app en producción, sin IA en su chat, y se mide el servicio, no a las personas.

- **`lib/almacenes.ts`:** las interfaces de todo lo que se guarda.
  - `apps`, `app(id)` con definición, esquema, secretos, destinos, versiones, recursos, diario, historial, ia, propuestas y equipo;
  - `temas`, `clavePrivada` y `gastoDeHoyPersona`.

  Todo es asíncrono. `VFRAME_ALMACEN` elige la implementación (de momento, «ficheros»).
- **`lib/ficheros.ts`:** la implementación en ficheros, con el mismo formato de siempre en disco.
- **Módulos que ya no tocan el disco:** `apps`, `conexion`, `publicar` y `temas`. Sus funciones pasan a ser asíncronas y van al almacén.
- **Módulos nuevos:**
  - `carpetas.ts`: la carpeta de trabajo;
  - `id-app.ts`;
  - `env.ts`: formato .env y `ponerEnTextoEnv`;
  - `ia/gasto.ts`.
- **Prueba de guarda** (`almacenes.test.ts`): solo la implementación en ficheros puede importar `node:fs` en `lib/`, `app/` y `componentes/`. Así nada se salta la nube sin avisar.
- **Visto para N1.4:**
  - la pestaña «Vista previa» sigue la app de `.vframe-activa`, que solo admite una app abierta a la vez; en la nube usará borradores por sesión, como ya hace el lienzo;
  - `NODE_TLS_REJECT_UNAUTHORIZED=0` se pone para todo el proceso; en la nube tiene que ser por conexión.
- **Prueba inestable vista:** `velneo-caido.spec.ts`, «cortacircuitos». Contó 6 intentos en vez de 5 una vez y pasó al repetirla. Depende de tiempos y no tiene que ver con este cambio (el runtime no se ha tocado). Queda apuntada.

## 2026-12-31 · Equipo E3a: propuestas de cambio (borrador propio, revisión visual y fusión por propiedades)

Decisiones de Frankie (`claude/EQUIPO-Y-NEGOCIO.md` §10):
- el borrador vive dentro de la app, «acercándonos a la nube»: detrás de una interfaz de almacén;
- pasar por propuesta es opcional, y cada app se puede proteger;
- aprueba cualquiera, también el autor.

- **Modelo** (`propuestas.ts`, puro):
  - `Propuesta` guarda solo los documentos tocados, cómo estaban al tocarlos (`base`) y la versión del formato;
  - `actualizarPropuesta`, `appConPropuesta`;
  - **`fusionarPropuesta`, a tres bandas:** objetos propiedad a propiedad, listas con id elemento a elemento (con el orden de la propuesta y lo nuevo de la app en su sitio), lo demás entero; quitar algo que el otro cambió es un choque; cada choque se resuelve con `Elecciones`;
  - para la revisión: `textoRuta` (ruta legible del choque, sin claves internas como `raiz`, `hijos` o `props`), `propiedadesCambiadas` (tabla antes → después) y `eventosCambiados` / `diferenciaTexto` (líneas nuevas y quitadas de cada evento).
- **Editor:**
  - `lib/propuestas.ts`: interfaz `AlmacenPropuestas`, hoy en ficheros (`<app>/.vframe/propuestas/<id>.json`), mañana en la nube; ajustes del equipo en `.vframe/equipo.json`, que no es parte de la app;
  - `lib/guardar.ts`: el guardado de la app principal, común a «Guardar» y a «Fusionar»; la app protegida rechaza «Guardar»;
  - `app/acciones-propuestas.ts`: listar, leer, crear (también con los cambios sin guardar), guardar en la propuesta (con el diario marcado), fusionar (exige elegir cada choque y anota quién aprobó), descartar y proteger;
  - **modo propuesta** (`/app/<id>?propuesta=<id>`): la app principal con la propuesta encima; Guardar escribe en la propuesta; una franja avisa y permite revisar o volver a la app;
  - **vista «Propuestas de cambio»:** lista; revisión con choques (con elección), qué cambia en castellano, Salud antes → después, errores que entran o salen, tareas nuevas en Velneo, tabla de propiedades, líneas de eventos, y antes/después de cada página en dos vistas previas;
  - el diario marca las sesiones «en propuesta».
- **Arreglado durante la prueba:** con un choque sin elegir, la revisión enseñaba lo de la app y la página desaparecía de la revisión. Ahora, hasta que se elige, se ve lo de la propuesta.
- **Pruebas:**
  - `propuestas.test.ts` (7);
  - e2e `propuestas.spec.ts`: crear, trabajar sin tocar la app, choque, elegir, fusionar; app protegida, descartar.
- **Pendiente:**
  - E3b: comentarios anclados y revisión por IA;
  - E3c: presencia;
  - en modo ficheros la protección la cumple el editor; quien edite los ficheros a mano puede saltársela (con la nube, el servidor).

## 2026-12-31 · Rendimiento del historial y del guardado

Frankie: «hay que evitar que haya coste de rendimiento con los cambios».
- **Guardar escribe solo lo que cambia.** El almacén compara cada fichero con el de disco y solo reescribe los distintos. Con esa misma lectura devuelve cómo estaba la app, para el diario y el historial. Ya no se vuelve a cargar la app entera (con migraciones y `esquema.lock.json`) en cada guardado. Además, el runtime no recarga páginas que no cambiaron.
- **Meses cerrados comprimidos:** `.jsonl.gz`, unas 10-20 veces menos. Se comprimen solos, sin esperar, al primer guardado de un mes nuevo, y uno a uno por app. Si llegan líneas nuevas de un mes ya comprimido (por git), se juntan.
- **Lectura por meses:** la máquina del tiempo y deshacer una sesión solo leen los meses que necesitan. «¿Dónde empieza el historial?» lee solo el mes más antiguo.
- **`VFRAME_HISTORIAL_MESES`** (opcional) borra los meses más antiguos; por defecto se guarda todo.
- **Pruebas:** `historial-rendimiento.test.ts` (2).

## 2026-12-30 · Equipo E2: historial de documentos, deshacer una sesión, máquina del tiempo y tablero del equipo

- **Historial de documentos** (modelo `historial.ts`, puro): cada guardado anota, por documento tocado (ajustes de la app o una página), cómo estaba antes y después. Se guarda en `<app>/.vframe/historial/<AAAA-MM>/<autor>.jsonl`, junto al diario, y viaja con git. Funciones:
  - `documentosCambiados` y `reconstruirEn` (la app en un momento);
  - `deshacerGuardados` (deshacer una sesión) y `operacionesHacia` (convierte la diferencia en operaciones del editor);
  - la comparación no tiene en cuenta el orden de las claves.
- **Deshacer esta sesión** (botón en cada sesión del diario):
  - lo que tocó la sesión vuelve a como estaba antes de ella;
  - si alguien lo cambió después, no se toca y se avisa por nombre;
  - se pide confirmación, exige no tener cambios sin guardar y entra como un paso de deshacer (Ctrl+Z lo revierte; hay que guardar para que quede).
- **Máquina del tiempo («Ver la app así»):**
  - reconstruye la app al acabar la sesión y la abre en la vista previa con datos de muestra y selector de página;
  - «Volver la app a este punto» también es un paso de deshacer;
  - si el historial empieza después de ese momento, se marca como aproximado.
- **Presupuesto de IA por persona y día:** `VFRAME_IA_PERSONA_EUR` (5 € por defecto), sumando todas las apps de esa persona. Al pasarlo, la petición se rechaza (429) con un mensaje claro.
- **Tablero del equipo** (pestaña del diario):
  - Salud y problemas que bloquean publicar;
  - tareas pendientes en Velneo y la última publicación (versión, quién y nota);
  - gasto de IA de hoy y del mes frente al tope, y presupuesto por persona;
  - el equipo en 30 días (sesiones, tiempo, cambios, con IA, gasto y publicaciones);
  - «Comprobar destinos»: qué versión corre en cada servidor.
- **Error encontrado en la prueba:** la app reconstruida se devolvía ya validada, con valores por defecto rellenados, y salían decenas de falsos cambios frente a la del editor. Ahora se valida, pero se devuelve en crudo, como la abre el editor.
- **Pruebas:**
  - `historial.test.ts` (5);
  - `registro-ia.test.ts` (4, con el gasto por persona);
  - e2e `diario.spec.ts`: deshacer una sesión, máquina del tiempo y tablero.
- **Deuda:**
  - el historial crece sin compactar [A DECIDIR: compactar a instantáneas mensuales];
  - en modo ficheros todos ven todo (con cuentas en la nube, cada persona lo suyo).
- **Siguiente:** E3, propuestas de cambio (revisión antes de entrar).

## 2026-12-30 · Equipo E1: diario del equipo, autor en cada cambio y gasto de IA por persona

Propuesta aprobada por Frankie (`claude/EQUIPO-Y-NEGOCIO.md`): un historial que se lee, Salud del equipo, propuestas de cambio y centro de negocio. Cada uno ve lo suyo y el propietario el equipo, sin clasificaciones entre personas; las horas se cuentan «de alguna manera» sin obsesionarse. E1 es la base.

- **Modelo** (`diario.ts`, puro):
  - `resumirCambios(antes, después)`: lo que cambió en castellano (páginas, componentes nuevos, cambiados o quitados con qué propiedades, líneas de cada evento, fuentes, variables, ajustes de página y de la app);
  - `agruparSesiones`: una pausa de más de 15 minutos sin guardar cierra la sesión; tiempo aproximado = del primer al último guardado + 5 minutos; Salud al empezar y al acabar;
  - `ultimoCambioDe`: para «¿Quién tocó esto?».
- **Editor (servidor):**
  - al guardar se lee lo que había en disco, se guarda y se anota una línea en `<app>/.vframe/diario/<AAAA-MM>/<autor>.jsonl` (cambios, etiquetas de lo hecho desde el último guardado, Salud). Va dentro de la carpeta de la app para que viaje con git, y un fichero por persona para que dos no choquen. Si el diario falla, el guardado sigue. `VFRAME_DIARIO=0` lo apaga;
  - autor: `VFRAME_AUTOR` o el usuario del sistema (`lib/autor.ts`, también para Publicar);
  - **el registro de la IA pasa junto al diario** (`<app>/.vframe/ia/<AAAA-MM>/<autor>.jsonl`) con el autor de cada petición; lo de antes (`<apps>/.vframe-ia/…`) se sigue leyendo.
- **Editor (vista «Diario del equipo»** en Vistas de la app):
  - filtros por persona, página, periodo y «solo con IA»;
  - tabla por persona y día (sesiones, tiempo aproximado, cambios, gasto de IA);
  - sesiones con sus páginas, cambios, cuántos con IA y Salud antes → después;
  - «¿Quién tocó esto?» en el panel del componente y en el evento.
- **Arreglo de accesibilidad:** la etiqueta de cada propiedad del panel apuntaba a un `div`, así que los campos no tenían nombre para un lector de pantalla. Ahora nombra el primer control de dentro.
- **Pruebas:** `diario.test.ts` (4), `registro-ia.test.ts` (3) y `diario.spec.ts` (e2e).
- **Pendiente para E2** (EQUIPO-Y-NEGOCIO §6): presupuesto de IA por persona, tablero del equipo, deshacer una sesión pasada y máquina del tiempo. Con cuentas en la nube, cada persona verá lo suyo y el propietario, el equipo; en modo ficheros todos ven todo.

## 2026-12-30 · For como el de Velneo (formato 0.5) y «Finalizar bucle»

Frankie confirma y la documentación de vDevelop lo dice: el For lleva variable numérica, valor inicial, **condición** e incremento (1 por defecto). Se escribe `For ( BUCLE, 0, BUCLE < (VECES + 1), 1 )`.
- **Formato 0.5** (`migracion-0.5.ts`): el `hasta` de cada For guardado pasa a `condicion` = `VARIABLE <= (hasta)`; con paso negativo escrito tal cual, `>=`. Con un paso calculado (una fórmula) no se sabe si baja: se pone `<=` y se avisa al abrir.
- **Intérprete:** pone la variable al valor inicial y, mientras se cumpla la condición, ejecuta el cuerpo y luego suma el incremento. Si el cuerpo cambia la variable, cuenta, como en Velneo. Un incremento 0 es un error. Una condición que no acaba se corta por el límite de pasos.
- **Texto:** `For ( I, 1, I <= 3, 1 )`. **TS:** `for (I = 1; op.menorIgual(I, 3); I++)`.
- **Corrección:** en Velneo el comando que sale del bucle es **«Finalizar bucle»** (no «Romper bucle», que teníamos mal). Queda como alias.
- **Visto en la documentación, pendiente de valorar:** Velneo tiene «Libre» (línea que no se ejecuta; aquí, desactivar la línea) y «Recorrer buffer» (recorrer una cadena carácter a carácter).

## 2026-12-30 · Comandos de flujo nuevos de la web, con su nombre internacional

Frankie: «ponlos con While y sus nombres originales; los desarrolladores lo reconocen fácil». Los comandos de flujo que no existen en Velneo usan la palabra clave de siempre: **For each, While, Continue, Try, Catch, Finally, Throw, Switch, Case y Default**. El nombre anterior queda como alias («mientras» encuentra While).
- La línea se escribe igual: `For each X in ( … )`, `While ( … )`, `Throw ( … )`.
- «Si falla» como rótulo de rama de otros comandos (Ejecutar proceso › Si falla…) no cambia: solo el comando que sigue a Try pasa a llamarse Catch.
- Conservan nombre propio, porque no hay palabra clave universal: «En paralelo», «Repetir si falla» y «Con tiempo límite».

## 2026-12-30 · Comandos: nombres de Velneo y bloques como en un editor de código

Frankie vio que en los eventos «Si no» no deja claro qué va dentro de cada bloque y pidió los nombres originales de Velneo, que todo el mundo conoce. Al reproducirlo salieron tres fallos más.

- **Nombres de Velneo** (decisión de Frankie):
  - 57 comandos con equivalente exacto se llaman como en Velneo: If, Else if, Else, For, Romper bucle, Finalizar proceso, Interfaz: mostrar, Alta de ficha, Baja de ficha, Debug Mensaje…;
  - el nombre anterior queda en `alias` y el buscador lo encuentra por los dos («si» → If);
  - el texto de cada línea empieza por el nombre nuevo, y las ayudas y mensajes que citaban «Si no», «Procesar rejilla»… se han actualizado (65 menciones);
  - **conservan nombre propio**: los que en Velneo son varios comandos («Leer registro» = Leer ficha seleccionada / Leer ficha por índice), los que chocarían («Navegar», porque Velneo «Disparar objeto» ya es otro comando; «Cambiar de empresa») y los nuevos de la web.
- **Bloques como en un editor de código** (`dondeAnadir`, `meterEnBloque`, `sacarDeBloque`):
  - antes, con un If seleccionado, lo que añadías entraba detrás del If, al mismo nivel, y un If vacío no tenía fila donde meterle nada;
  - ahora un cuerpo vacío (If, For, While, Intentar…) enseña un hueco «vacío · añade aquí», y al poner un bloque queda elegido su hueco, de modo que lo siguiente entra dentro;
  - un Else o un Else if se coloca detrás de su If (y de sus Else if) aunque estés dentro del If;
  - **Tab** mete la línea en el bloque de encima y **Mayús+Tab** la saca, con botones en la barra.
- **Fallo: Intro añadía otro comando.** En el buscador de comandos, la opción bajo el ratón quieto pasaba a ser la resaltada al reordenarse la lista (`onMouseEnter`), e Intro insertaba esa. Ahora solo cuenta el movimiento real del ratón. Además, la coincidencia exacta de nombre o alias va primero.
- **Fallo: la Salud se abría sola** cada vez que subían los errores (un If recién puesto, sin condición), tapando el selector y las líneas. Ahora el botón destella y el panel no se abre.
- **Pruebas:** `bloques.test.ts` (4) y `bloques.spec.ts` (e2e).
- **[VALIDAR] con Frankie:** el texto de «For» sigue «For I = 1 hasta 3»; ¿cómo lo escribe vDevelop? «Mientras», «Para cada», «Intentar» y «Según» están marcados como nuevos de la web; ¿tiene Velneo «While» u otro equivalente?

## 2026-12-30 · IA en contexto (C2): componente, fórmula, «Explícamelo» y «Ver cambios»

- **Componente** (ámbito `nodo`):
  - caja en el panel de propiedades del seleccionado;
  - «dentro» es el nodo, su subárbol (también lo que se inserte en él) y los eventos de la página (los genera un retoque «evento»); una fuente, una variable o un hermano se salen y se enseñan aparte;
  - la tarjeta trae una tabla de propiedades `antes → después` (`diferenciaNodo`, que cuenta también las comunes como `visibleSi`);
  - el lienzo marca en fantasma también las propuestas de un componente (`usePropuestaDePagina`).
- **Fórmula** (ámbito `formula`):
  - en el editor de fórmulas, «Descríbela» lleva lo que se puede usar en ese sitio (campos, variables, tabla);
  - la IA entrega con la herramienta nueva `proponer_formula`, VFRAME la compila (`compilarFormula`) y, si no compila, le devuelve el error para corregirla (hasta 3 veces);
  - se enseña en verde con su explicación; «Usarla» la pone en el editor y se aplica al aceptar la ventana, como siempre.
- **«Explícamelo»** en todas las cajas (página, evento y componente) y «Explícamela» en la fórmula: modo `explicar`, solo herramientas de consulta, modelo pequeño (`pequena`) y respuesta de texto. El registro anota `modo: "explicar"`.
- **«Ver cambios»** en la tarjeta: todas las operaciones con su valor.
- **Arreglo:** los retoques «fuente» y «variable» de la IA no pasaban por su esquema (`Fuente`, `VariablePagina`), así que una fuente sin `filtros` u `orden` rompía el validador con un TypeError. Ahora se rellenan los valores por defecto y lo que no encaja vuelve a la IA como error.
- **Pruebas:** `ia-ambito.test.ts` (7) e `ia-contexto.spec.ts` (4: página, evento con explicar, componente y fórmula con corrección).

## 2026-12-30 · IA en contexto (C1): sobre la página y en el evento

Rumbo aprobado por Frankie (`claude/IA-EN-CONTEXTO.md`): un solo motor de IA y muchas entradas. Lo que se sale del ámbito se propone igualmente, pero marcado aparte; el chat grande pasará a panel lateral (C4); Ctrl+I pide a la IA sobre lo que tengas delante.

- **Modelo** (`ia/ambito.ts`):
  - `AmbitoIA`: `app`, `pagina` o `manejador` (los demás ámbitos llegan en C2 y C3);
  - `textoAmbito` va al mensaje de sistema como un tercer bloque sin caché. Con un manejador incluye sus líneas actuales, variables y señales;
  - `fueraDeAmbito` y `describirOperacion` dicen en castellano lo que se sale;
  - `diferenciaPagina` (nodos nuevos, cambiados y quitados) y `diferenciaLineas` (subsecuencia común más larga en el primer nivel) sirven para el fantasma;
  - retoque nuevo `{"tipo":"manejador"}`: las líneas completas de un manejador; las variables se suman a las suyas.
- **Servidor:** `/api/ia` acepta `ambito`, lo valida contra el borrador y rechaza el que no existe. El registro anota solo el tipo de ámbito. Con ámbito estrecho no se hace la vuelta de impacto, porque lo de fuera ya se enseña aparte.
- **Editor:**
  - `PedirIA`: caja de una línea con ✦, el ámbito como chip, sugerencias y Ctrl I. Guarda lo hablado por ámbito;
  - `TarjetaPropuestaIA`: qué cambia, coste, «También cambia, fuera de…», problemas nuevos, tareas en Velneo, Aceptar y Descartar. Aceptar es un solo paso de deshacer y usa la misma lógica que el chat (`aceptarPropuestaIA`);
  - **Lienzo:** barra abajo. Mientras hay propuesta, el runtime pinta la página propuesta (borrador nuevo y el marco se recarga), los nodos nuevos y cambiados salen marcados en verde y el lienzo no se edita;
  - **Eventos:** la caja encima de las líneas. Las líneas propuestas se ven en fantasma (verde) entre las de siempre; mientras tanto no se edita y se ocultan los parámetros;
  - **Ctrl+I:** enfoca la caja del sitio en que estés; si no hay ninguna, abre el chat grande.
- **IA simulada:** responde a los dos ámbitos. En el manejador conserva las líneas y añade un «Si» con aviso; con «variable» crea además una variable de página. En la página inserta un texto y, con «menú», toca el menú.
- **Pruebas:** `ia-ambito.test.ts` (5) y `ia-contexto.spec.ts` (página y evento).
- **Arreglo del lienzo (afectaba también a las ediciones normales):** si se cambiaba algo mientras el marco del runtime cargaba, el aviso «refrescar» llegaba antes de que el runtime escuchara y se perdía: el lienzo se quedaba con lo anterior hasta el siguiente cambio. Ahora el lienzo cuenta los «refrescar» mandados y, cuando el runtime avisa «listo», lo repite si hubo alguno. Lo destapó la prueba de la IA en CI (aceptar recarga el marco y Ctrl+Z llega mientras carga). Además, al entrar y salir de una propuesta de la IA el marco se recarga entero.
- **Deuda:**
  - «Ver cambios» (diff detallado) queda para C2;
  - una prueba del runtime falló una vez y pasó al repetirla: es intermitente, sin relación con esto.

## 2026-12-30 · Acabado del editor (U6)

- **Selector propio** (`Selector` de `controles.tsx`, que usan 50 propiedades del panel):
  - un botón con lo elegido que abre una lista en un portal con posición fija, para que no la recorten los paneles;
  - buscador si hay más de 8 opciones;
  - teclado: ↑↓, Intro, Esc y escribir para filtrar;
  - ✓ en la opción elegida y aviso si el valor no existe.
  - Los desplegables nativos que quedan (unos 60, en vistas concretas) tienen el mismo aspecto (flecha propia, altura de 32 px).
- **Perfil de campos de un contexto en tres columnas** (Importan, Neutros y Sobran): se arrastran de una a otra o se mueven con sus flechas (teclado y lectores de pantalla), el motivo sale al pasar el ratón y hay buscador si hay más de 12 campos.
- **Selección del lienzo** con las dos esquinas del símbolo (coral) y un borde fino.
- **Pruebas:** la de contextos mueve un campo de «Sobran» a «Neutros».
- **Pendiente:** convertir los desplegables nativos restantes según se toquen sus vistas.

## 2026-12-30 · Móvil (U5)

- **En < 720 px, las apps generadas cambian así:**
  - **La lista son tarjetas:** el título es el «nombre» (NAME o el primer texto que no sea código) y debajo van los demás datos como «etiqueta: valor» (`td[data-titulo]`). La casilla de selección queda arriba a la derecha, las acciones de fila al pie y los totales en línea.
  - **Tocar una tarjeta la abre:** dispara lo que haría el doble clic, que en el móvil no existe.
  - **«+ Nuevo» flota** abajo a la derecha.
  - **La barra se recoloca:** la búsqueda ocupa la fila entera y «⋯» queda a la derecha de la última fila.
  - **Cabecera compacta:** menú, título y búsqueda. Aspecto, favorito, empresa, rol y usuario pasan a «⋮», con su texto al lado de cada icono. El pie de «modo desarrollo» se oculta.
  - **Objetivos táctiles de 44 px** en botones y campos, salvo la barra de acciones, que mide sus botones para decidir cuáles pasan a «Más». Campos a 16 px para que iOS no haga zoom al enfocar.
- **Ficha ERP:** ya tenía la barra inferior fija (U3).
- **Pruebas:** `listas.spec.ts › móvil`.
- **Arreglado por el camino:** «⋯» de una rejilla sin búsqueda tapaba el «Más» de la barra del cuadro de mando a 520 px. Ahora solo se coloca a la derecha cuando hay barra de búsqueda.

## 2026-12-30 · Lista (U4) y lo pendiente de la ficha ERP

- **Ficha ERP, lo pendiente:**
  - **Errores junto a cada campo:** el servidor dice de qué nodo es cada error (`Aviso.nodo` y `mensaje`; `Grabacion.porCampo`). El campo se marca con borde rojo, `aria-invalid` y el mensaje debajo, y la marca se quita al escribir. Arriba sale un resumen con enlaces que llevan al campo. Las fichas ERP usan `noValidate`: los obligatorios los dice el servidor, no el globo del navegador.
  - **Esc** vuelve atrás y, si hay cambios, pregunta («Salir sin guardar» / «Seguir editando»). No actúa con una ventana o un menú abiertos ni dentro de una ventana.
  - **Número de líneas en su pestaña:** las líneas lo publican en `data-lineas` y la ficha lo vigila.
- **Lista:**
  - **Siempre a la vista:** la búsqueda (más ancha), Filtros y el botón principal «+ Nuevo…», que es una prop nueva `textoNuevo` y la señal `alNuevo` en la rejilla y en el nodo lista.
  - **En «⋯»:** vistas guardadas, Exportar y Columnas. Siguen montadas, así que no pierden su estado. Esc cierra el menú.
  - **«Mostrando: …»** es un chip bajo la barra. Los filtros activos ya eran chips con ✕.
  - **Lista vacía:** si no hay registros, «Sin registros» lleva su botón «Nuevo» al lado.
  - **Fila destacada al pasar** y pie de totales en negrita.
- **Generación:**
  - las páginas lista+ficha ponen «+ Nuevo» en la barra de la lista, conectado a `alNuevo`, en vez de un botón suelto;
  - las listas generadas suman al pie los importes y las cantidades (`ColumnaLista.total`). Los precios y los stocks no suman.
- **Pruebas:** las de vistas y columnas abren «⋯» primero (`abrirMasLista`). Nuevas pruebas de la barra (`listas.spec.ts`) y de la ficha (errores, Esc y líneas).
- **Pendiente:** la vista guardada activa no se ve si «⋯» está cerrado (solo «Mostrando»). Se podría añadir un chip «Vista: X».

## 2026-12-30 · Ficha de calidad ERP (U3) y tema por defecto de las apps

- **Formulario con `disposicion: "erp"`:**
  - **Cabecera fija:** migas (la página), título con el valor del registro (`campoTitulo`, p. ej. NAME; «Nuevo registro» en un alta, con el chip «Nuevo») y «Cambios sin guardar» en cuanto se escribe.
  - **Barra de la cabecera:** los botones `principal`, Guardar con Ctrl+S y «⋯» con Eliminar.
  - **Cuerpo:** identificación arriba (`seccion: "identificacion"`) y lo que importa en una rejilla de 4 columnas, con anchos por tipo: corto (código, número, fecha, sí/no) una columna, medio dos y textos largos la fila entera.
  - **«Más datos» plegado** (`seccion: "mas"`).
  - **Pestañas Datos | Líneas | Actividad | Documentos:** las subrejillas, la actividad y los documentos van solos en pestañas. Todo sigue montado, así que un solo Guardar graba todo.
  - **Avisos al guardar arriba.**
  - **En el móvil (< 720 px):** una columna y las acciones en una barra fija abajo (adelanta parte de U5).
- **Generación:**
  - Las fichas nuevas de plantillas, asistente e IA salen en ERP: identificación (clave, nombre y una referencia), las 8 primeras del perfil en el cuerpo y el resto en «Más datos».
  - El prompt de la IA lo sabe.
- **Editor:** en un hijo directo de una ficha ERP, el panel ofrece «En la ficha ERP › Sección».
- **Tema de serie `vframe` (grafito y coral)** para las apps sin sistema de diseño. Los demás sistemas siguen sobre el azul de antes. Anotado en CAMBIOS-MODELO, con el aviso de que las apps sin sistema cambian de color.
- **Pruebas:**
  - modelo: `ficha-erp.test.ts`;
  - punta a punta: `ficha-erp.spec.ts`, con la página nueva `ficha_erp` en la app de pruebas (`/ficha-erp/:clave?`).
- **Pendiente:**
  - Esc para volver avisando si hay cambios;
  - errores junto a cada campo (hoy, resumen arriba);
  - el número de líneas en la pestaña.

## 2026-12-30 · Selector de comandos por carpetas (dentro de U3)

- **Petición de Frankie:** «aparecen todos apelotonados en vez de en carpetas como en vDevelop». El selector (Mayús+F4, Insert o «+ Comando») era una sola lista larga de 136 comandos, con los grupos en el orden en que se registraron.
- **Ahora, como en vDevelop:**
  - **Izquierda, las carpetas:** Básicos, Interfaz, Velneo y Sistema, con sus subcarpetas y cuentas, en un orden fijo.
  - **Derecha:** los comandos de la carpeta y, abajo, la ficha del marcado (qué hace, equivalente en Velneo y dónde corre).
  - **«Recientes»:** los últimos 8 usados, en este navegador. Se recuerda la última carpeta.
  - **Al escribir:** busca en todas las carpetas y dice de cuál es cada comando.
  - **Teclado:** ↑↓, ←→ entre carpetas, Intro y Esc.
- **Lo funcional queda para después** (lo dijo Frankie). Quizá subcarpetas en «Controles de flujo», que tiene 22 comandos.
- **Pruebas:** `selector-comandos.spec.ts`.

## 2026-12-30 · Proyecto a la izquierda y buscador Ctrl+K (U1)

- **Centro:** solo una página tiene pestañas (Vista previa, Diseño y Eventos, con su ruta al lado). Las vistas de la app ya no son pestañas: se abren desde la izquierda y ocupan el centro con una cabecera («Contextos») y un botón para volver a la página abierta.
- **Izquierda, bloque «Proyecto»** entre las páginas y las capas:
  - Listas, Contextos, Lógica de negocio, Roles, Menú, Componentes propios y Plan, cada uno con su cuenta y un punto ámbar si hay algo que arreglar;
  - «Velneo: tablas y procesos», que cambia la columna a la pestaña Velneo;
  - «Vistas de la app»: el Mapa y los Datos de la página.
  - El bloque se pliega y se recuerda.
  - Los componentes de la página pasan a llamarse «Capas».
- **Buscador (Ctrl+K, o el botón de la barra):**
  - **Busca:** páginas, listas, contextos, reglas, componentes de la página abierta, tablas de Velneo, vistas y acciones (guardar, deshacer, rehacer).
  - **Teclado:** flechas, Intro y Esc.
  - **Orden de los resultados:** primero lo que empieza por lo escrito, luego lo que coincide al principio de una palabra.
- **Pruebas:** nuevas pruebas de punta a punta (`proyecto.spec.ts`). Las que abrían pestañas del centro ahora usan la navegación «Proyecto».
- **Pendiente (U6):** la tabla elegida en el buscador abre la pestaña Velneo, pero aún no la marca.

## 2026-12-30 · Salud de la app (U2)

- **Qué:** un único botón en la barra, «● Salud N %», sustituye a «Coherencia N %» y a «Sin errores · N avisos». Al abrirlo muestra tres niveles:
  - **Bloquea publicar:** los errores.
  - **Conviene arreglar:** los avisos con impacto.
  - **Sugerencias:** plegadas; no cuentan en la nota.
- **Agrupación y arreglos:** los problemas van **agrupados por causa**, con «Ir», «Arreglar» y «Arreglar todo». Este último aplica en una sola operación, con deshacer, los arreglos claros de la coherencia.
- **Nota:** 100 − 10 por error − 3 por aviso que conviene arreglar. La ventana se abre sola si aparece un error nuevo.
- **Modelo:** `salud.ts` (`saludApp`, `clasificarProblema`), con pruebas.
  - **Deuda:** el validador no da códigos, así que la causa sale de una tabla de patrones sobre el texto. Lo que no encaja va a «Otros avisos» (que conviene arreglar) y no se pierde.
- **Runtime:** fuera la franja «N avisos de la definición» dentro de la app; la salud se ve en el editor.
  - **Pendiente menor:** el punto discreto en la vista previa que abra la salud del editor.
- **Pruebas:** punta a punta de contextos (la ficha que pierde el contexto bloquea, «Arreglar» lo devuelve y la nota vuelve) y del editor, cambiadas al botón nuevo.

## 2026-12-30 · Identidad visual en el editor (U0)

- **Qué:** el editor estrena la identidad aprobada (`IDENTIDAD-VFRAME.md`): símbolo de tres piezas iguales (dos esquinas de selección y la V), barra superior en grafito, acento coral fuerte `#C2410C` en lugar del azul y fuentes Space Grotesk (títulos), Inter (interfaz) y JetBrains Mono (ids de Velneo).
- **Piezas:**
  - `componentes/marca.tsx` (`SimboloVframe`, con el grueso según el tamaño);
  - `app/icon.svg` (favicon);
  - `docs/marca/` (símbolo claro y oscuro, icono de app y logotipo).
- **Fuentes servidas por el propio servidor** con `@fontsource` (licencia OFL). Sin Google en ejecución, coherente con «datos en casa del cliente». Es dependencia nueva solo del editor.
- **Lienzo:** la selección, las asas y las guías pasan del índigo al coral.
- **Fuera de este paso:** el tema por defecto de las apps generadas sigue siendo el actual (azul). Cambia con U3/U4 y, en cada cliente, desde Estilo.
- **Maquetas aprobadas** de las tandas 1 y 2: https://claude.ai/artifact/8o4fy2rsFbpQRK75J1cFE6. Decisión: las capas de la página van en el árbol del proyecto, bajo la página abierta.

## 2026-12-30 — Director de orquesta: coherencia de la app como un todo

Diseño en `claude/COHERENCIA-APP.md` (aprobado: «dale»).
- **Modelo:**
  - `coherencia.ts` (`coherenciaApp`, `problemasDeCoherencia`), dentro del validador:
    - **el contexto viaja**: error si una lista o página con contexto abre una ficha sin él, con arreglo; error si choca con otro contexto;
    - **la lógica en toda la app**: las reglas «sobran» se comprueban también en listas reutilizables, rejillas y líneas;
    - nota 0–100;
  - los avisos de lógica pasan del panel de revisión al validador, así que ya no salen repetidos;
  - **sin IA**: `valoresInicialesDeLogica`, y en la ficha generada el botón de la acción principal (proceso), dentro de la ficha.
- **Runtime:** las fichas nuevas aplican los valores iniciales de la lógica de negocio.
- **Editor:** en la barra, la nota «Coherencia N %» con la lista de problemas y «Arreglar».
- **Pruebas:** `modelo/test/coherencia.test.ts` (4) y e2e en `contextos.spec.ts`: perder el contexto baja a 90 % y «Arreglar» lo devuelve a 100 %.
- **Fuera, por ahora:** los campos que exige Velneo al grabar. Los exige un trigger; queda pendiente ver si el inspector puede leer sus mensajes [VALIDAR].

## 2026-12-30 — A1 del generador por agentes: registro, tabla de modelos y límites de coste

Diseño en `claude/AGENTES-Y-MCP.md` (aprobado: 4 llamadas a la vez, aviso a 0,50 €, tope de 2 €, rúbrica con Opus).
- **Modelo** (`ia/modelos.ts`):
  - tabla tarea → modelo: plan con Opus, página y corrección con Sonnet, rúbrica con Opus, tareas pequeñas con Haiku;
  - sustituciones con `VFRAME_IA_MODELOS` (JSON);
  - precios públicos en USD por millón de tokens (2026-12) y `costeUSD`;
  - límites con `leerLimites` y `euros`.
- **Editor:**
  - el proveedor admite un modelo por llamada y dice cuál respondió;
  - el bucle suma el coste de cada llamada. Avisa al pasar el aviso y **para en el tope**, entregando lo hecho con una nota;
  - la ruta corta antes de empezar si la app ha llegado al **tope diario**;
  - registro (`lib/ia/registro.ts`): una línea JSON por petición en `<apps>/.vframe-ia/<app>/<día>.jsonl`. Lleva modelo, tokens, coste, tiempo, resultado y errores; **nunca la petición ni datos**;
  - en «Crear con IA»: el coste de cada petición y del chat, y un desplegable «Gasto de la IA en esta app» (hoy frente al tope, por día y las últimas peticiones).
- **Variables** (todas opcionales):
  - `VFRAME_IA_AVISO_EUR` (0,5), `VFRAME_IA_TOPE_EUR` (2), `VFRAME_IA_DIARIO_EUR` (10);
  - `VFRAME_IA_PARALELO` (4, para A3);
  - `VFRAME_IA_CAMBIO` (0,92 EUR/USD, aproximado);
  - `VFRAME_IA_MODELOS`;
  - `VFRAME_IA_MODELO` (de antes) sigue mandando para la conversación.
- **Pruebas:** `modelo/test/modelos-ia.test.ts` (3), `editor/test/registro-ia.test.ts` (2), `editor/test/ia.test.ts` (+2: aviso, tope y modelo sin precio), e2e `ia.spec.ts` (coste y registro).
- **Deuda:**
  - los límites se configuran por variables de entorno, todavía no en la pantalla del editor;
  - el cambio EUR/USD es fijo y aproximado;
  - el registro no se rota, aunque solo se leen los últimos 30 días.

## 2026-12-29 — Paso 2 del plan: contextos de datos y lógica de negocio

Diseño en `claude/CONTEXTOS-DATOS.md` (revisión 2, aprobado: «está todo ok, dale»). Por la regla 1, las pruebas del paso 1 en Velneo siguen pendientes.
- **Modelo:**
  - `contextos.ts`. Se deduce todo de los nombres:
    - pista;
    - vocabulario genérico de ERP (EPI, venta, compra, almacén, mantenimiento, RRHH);
    - candidatos que clasifican, con puntos y motivo: búsqueda, booleano, estática, puntero (a revisar), texto, campo nuevo `ES_<PISTA>`;
    - perfil de campos (importan, sobran, motivos);
    - `deducirContexto`, `contextosDePagina`, `pasosCampoContexto`, `paginaClasificar`, `jsMarcarContexto`;
    - `proponerEfecto` y `cumplimientoRegla`.
  - Plantillas: con contexto, la ficha sale del perfil (sin los que sobran ni el campo fijado) y la lista lleva `contexto`. Columnas y filtros salen del perfil, carga «todo» (el servidor filtra) y vista «Por caducar» si hay caducidad.
  - Reglas de lógica en plantillas: firma, obligatorio, campos.
  - Plan: `de` en cada página. Al generar se deduce el contexto y se crea.
  - Validación y revisión:
    - `validarContextos` y `validarLogica`;
    - en la revisión, tareas de Velneo (campo nuevo, «hacer cumplir en Velneo») y las reglas que no se cumplen.
  - `tipoNegocio`: una fecha de caducidad o de baja ya no convierte un maestro en documento.
- **Runtime:** `reglasActivas` suma las reglas de datos y los contextos de la página (`ctx.contextosDatos`, puesto solo por el servidor en las 7 entradas con página).
  - Comportamiento:
    - un registro de fuera da 404;
    - el alta nace dentro;
    - un contexto que espera un campo o un valor no ve nada.
- **Editor:**
  - pestaña **Contextos**:
    - «¿de qué?» → propuesta con puntos y alternativas;
    - espera a Velneo con pasos, JS para marcar y página para clasificar cuando el campo exista;
    - elegir el valor de un maestro (buscador en Velneo, solo en el editor);
    - perfil importa / neutro / sobra;
    - Medir;
    - generar lista y ficha;
  - pestaña **Lógica**: reglas en frases con ámbito y efecto propuesto, qué cumple cada ficha y «Lo que hace Velneo» (triggers y actualizaciones);
  - en «Nueva página», «¿Todos los registros o solo unos?»; en el panel de página, «Contextos de datos».
- **IA:**
  - reglas CONTEXTOS y LÓGICA DE NEGOCIO;
  - `contextosNuevos` y `logicaNueva`;
  - contextos y reglas en el resumen de la app;
  - nunca inventa el valor de un maestro (va a `revisar`).
- **Pruebas:**
  - `modelo/test/contextos.test.ts` (10);
  - `runtime/test/reglas.test.ts` (+3);
  - e2e `contextos.spec.ts` (2);
  - fixture: contexto «Artículos caros» y páginas `contextos_prueba` y `ficha_caro`.
- **Deuda:**
  - la IA no recibe todavía la propuesta determinista;
  - el plan no enseña `de` en su pestaña;
  - `valorInicial` y `accionPrincipal` solo los lee la IA;
  - el vocabulario está sin probar con tablas reales [VALIDAR];
  - `FAM.PADRE` pendiente del sondeo 5b.

## 2026-12-29 — Paso 1 del plan de excelencia: listas reutilizables

Diseño en `claude/LISTAS-OBJETO.md` (aprobado). Problema: las listas generadas traían todo, con las mismas columnas
para cualquier tabla, y no se podían configurar como objeto.
- **Modelo**:
  - `app.json › listas` + nodo `lista` que se expande en rejilla (mismo patrón que propios y formularios); validación propia (`validarListas`);
  - `listaDeTabla`: columnas y carga con sentido de negocio. Documentos: últimos 30 días + vista «Todas» (buscar primero). Maestros grandes: buscar primero. Pequeños: todo;
  - las plantillas «lista» y «lista + ficha» (y el plan) crean ya una lista reutilizable;
  - `convertirEnLista`: una rejilla existente pasa a ser lista (y su uso).
- **Runtime**: `esperarBusqueda` (no llama a Velneo hasta buscar o filtrar: «Busca o filtra para ver resultados») y «Mostrando: …» sobre la rejilla, por vista.
- **Editor**:
  - pestaña **Listas**: crear desde una tabla; columnas (con maestros `CLT.NAME`); carga por modo con fórmulas y `entradas.X`; búsqueda rápida; filtros; vistas con roles; ficha que abre; entradas; dónde se usa;
  - **Medir**: total, ms y muestra de 5 filas con la clave de diseño; la muestra no sale del editor;
  - panel del nodo: elegir lista, sus entradas, «Abrir la lista», «Convertir en copia»; en las rejillas, «Convertir en lista reutilizable».
- **IA**: regla LISTAS (carga inicial obligatoria, columnas de negocio, reutilizar las que hay), `listasNuevas` en el esbozo, las listas en el resumen de la app.
- **Pruebas**: `modelo/test/listas.test.ts` (6) y e2e `listas.spec.ts` (2).
- **Arreglado de paso**: `usosDeObjeto` fallaba con una página sin `manejadores` escrita a mano.
- **Deuda**:
  - en el lienzo no se sueltan campos sobre una lista (se editan sus columnas en la pestaña);
  - «Convertir en copia» pierde el título de la lista;
  - las cargas de modo búsqueda no se miden en el editor;
  - el modo índice sin el kit de FWK_LISTA ordena y filtra por los campos del índice (sondeo 6 pendiente).

## 2026-12-29 — Tablas que el plan necesita: «Qué hacer en Velneo» paso a paso

El plan de Frankie (EPIS) usaba 3 tablas que no existen. La revisión decía «nada pendiente en Velneo» y el plan
ofrecía «Generar las 3».
- **`plan.tablasNuevas`** (modelo 0.4, menor): la IA define las tablas que faltan:
  - campos con tipo, longitud o decimales, punteros a las existentes y contenido inicial;
  - índices y plurales.
- **`tablasPendientes`**: las del plan que no están en el esquema, en orden de creación (las maestras antes).
- **`pasosTablaNueva`**: pasos para vDevelop. Añade el ID autonumérico y un índice para cada puntero, y cubre:
  - tipos de vDevelop;
  - contenido inicial;
  - plurales;
  - «Acceso web»;
  - permisos por rol.
- **Revisión** («Qué hacer en Velneo»): una tarea por tabla. Si no está definida, se pide a la IA.
- **Plan**:
  - las páginas de esas tablas pasan a «Espera a Velneo · TABLA» (no se cuentan como generables);
  - bloque «N tablas que hay que crear en Velneo» con los pasos desplegables, «Copiar los pasos» y «Que la IA defina las tablas que faltan» (`peticionIATablas`);
  - cuando el vigilante ve la tabla en el esquema, todo se actualiza solo.
- **IA**: el formato de `proponer_plan` lleva `tablasNuevas`. Regla nueva: usar antes las tablas existentes; si falta una, definirla completa.

## 2026-12-29 — Esquema rápido y vigilado; pestañas Roles y Menú

Tras la prueba de Frankie («Actualizar esquema» tardaba 2-3 min; no había dónde gestionar roles; el menú no se veía editable):

**Esquema**
- **FWK_INSPECTOR 1.2**:
  - `OPERACION "huella"` ya no recorre tablas: solo proyectos (alias, guardado, historia, versión) y nº de tablas (~1 s);
  - `"esquema:N/M"` describe solo el trozo N de M de las tablas (los objetos, en el trozo 1).
  - [VALIDAR] que guardar en vDevelop cambie la fecha o la historia del proyecto.
- **Conector**:
  - `huellaInspector`; `leerInspector` pide los trozos a la vez (4; 40 tablas por trozo);
  - `importarEsquemaConResumen`: sin cambios (huella rápida + permisos 304) devuelve el lock tal cual; con cambios, relee el schema REST solo de las tablas cuya huella del inspector (`TablaEsquema.huellaInspector`) ha cambiado;
  - `hayCambiosEnVelneo` para el vigilante; tiempos por paso en el log del editor.
  - `enriquecerConInspector` ahora es idempotente (quita plurales, triggers, actualizaciones y rellenaVelneo que ya no están).
- **Editor**:
  - `VigilanteEsquema` en la barra: mira al volver a la ventana y cada minuto; si cambió, actualiza solo y avisa de lo nuevo;
  - «Actualizar ahora» y «Releerlo todo» (forzar);
  - con un inspector anterior al 1.2 queda en manual.

**Roles** (pestaña nueva)
- **Gestión**: crear (id y `VELNEO_KEY_…` del nombre), renombrar y borrar. Al borrar se quita de páginas, nodos y menú; Ctrl+Z lo recupera.
- **Alcance real** (`alcanceRoles`):
  - páginas y menú que ve;
  - tablas (con verbos), procesos y búsquedas que usan esas páginas, frente a lo que permite su clave;
  - si su clave está en el .env (`accionClavesRoles`: solo nombres).
- **Pendiente en Velneo**: perfil y clave en vAdmin, clave en .env, FWK_ROLES en los usuarios.
- **«Ver la app como»**: `rolVista` sube al estado del editor; el lienzo lo usa.
- **Plan**: al aceptar el plan de la IA se crean los roles que menciona y no existen (`rolesQueFaltan`).

**Validador**
- Los permisos se comprueban por rol con lo que usan las páginas que VE (`analizarApp` con usos por página); antes, todo lo de la app contaba para todos los roles.
- Las líneas (`subrejilla`) cuentan en permisos: leer, altas, modificar y eliminar en su tabla, y leer en sus `buscarEn`.

**Menú** (pestaña nueva)
- Así se verá: grupos anidados con nombre editable, arrastrar para ordenar (y adoptar el grupo), ↑ ↓, selector de iconos, página, roles y «Ver como».
- Añadir con un clic las páginas que faltan (las que no piden parámetros obligatorios).

**Historial**: solo se agrupan dos cambios seguidos de la misma propiedad si llevan la misma etiqueta (crear y borrar un rol eran un solo deshacer).

## 2026-12-29 — Fichas como en Velneo: buscadores de maestro, líneas (plurales) y contenido inicial

Tras la prueba de Frankie con un plan de gestión de pedidos (el cliente del pedido salía como un número a teclear):
- **Plantilla de ficha** (plan «Generar» y «Nueva página»): cada campo con `nodoParaCampo`. Puntero a maestro → `buscadorMaestro`; tabla estática → `combo`/`opciones`.
- **Plurales**: `lineasDe` añade bajo el formulario hasta 2 `subrejilla`, primero las de «líneas». Para cada una:
  - el enlace es el puntero de la línea a la cabecera (o la 1.ª parte del índice del plural);
  - columnas principales, con buscador en los punteros y suma en importes;
  - editables salvo los calculados o los que escribe Velneo;
  - `visibleSi !isEmpty(#ID)`: se ven cuando el registro existe.
- **Contenido inicial**:
  - FWK_INSPECTOR (1.1) lee la propiedad del campo [VALIDAR nombre «Contenido inicial»];
  - el lock la guarda en `CampoEsquema.contenidoInicial`;
  - `valoresIniciales` la evalúa (comillas dobles → simples) y la ficha nueva empieza rellena;
  - lo que VFRAME no sabe evaluar (`$VAR@proyecto`, `fun:`) se deja a Velneo.
- **IA**: `ver_tablas` enseña los plurales; regla «fichas como en Velneo» (buscador de maestro siempre, subrejilla por plural). Validador: aviso si un puntero va con «campo».

## 2026-12-29 — Inspector 1.1: triggers y actualizaciones de Velneo

Sondeos 11 y 11b (HALLAZGOS-TRIGGERS.md): 291 triggers y 109 actualizaciones (574 componentes) en vERP_2.
- **FWK_INSPECTOR, contrato 1.1**: cada tabla trae `triggers` ({id, tipo, rems, lineas activas {n, t}}) y `actualizaciones` ({id, nombre, campoEnlazado, componentes {campo, modo, formula, condicion}}). Modo 0 = acumulado, 1 = absoluto (comprobado con los datos: `ENT.TLF = #VAL` es absoluto).
- **Conector**: `TablaEsquema.triggers` (operación, cuándo, intención, líneas sangradas, procesos que llama) y `actualizaciones` (con la tabla destino resuelta por el enlace del campo). `CampoEsquema.rellenaVelneo`: destino de una actualización o rellenado SIEMPRE por un trigger anterior (instrucción de primer nivel; los de dentro de un If son valores por defecto y siguen editables).
- **Modelo**: `resumenLogica` y `escribeVelneo`; `ver_tablas` enseña a la IA lo que hace Velneo al grabar y marca `(velneo)` los campos; regla nueva en el prompt (no editar esos campos, mover stock creando la ficha origen, no duplicar lógica). Validador: aviso si se edita o graba un campo que escribe Velneo. Asistente y plantillas: esos campos van como dato.
- **Runtime**: los campos `rellenaVelneo` no se editan (fichas, líneas, «Modificar campo…», acción de servidor), con el motivo en el título.
- Pendiente [VALIDAR]: qué devuelve `sysUserName` en los triggers cuando graba la API (65 triggers lo usan para MOD_USR).

## 2026-12-29 — IA más rápida: tablas de entrada, arreglos sin IA, «corregir» y caché de la conversación

Tras la prueba de Frankie (tardaba mucho «mirando tablas» y «corrigiendo»):
- **A. Tablas de entrada** (`tablasDePeticion`/`contextoDePeticion`): las tablas que nombra la petición, sus líneas, de quién son líneas y sus maestros (máx. 12) van con la petición, con la vecindad de las nombradas. La IA ya no las consulta.
- **B1. Arreglos sin IA** (`autoCorregir`): campo o tabla mal escrito con un candidato claro (mayúsculas, una letra, o el nombre en vez del id) → VFRAME lo cambia en el esbozo (también en fórmulas `#CAMPO`) y recompila. Sin vuelta de IA.
- **B2. Pistas** (`conPistas`): los errores que quedan llevan los campos parecidos («¿quizá CAN_PEN?»).
- **B3. Herramienta «corregir»** (`aplicarReemplazos`): la IA manda solo los cambios {buscar, poner} sobre su último esbozo, en vez de reescribirlo entero. Con el error va el esbozo actual en JSON compacto.
- **Caché de la conversación**: marca de caché en el último bloque de cada petición a Anthropic; cada vuelta del bucle solo paga entero lo nuevo.
- **Triggers**: sondeo 11 (`velneo/FWK_SONDEO_TRIGGERS.js`) para ver cómo da Velneo los eventos de tabla (TypeTrigger, instructionDescription, objectsUsed) antes de meterlos en el inspector [VALIDAR].

## 2026-12-28 — Plan: escribir a mano, roles nuevos, «Generar todo» y vista más clara

Tras la primera prueba real de Frankie:
- **Preguntas iniciales**: lo escrito ya no se toma como «saltado». Roles escritos que no existen se crean (con `VELNEO_KEY_<ID>` en el `.env`); tablas escritas se buscan por id o por palabras del nombre; el dispositivo se entiende de texto («en la tablet»).
- **Propuesta sin IA**: puntúa mucho más las tablas que casan con lo contado (peso 30) y, si hay coincidencias, solo propone esas.
- **Aceptar el plan de la IA** ya no se queda parado: botón «Generar ahora las listas y fichas» y «Ver el plan». `generarTodo` encadena todos los módulos.
- **Vista Plan**: barra de pasos (revisar → generar → pedir a la IA → revisar la app) con el botón del paso actual; cada página dice qué es y su acción («Hecha · Abrir», «Pendiente · se crea sola», «Pedir a la IA»); fuera «Nada que generar»; el formulario de página nueva lleva etiquetas y explica cada tipo.
- Deuda: la petición de plan con IA gastó ~188k tokens de entrada (114k en caché). Optimizar el prompt del plan más adelante.

## 2026-12-27 (noche, 3) — P3: revisión del conjunto, componentes de negocio y personalizados

**Hecho**
- Cinco componentes nuevos, decididos con Frankie tras comparar con Odoo 18, Business Central, Retool y FlutterFlow. Cumplen WCAG 2.2 AA:
  - Calendario: mes, semana, día y agenda; arrastrar o Alt+flechas (2.5.7); solo lee el rango de la vista.
  - Línea de estados: con confirmación y aviso al cambiar.
  - Árbol: patrón tree de WAI-ARIA, con buscador que abre los antepasados.
  - Actividad: cambios de la auditoría de VFRAME, con nombres de campo y sin valores, más notas en una tabla de Velneo.
  - Firma: dedo, lápiz o ratón, o escribiendo el nombre (2.5.1).
- Componentes y comandos propios por app (decisión de Frankie: compuestos + HTML aislado):
  - los compuestos se expanden a definición normal;
  - el HTML va en un iframe con sandbox sin allow-same-origin y CSP sin red; el srcdoc lleva el nonce de la página porque hereda su CSP;
  - los comandos propios funcionan como manejadores `CMD_<ID>` autorizados por la lista blanca.
- Pestaña «Propios» en el editor: editar en JSON con comprobación, probar el HTML en el mismo marco, ver los usos y qué hizo la IA.
- IA:
  - agota el catálogo antes de nada, con reglas de buenas prácticas;
  - si falta algo, monta la página igual y crea el componente o comando en `componentesNuevos`/`comandosNuevos` con su porqué;
  - lo aceptado en Velneo queda en `app.json › pendientesVelneo`.
- Revisión del conjunto (botón en Plan):
  - errores del mapa y del validador, pendientes del plan y propios sin usar;
  - buenas prácticas con la petición para la IA: buscar y filtrar, árbol, calendario, móvil, fichas largas, estados, historial, confirmar antes de borrar, botones solo icono;
  - todas las tareas de Velneo con un .zip (TAREAS-VELNEO.md y los .js).
- Simulador: tablas UBI_M (arbolada) y NOT_W (notas).
- Pruebas: 8 unitarias en el modelo (`p3.test.ts`) y el zip en el editor. Nuevas e2e: `negocio.spec.ts` (4), la IA creando un componente propio y la revisión. Suite e2e: 117.

**Queda**
- P4: importar de vClient (sondeos 10a/10b).
- [VALIDAR] en Velneo real:
  - el calendario con `between` sobre un campo fecha-hora con índice;
  - la auditoría con claves compuestas;
  - el árbol con una tabla arbolada real (¿puntero PADRE o el que da el inspector?).
- Deuda: la vista Propios edita en JSON; un editor visual de compuestos (en el lienzo) vendrá después.

---

## 2026-12-27 (noche, 2) — Plan de la app, fase P2

**Hecho**
- Ranking de tablas y dominio (`modelo/src/ia/dominio.ts`), sin IA y siempre igual: maestras y centrales primero (punteros entrantes, plurales, NAME), las líneas abajo y las palabras del plan cuentan. Con más de 60 tablas la IA ve solo las 60 primeras y pide el resto con la herramienta nueva `ver_dominio` (maestros, plurales, de quién es líneas, quién apunta).
- Propuesta de plan sin IA (`propuestaPlan`): un módulo por grupo de tablas relacionadas; los maestros comunes (empresa…) van a «Maestros»; las líneas no son página (van en la ficha del padre).
- Chat con opciones: la IA puede preguntar con opciones (botones o casillas; texto libre siempre) y se responde a todas juntas. Sin IA, el mismo estilo en un guion fijo (`plan-inicio.ts`): objetivo, roles, dispositivo y tareas por rol, tablas centrales → propuesta automática, o «Que lo proponga la IA».
- `proponer_plan`: la IA entrega el plan; si el formato no vale, se le devuelve para que corrija; el bueno llega con sus avisos y «Usar este plan».
- Páginas para la IA desde el plan: «Pedir N páginas a la IA» por módulo y por página; la petición lleva id, título, «para», carpeta, roles, menú e inicio, así la página queda «hecha» en el plan.
- Sin cambios en el formato de las apps.
- Pruebas: 9 unitarias en el modelo (`dominio.test.ts`), 1 más en el editor, 2 e2e nuevas en `plan.spec.ts` y opciones en `ia.spec.ts`. Suite e2e completa: 111.

**Queda**
- P3: revisión del conjunto y tareas de Velneo de toda la app con los JS juntos.
- P4: importar de vClient (sondeos 10a/10b).

---

## 2026-12-27 (noche) — Plan de la app, fase P1

**Hecho**
- Decisiones de Frankie (IA-APP-COMPLETA.md §4.6): el plan vive en `app.json`; listas y fichas sin IA; el inicio será un chat con opciones para elegir.
- Modelo: `plan-esquema.ts` (formato) y `plan.ts` (estado derivado, avisos del validador, `generarModulo` y texto para la IA). Las plantillas de página pasan al modelo.
- `generarModulo`: listas y fichas enlazadas con las plantillas, en la carpeta del módulo, con sus roles, en el menú (grupo = módulo, con icono) y como inicio de los roles que lo tengan en el plan. Una ruta que choca no se crea y se explica.
- Editor: pestaña **Plan**: objetivo, personas (tareas, dispositivo e inicio), módulos con roles y páginas (hecha, pendiente o para la IA), añadir y quitar, **Generar** en un paso de deshacer.
- La IA recibe el plan como contexto en cada petición.
- Pruebas: 6 unitarias (`plan.test.ts`) y 1 e2e (`plan.spec.ts`).

**Queda**
- P2: chat con opciones para empezar, `proponer_plan`, ranking de tablas y `ver_dominio`, y páginas para la IA desde el plan.
- P3: revisión del conjunto y tareas de Velneo de toda la app.

---

## 2026-12-27 (tarde) — Ficheros: disco del servidor y documentos en VFRAME

**Hecho**
- Modelo: `app.json › documentos` (destinos de disco con carpetas y roles, o gestor documental con procesos), reglas puras (`documentos.ts`: rutas relativas sin escapar de la carpeta, plantilla de ruta, nombres seguros, permisos) y validador (`validar-documentos.ts`): destinos, roles, procesos y sus variables, tabla temporal con su índice TOKEN, carpetas que no están en `FWK_DISCO.js` o que son de instancias (con el esquema), tipos de los campos de la tabla de documentos y permisos de cada rol.
- Componentes `exploradorDisco` y `documentos`; siete comandos de disco con los nombres SDV de Velneo.
- Runtime: `/api/disco/[op]` y `/api/documentos/[op]`. El fichero sube como bytes (sin base64 en JSON) y baja en streaming; la ficha de paso se borra al terminar y una purga quita las de más de una hora. Origen, sesión, instrucción o componente, carpeta y rol se comprueban en cada petición. Visor de PDF e imágenes.
- Conector: al actualizar el esquema pregunta a FWK_DISCO por sus carpetas (`esquema.disco`) y guarda el `idRef` de cada tabla (inspector).
- FWK_DISCO.js: no trabaja en una carpeta con proyectos de Velneo (instancias) y lo dice en `carpetas`.
- Piezas de Velneo: los scripts van embebidos en el modelo (`scripts/piezas-velneo.mjs`, con test de que están al día); el editor descarga FWK_DISCO.js con las carpetas de la app y FWK_INSPECTOR.js, con la guía de FWK_DISCO_TMP campo a campo (Probar conexión › Piezas de Velneo).
- IA: reglas de ficheros, `documentos` en el esbozo, procesos nuevos en JavaScript (`js`) entregados como fichero en «Qué hacer en Velneo»; las piezas de ficheros que faltan salen como tareas con su script.
- Concepto «Documentos vERP»: al añadir «Documentos» con DOC_W en el esquema se rellenan sus campos (y la carpeta si solo hay una).
- Pruebas: 17 unitarias del modelo, 1 del conector, 7 e2e (`ficheros.spec.ts`, piezas en `conexion.spec.ts`); simulador con FWK_DISCO, FWK_DISCO_TMP y DOC_W.

**Queda**
- Probar contra el Velneo real (DOC_W de vERP y la carpeta VFRAME).
- Destino «proceso» (gestor documental de vERP): escribir FWK_DOC_SUBIR / FWK_DOC_BAJAR en JavaScript cuando haya una plataforma configurada.
- Deuda: avisar en el editor al ligar un valor libre a un campo Alfa 40/64/128.

---

## 2026-12-27 — FWK_DISCO en JavaScript

**Hecho**
- Decisión: el proceso `FWK_DISCO` va en JavaScript (`velneo/FWK_DISCO.js`); el desarrollador pega el script. Trabaja sobre la senda física de las carpetas de una lista blanca escrita en el script, con rechazo de rutas absolutas, `..` y `\\`.
- Operaciones: `entorno`, `carpetas`, `listar`, `atributos`, `bajar`, `subir`, `mover`, `borrar`, `crearDirectorio`. Probado contra un Velneo simulado (incluidos los rechazos de seguridad).
- Sondeo 9 lanza `entorno` primero. Guía `velneo/FWK_DISCO-montaje.md` reescrita; la versión en lenguaje Velneo queda en el anexo.
- Documento: `claude/DISCO-VIRTUAL.md` §8.4 y §9.

- Sondeo 9 validado: ida y vuelta de 1 y 7 MB con la misma huella; mover, listar y borrar correctos. Hallazgos: Alfa 128 no admite «_»; hace falta el índice `TOKEN`; `VByteArray` no tiene `size()` (corregido).

**Queda**
- Después, la parte de VFRAME: comandos de disco, explorador, componente «Documentos», `app.json › documentos` y validador.

---

## 2026-12-21 — Campos de maestros (inspector en uso)

**Hecho**
- Sondeo 8b: caben trozos de 2 MB y vERP sale en 2 llamadas (55 s). La tabla estática de un enlace está en la propiedad «Tabla estática enlazada» (`idProyecto@ID`); el inspector ya la lee.
- Modelo (`maestros.ts`):
  - `rutaMaestro`, `punterosDe`, `columnasMaestro` y `nodoParaCampo`;
  - `maestrosUsados` en el plan de datos (de `FAM.NAME` se pide el puntero `FAM`);
  - el validador explica cada error (sin inspector, campo que no es puntero, maestro no publicado, campo inexistente o demasiados niveles).
- Runtime (`lib/maestros.ts`):
  - lee los maestros por clave, agrupando por valor, en paralelo (8) y con caché por petición;
  - se usa en las fuentes de la página, la exportación y la respuesta de guardar una ficha;
  - las tablas estáticas se resuelven sin llamar a Velneo.
- Rejilla: columnas «Familia › Nombre». «Etiqueta y valor» con `#FAM.NAME` toma la etiqueta del maestro.
- Editor:
  - al soltar un puntero en una ficha se crea un buscador de maestro; un enlace a tabla estática, un combo u opciones;
  - el editor de columnas ofrece el nombre de cada maestro.
- Pruebas: modelo 362, editor 79, runtime 70 y e2e nuevo `maestros.spec.ts` (3 familias, 3 lecturas). Fixture: FAM_M en el simulador y en el esquema.

**Hecho también (segunda parte)**
- **Líneas desde plurales:**
  - el asistente ofrece los plurales de la tabla y las pone al final de la ficha, enlazadas por la primera parte del índice del plural, con 5 columnas propuestas;
  - en consulta, de solo lectura.
- **Comandos:**
  - «Leer ficha de maestro» y «Cargar plurales», que el editor rellena solo con `completar`;
  - el validador comprueba el puntero, el plural, el enlace y los tipos de las variables;
  - el servidor solo ejecuta lo que hay en la definición.
- Pruebas: modelo 362; e2e 101 (incluye `maestros.spec.ts`: Leer maestro y Cargar plurales con `filter[FAM][eq]=VTA`).

**Queda**
- Refrescar `#FAM.NAME` al cambiar el puntero en la ficha sin guardar (deuda).
- La prueba e2e «fila en curso…» falla a veces con la batería entera y pasa sola (vigilar).
- Probar con Velneo real tras «Actualizar esquema» con el inspector: buscador de FAM, columnas «Familia › Nombre» y líneas de un pedido.

## 2026-12-20 (4) — Inspector de esquema con Velneo real (sondeo 8) y conector

**Hecho** (`claude/HALLAZGOS-INSPECTOR-V38.md`)
- Sondeo 8 sobre vERP: 283 tablas, 5.756 campos, 1.585 enlaces con su tabla destino (salvo los de tabla estática), 1.406 plurales y 2.417 índices con sus partes. Son 3,3 MB y tarda unos 20 s por llamada.
- `FWK_INSPECTOR.js` corregido:
  - ya no usa `theApp`, que el motor JS nuevo de Velneo 35+ no define;
  - calcula el SHA-256 por su cuenta;
  - normaliza las referencias `idProyecto/OBJETO` y pasa las fechas a ISO;
  - guarda el tamaño en bytes en `velneo.buffer`;
  - devuelve trozos de 2 MB.
- Conector:
  - `leerInspector` y `enriquecerConInspector`, integrados en `importarEsquema` (opcional, con avisos resumidos);
  - tiempo máximo por petición (`timeoutMs`);
  - rechaza un proceso antiguo que devuelva más de 20 trozos.
- `esquema.lock.json`: tabla destino de los enlaces, subtipo de los campos objeto, partes de los índices, plurales, singular y tipo de tabla. Todo opcional.
- Pruebas: conector 75 (fixture recortado del sondeo real), modelo 348, runtime 70, editor 79 y 99 e2e.

**Queda**
- Que Frankie instale la versión nueva del proceso y compruebe los trozos de 2 MB.
- Usar las relaciones: fórmulas `#PUNTERO.CAMPO`, buscador de maestro automático, columnas del maestro, líneas desde plurales, comandos de maestros y asistente.

## 2026-12-20 (3) — Plan de la versión interna e inspector de esquema

**Decidido** (`claude/PLAN-VERSION-INTERNA.md`)
- Versión interna 0.5 para Frankie y su socio en 1–2 semanas: se congelan las funciones; quedan dentro el inspector, el trabajo a dos, las versiones con número y un piloto real.
- El inspector (maestros, plurales, relaciones) pasa a ser prioritario, por decisión de Frankie.
- Leer CSV y Excel será lo primero al volver a las funciones.

**Hecho**
- `velneo/FWK_INSPECTOR.js`: proceso del inspector (ES5, con trozos, avisos de fallos parciales y huella), probado contra un Velneo simulado.
- `velneo/velneo-v38-sondeo8-inspector.ps1`: lo llama y junta los trozos.

**Queda**
- Que Frankie lo instale y lance el sondeo 8.
- Conector, fórmulas `#PUNTERO.CAMPO`, buscador de maestro, líneas desde plurales y comandos de maestros.

## 2026-12-20 (2) — Comandos: tanda 2, Velneo de uso diario

**Hecho** (`claude/AUDITORIA-COMANDOS.md` §4)
- Comandos nuevos: Eliminar ficha (en Procesar), Formulario de la rejilla (alta o modificar, en ventana o panel, se acepta solo al guardar), Disparar señal, Cambiar texto, Destacar control, Estado del control, Pegar, Estado de la conexión, Cambiar empresa y Cambiar rol.
- Modificar campo funciona también en la ficha abierta.
- Rejilla: Modificar campo en bloque por rol, Quitar de la lista y Ver solo las seleccionadas.
- Señal `alCambiarConexion`.
- Pruebas: 348 de modelo, 70 de runtime, 79 de editor y 99 e2e.

**Queda**
- «Igual a los seleccionados de la columna» (falta un filtro «en la lista» en la API) y la función `tieneRol`.
- Tanda 3: T3 sin dependencias.

## 2026-12-20 — Velneo real (sondeo de control), arreglos del editor y «Procesar rejilla»

**Hecho**
- **Velneo real:** el sondeo contra `https://77.216.204.2/fwk_api` da 87 llamadas sin ninguna sorpresa.
  - Novedades: aviso de Velneo al recortar `limit` > 500; los procesos de login ya tienen acceso web; falta `FWK_SESION_EMPRESAS`.
- **Editor:** con el editor abierto como `localhost` (en vez de `127.0.0.1`), la vista previa y el lienzo no funcionaban: el marco estaba bloqueado y los mensajes no llegaban. Ahora valen los dos orígenes del equipo (`lib/origen-editor.ts`).
- **e2e del alta desde una ficha sin clave:** POST, cambio de URL al ID nuevo y modificación después.
- **«Procesar rejilla» + «Modificar campo»** (Interfaz: Procesar de Velneo; `claude/PROCESAR-REJILLA.md`):
  - recorre la fila en curso, las seleccionadas o todas las que ve el usuario (hasta 10.000, por lotes de 500), con `#CAMPO` de cada ficha;
  - graba al terminar, cada ficha con sus valores;
  - el servidor saca rejilla, tabla y campos de la definición;
  - lo que ve el usuario se calcula en `lib/vista-rejilla.ts`, compartido con exportar.

- **Editor de eventos:** subramas de todos los comandos más visibles (`claude/PROCESAR-REJILLA.md` §9):
  - color por camino (repite / va bien / falla / otro), con rótulo de color, icono y ayuda corta;
  - guía vertical de cada bloque; las vacías se pliegan en «+ …»;
  - panel con la explicación.

- **Auditoría de comandos** (`claude/AUDITORIA-COMANDOS.md`). **Tanda 1, flujos uniformes**, con formato 0.4 y migración:
  - «Si falla» sigue con la línea siguiente, como en Velneo;
  - 22 comandos con ramas nuevas;
  - «Si falla» genérico para los fallos que el comando no trata;
  - permiso negado → «Si cancela»;
  - aviso del validador;
  - vista TS al día.

**Pendiente**
- Tandas 2 (Velneo de uso diario) y 3 (T3 sin dependencias) de la auditoría.
- Login con empresas: crear `FWK_SESION_EMPRESAS` en Velneo y probar la entrada completa.
- Siguientes comandos al estilo Velneo: los de `PROCESAR-REJILLA.md` §7.

---

## 2026-12-19 — Estilos: temas, sistema de diseño, claro/oscuro, desde el logo y con IA

Diseño y lo construido: `claude/ESTILOS.md` (§6). Formato: `docs/CAMBIOS-MODELO.md` (0.3 · tema).

**Hecho**
- Modelo: `tema.ts`. Incluye:
  - esquemas de tema y sistema de diseño;
  - 6 temas de serie;
  - resolución sistema + retoques y oscuro derivado con contraste;
  - CSS con claro, oscuro y automático;
  - tema resuelto al publicar;
  - paleta desde los píxeles de un logo.
- Runtime:
  - toda la hoja usa variables del tema (unos 190 colores fijos convertidos);
  - botón claro/oscuro/automático con cookie;
  - logo y favicon;
  - propiedades por defecto por tipo de componente;
  - rejilla con rayas y densa;
  - el lienzo pinta el tema del borrador.
- Editor: botón **Estilo** (barra y ajustes de la app) con:
  - galería, colores, letra, forma, densidad, cabecera, menú, modo, logo y favicon;
  - aspecto por defecto de los componentes, generado de sus declaraciones;
  - sistemas propios en `temas/` (guardar, llevar retoques, usos);
  - colores desde el logo (en el navegador);
  - tema con IA (solo la descripción, validado, un reintento).
  - Todo se deshace con Ctrl+Z y se ve en el lienzo.
- Publicar: el tema viaja resuelto.
- Pruebas: unidad (modelo 332, editor 79) y e2e `estilos.spec.ts`. Total: 94 e2e en verde.

**Pendiente**
- Calibrar el tema con IA con Claude de verdad (`ANTHROPIC_API_KEY`).
- Deuda menor: en el lienzo, el layout pinta también el tema guardado (manda el del borrador).
- Siguiente según la hoja de ruta: Velneo real (bloqueado por HTTPS) → inspector → calibrar IA.

---

## 2026-12-19 — Publicar y desplegar (modo directo): versiones firmadas, producción y vuelta atrás

Diseño y guía: `claude/PUBLICAR-Y-DESPLEGAR.md` (copia en `despliegue/README.md`).

**Hecho**
- Modelo: paquete de versión publicada (`publicacion.ts`), JSON canónico, `VERSION_RUNTIME`; firma Ed25519 en `@velneo-builder/modelo/servidor` (node:crypto).
- Runtime: modo producción con `VFRAME_PUBLICADAS` (versión en marcha, `.env` del servidor, identidad estable para sesiones y preferencias), `/api/vf-publicacion` (estado, recibir) y `/activar` (volver atrás) con token y firma; validación con el `.env` de producción; cambio atómico sin reiniciar; poda a 10.
- Editor: botón **Publicar**: destinos (token en el `.env` de la app), clave pública para el servidor, nota, publicar (estado de los destinos, congelar, firmar, enviar) e historial con «Poner en …».
- Despliegue: `despliegue/runtime.Dockerfile`, `docker-compose.yml` con Caddy, `Caddyfile`, `vframe.env.ejemplo`, guía para el Ubuntu de Contabo.
- Pruebas: unidad en modelo, runtime y editor; e2e con un cuarto servidor (producción); CI construye la imagen Docker.

**Pendiente**
- [VALIDAR] con Velneo real (vServer en 4443, certificado propio, app real).
- Siguiente: estilos por app.

---

## 2026-12-19 — IA: la app como un todo (impacto en otras páginas) y documentación de Velneo como referencia

Diseño: `claude/GENERADOR-IA.md` §9 y §10.

**Hecho**
- El mapa de la app pasa del editor al modelo (`modelo/src/mapa.ts`; el editor lo reexporta).
- `modelo/src/ia/relaciones.ts`: qué usa cada página y cómo se conectan (en el resumen para la IA) y la herramienta `ver_relaciones`.
- `modelo/src/ia/impacto.ts`: impacto determinista de una propuesta en el resto de la app (páginas a las que no se llega, listas y fichas sin enlazar, campos nuevos que faltan en otras fichas, enlaces rotos, roles, formularios reutilizables). La IA recibe una vuelta para completar o explicar; el desarrollador ve lo que quede con «Hazlo también».
- Eventos de subobjetos en el esbozo (`"abrir.alPulsar"`, acción de fila).
- `editor/lib/ia/doc-velneo.ts`: `buscar_doc_velneo` y `leer_doc_velneo` sobre doc.velneo.com (índice llms.txt, páginas .md, solo ese dominio, caché de un día). Las tareas de Velneo enlazan la documentación usada.
- Pruebas: 322 modelo, 71 editor; e2e de impacto y «Hazlo también».

**Pendiente**
- Probar con Claude real: uso de la documentación y coste por petición.

---

## 2026-12-19 — IA: «Qué hacer en Velneo para que funcione» y «Actualizar esquema»

Diseño: `claude/GENERADOR-IA.md` §8.

**Hecho**
- `modelo/src/ia/tareas-velneo.ts`: tareas ordenadas para Velneo a partir de lo que declara la IA (procesos y `cambiosVelneo`: campos, índices, búsquedas, tablas) y de los permisos que el validador ve que faltan por rol (pasos de vAdmin). Un objeto inexistente sin declarar sigue siendo error de la IA. `estadoTareas` marca hecha, pendiente o a mano.
- Editor: en cada propuesta, lista numerada con pasos, «Copiar las instrucciones» y «Ya está en Velneo: actualizar esquema».
- `actualizarEsquema`: vuelve a leer Velneo con las claves del `.env` (cada rol con la suya), guarda el lock de forma atómica y dice qué ha cambiado. También en «Probar conexión».
- Pruebas: 320 modelo, 68 editor; e2e de las tareas.

---

## 2026-12-19 — Generador por intención (IA): «quiero una pantalla que…» → propuesta validada con vista previa

Diseño, decisiones e implementación: `claude/GENERADOR-IA.md`. Lenguaje natural del buscador decidido (B + C, `ENTRADA-Y-NAVEGACION.md` §6.1).

**Hecho**
- `modelo/src/ia`: catálogo para la IA sacado de las declaraciones (componentes, comandos, señales, fuentes), resumen de la app y del esquema (solo estructura), herramientas `ver_tablas`, `ver_procesos`, `ver_pagina`, instrucciones y el **esbozo** con su compilador a operaciones (páginas nuevas, retoques, eventos en línea, navegación, procesos que faltan en Velneo). Solo cuentan los problemas nuevos.
- `editor/lib/ia`: proveedor Claude por `fetch` (caché del prompt, reintento, errores claros) y simulado; bucle consultar → proponer → validar → corregir (3 vueltas); ruta `/api/ia` con progreso (NDJSON), mismo origen y límite por minuto.
- Editor: botón **IA**, chat, propuesta con resumen, problemas, avisos y «Hay que crear en Velneo» copiable, vista previa en el runtime y **Aceptar** en un paso de deshacer.
- Pruebas: 318 modelo, 65 editor; e2e del chat con la IA simulada (propuesta, vista previa, aceptar y deshacer, corrección, procesos, preguntas).

**Pendiente**
- Probar con `ANTHROPIC_API_KEY` real y afinar instrucciones con peticiones reales.
- Marca de origen y «Reconfigurar»; conceptos que la IA pueda elegir; coste visible.
- e2e del login con empresas y [VALIDAR] con Velneo: cuando haya acceso total.

---

## 2026-12-19 — Entrada con empresa, marco nuevo, buscador universal (Ctrl+K) y navegación generable

Diseño y decisiones: `claude/ENTRADA-Y-NAVEGACION.md` (§8, implementado).

**Hecho**
- Modelo: `navegacion` con menú por grupos (`grupo`, `parametros`), `inicioPorRol`, `acciones` (acciones rápidas) y `buscador` (tablas de registros); `sesion.empresas`. Validador de todo ello.
- `modelo/src/navegacion.ts`: árbol del menú por rol, inicio del rol, acciones y buscador por rol, `leerEmpresas` y las **operaciones** `ponerEnMenu`, `quitarDelMenu`, `ponerAccionRapida`, `ponerEnBuscador` y `navegacionPropuesta` (lo que usan editor, asistente, conceptos e IA).
- Entrada: recordar usuario (solo el nombre, en el navegador), mostrar u ocultar la contraseña, paso de **empresa** con `FWK_SESION_EMPRESAS` (validada contra la lista; la variable de sesión vale siempre la elegida), «Preparando…» y **cambiar de empresa** desde la cabecera.
- Marco nuevo pintado en el servidor: menú lateral con grupos `<details>` e iconos, plegable y cajón en el móvil; cabecera con buscador, favorito, empresa y menú del usuario; `/` al inicio del rol.
- Favoritos y recientes por usuario (preferencias del servidor), comprobados contra el rol al leerlos.
- Buscador universal Ctrl+K / «/»: acciones, páginas, favoritos, recientes y **registros de Velneo** (`buscarRegistros`, lista blanca de la definición, 5 por tabla en paralelo, reglas de datos, límite `VFRAME_LIMITE_BUSQUEDAS`).
- Editor: grupos *Menú*, *Inicio por rol*, *Acciones rápidas*, *Buscador universal* y *Empresas* en la app; *Navegación* en cada página. El asistente de formularios propone «Nuevo …» y buscador al crear una página.
- Pruebas: 311 modelo, 65 runtime, 60 editor, 70 conector; e2e nuevas de navegación y editor.

**Pendiente**
- e2e del login con empresas (simulador con procesos de login y app con login).
- Lenguaje natural en el buscador: decisión §6.1 **[A DECIDIR]**.
- [VALIDAR] formato real de `EMPRESAS` en vERP.

---

## 2026-12-19 — Imprimir informe, localizador, NFC, RFID por serie y OCR

Detalle en `claude/LECTORES.md` §8-§13.

**Comandos nuevos**
- **Imprimir informe:** un proceso de Velneo deja el PDF en base64 en una variable (por defecto `PDF`).
  - El servidor ejecuta el proceso de la definición, comprueba que es un PDF (`%PDF`) y devuelve solo el PDF.
  - Después: vista previa (con Imprimir y Descargar), imprimir directamente, descargar o guardar en una variable fichero.
- **Localizador:** buscador que filtra al escribir (250 ms) sobre un campo de la tabla o con una búsqueda de Velneo (índices). Se elige con flechas, Intro o doble clic.
  - El servidor monta la petición con la estructura de la definición, añadiendo la clave ID; del navegador solo llega lo escrito. 50 filas cada vez.
- **Leer y Escribir etiqueta NFC** (Web NFC, Chrome en Android). Sin NFC, va a «Si falla» con el código `nfc`.
- **Inventario RFID por USB o serie** (Web Serial): busca los EPC en cada línea (`EPC:…,RSSI:…`) y recuerda el lector autorizado.
- **Leer texto (OCR):** Tesseract 7 en WebAssembly (español o inglés), servido por la app (`/api/ocr`). La imagen no sale del equipo y el usuario corrige el texto antes de aceptar. Con un patrón, guarda el lote, la caducidad, etc.

**Diseñado, pendiente del agente:**
- lectores fijos y arcos (LLRP o REST/MQTT → agente → proceso `FWK_LECTURA_RFID` → señal «Al leer el arco»);
- escritura UHF al imprimir con una impresora RFID (ZPL `^RFW`).

**Seguridad**
- CSP: `frame-src 'self' blob:` (vista previa) y `worker-src 'self' blob:` (OCR).
- Dependencias nuevas: `tesseract.js` 7, con los datos de idioma `@tesseract.js-data/spa` y `eng`. Se cargan solo al leer texto.

**Simulador:** proceso `FWK_INFORME`, que genera un PDF real.

**Pruebas:**
- unitarias: modelo 302;
- punta a punta: `informes.spec.ts`, con vista previa, descarga de un PDF real, informe sin PDF, localizador por campo y por búsqueda, RFID por un puerto serie simulado, NFC sin soporte y OCR real de una imagen con extracción del lote; 79 en total, todas pasan.

---

## 2026-12-16 — Lectores: cámara, pistola, RFID, GS1, EPC, generar códigos y ficheros

Decisiones preguntadas a Frankie; detalle en `claude/LECTORES.md`.

**Lectores**
- **Escanear código** (cámara o pistola):
  - Con cámara: `BarcodeDetector` nativo si lee los formatos pedidos; si no, ZXing-C++ en WebAssembly (`zxing-wasm` 3.1.9, única dependencia nueva). El motor se descarga solo al escanear y lo sirve la app (`/api/zxing`), nunca un CDN.
  - Formatos: QR, Micro QR, rMQR, Data Matrix, PDF417, Aztec, EAN/UPC, Code 128/39/93, Codabar, ITF, GS1 DataBar y MaxiCode.
  - Modos uno, varios o ráfaga; linterna, «desde una foto», escribir a mano y pistola a la vez.
- **Pistola o PDA en modo teclado:** se detecta por la velocidad de las teclas. Funciona dentro del escáner y con la señal de página **«Al escanear»** (`#CODIGO`, `#ORIGEN`) cuando no hay un campo con el foco.
- **Inventario RFID:** PDA UHF en modo teclado (DataWedge…), con EPC únicos, contador y tiempo o «Terminar».
- **Decodificar EPC:** SGTIN-96, SSCC-96, SGLN-96, GRAI-96 y GIAI-96 a GTIN + serie, SSCC… (EPC Tag Data Standard).
- **Interpretar GS1:**
  - entradas: GS1-128, Data Matrix y QR, en bruto, con paréntesis o como GS1 Digital Link;
  - salida: lote, caducidad, peso neto en kg, SSCC…;
  - avisa si el dígito de control está mal o si falta el separador GS.
- **Generar código:** QR, Data Matrix, GS1-128, EAN… a PNG o SVG en una variable fichero.

**Ficheros**
- Elegir ficheros (arrastrar o elegir; tipos, 10 MB, reducir imágenes) y Hacer foto (JPEG reducido). El selector se abre con un clic dentro del diálogo, para que el navegador no lo bloquee.
- **Guardar fichero en campo:** va por la ruta `POST /api/fichero` (no por una acción del servidor, que siguen con su límite de 1 MB). Comprueba mismo origen, tamaño, sesión, lista blanca, que el campo sea objeto o imagen de la definición, y el límite de escrituras.
- Descargar fichero.

**Seguridad y cabeceras**
- La CSP añade solo `'wasm-unsafe-eval'` (compilar WebAssembly), no `eval`.
- `Permissions-Policy`: `geolocation=(self)`. Estaba a `()` y bloqueaba «Posición actual» de la tanda anterior; corregido.

**Pruebas:**
- unitarias: modelo 299 (14 nuevas, `lectores.test.ts`);
- punta a punta: `lectores.spec.ts`, 9 pruebas, incluidas lectura de QR con Digital Link y GS1 Data Matrix desde una foto con ZXing en el navegador, y generación de GS1-128;
- 73 en total, todas pasan; `next build` correcto.

**[VALIDAR]** con dispositivos reales:
- subida en base64 a un campo objeto de Velneo;
- el Intro y el GS desde DataWedge;
- la cámara en iOS.

---

## 2026-12-16 — Comandos, tanda 2 (segunda parte): fila en curso, selección, Según y listas

Decisiones preguntadas a Frankie (detalle en `claude/COMANDOS-TANDA-2.md` §6 y §7).

**Rejilla**
- **Fila en curso** (`componentes/FocoRejilla.tsx`), aparte de las casillas, como la ficha en curso de Velneo:
  - se pone con un clic o con las flechas, Inicio y Fin; Intro y el doble clic la abren;
  - se marca con una banda de color y `aria-selected`;
  - si la página de datos cambia, se conserva por clave.
  - Señales nuevas: «Al cambiar de fila» y «Al hacer doble clic (o Intro)», con `#CAMPO` = la fila.
- Comandos (carpeta Interfaz › Rejillas):
  - Leer fila en curso;
  - Seleccionar fila por posición;
  - Selección de la rejilla: leer, poner, añadir, quitar, limpiar y seleccionar la página;
  - Modificar y Eliminar fila de la rejilla, sobre la fila en curso o las seleccionadas.
- **Grabar filas, seguro:**
  - la tabla sale de la rejilla de la definición (`peticionFilas`); el navegador solo puede elegir entre la fuente principal y las de sus vistas;
  - las claves se sanean: solo textos y números, sin repetir, hasta 500;
  - solo se graban los campos declarados;
  - en el servidor se graba de 4 en 4 (`ejecutarFilas`), los fallos se acumulan sin parar a las demás y después se refresca la rejilla.
- La selección ya puede ponerla un manejador (`busSeleccion.poner`); con selección «una», solo cuenta la última clave.

**Flujo y listas**
- Según, Caso y Otro caso: líneas hermanas, como Si. Compara como el `=` de Velneo ('7' = 7) y un caso puede ser una lista.
- Lo que faltaba de los Array de Velneo, sin tipo nuevo: Poner en lista, Lista desde texto y Lista a texto.
- «Variables de otra vista»: cubierto (los formularios comparten las variables de la página; las ventanas tienen Set/Get variable de objeto).

**Validador y editor**
- El validador comprueba los comandos de rejilla: que el control sea una rejilla, que tenga selección y clave durable, que los campos existan y los permisos de PATCH y DELETE por rol.
- Los parámetros obligatorios ocultos por `soloSi` ya no dan «Falta…».
- En el editor, los «Campos» de «Modificar fila» salen de la tabla de la rejilla elegida.

**Decidido para las siguientes tandas:**
- Imprimir informe: PDF en base64 en una variable de salida del proceso. **[VALIDAR]** el tamaño máximo.
- Escáner: `BarcodeDetector` nativo, con zxing-wasm de respaldo cargado solo al escanear.
- Manejadores TypeScript: en un Web Worker aislado, solo con la API `vf`.

**Pruebas:**
- unitarias: modelo 285 (7 nuevas), runtime 64 (1 nueva);
- punta a punta: `rejilla-comandos.spec.ts` (página `rejilla_comandos`); 64 en total, todas pasan.

---

## 2026-12-16 — Comandos, tanda 2: Cargar lista (tabla o búsqueda), registros y 30 comandos más

Sigue `claude/CATALOGO-COMANDOS.md` §6 (T2). Sin conexión a la API REST real (licencia sin HTTPS): todo probado contra el simulador.

**Por qué «Cargar lista» desde una búsqueda (y no por índice)**
- La API de instancia v38 **no admite índices en las listas**: solo `limit`, `offset`, `fields`, `sort` y `filter[CAMPO][op]`; `index` + `key[]` solo sirven para leer un registro. Sondeo 5: `index=` → 400, `filter[WORDS]` → 400, `sort=WORDS` se ignora.
- La API vERP V3 sí tiene `index[x]=v` (con cruce y añadir/quitar), pero exige heredar vERP y no documenta desde-hasta. Descartada como base.
- Las **búsquedas de Velneo** (`data/queries/{id}?VAR=…`) son la forma de usar índices de palabras, trozos y entre límites: la búsqueda los resuelve en el vServer y sus variables se dan con fórmulas. **[VALIDAR]** con el sondeo 7 (paginación, acentos, límites vacíos, tiempos) cuando vuelva el HTTPS.

**Velneo › Datos** (corre en Velneo; el servidor de la app es el único que habla con él)
- **Cargar lista**: desde una tabla (filtros Y, orden, campos, límite hasta 5.000, paginado de 500 en 500) o desde una búsqueda (sus variables; las vacías no se envían). «Con la lista» y «Si falla». Total opcional.
  - Un filtro cuyo valor queda vacío no se aplica (filtros opcionales sin «Si»). «Entre» con un lado vacío pasa a «desde» o «hasta».
  - Con reglas de datos, la búsqueda tiene que decir de qué tabla son sus registros (si no, falla cerrada).
- **Leer registro** (Si existe / Si no existe), **Alta**, **Modificar** (solo los campos indicados), **Eliminar**, **¿Ya existe?** (pide 1 registro y 1 campo).
- **Seguridad:** el servidor ejecuta solo la instrucción de la definición (lista blanca, `autorizarComando`); tabla, campos, operadores, orden y búsqueda salen de la definición (`peticionDatos`); del navegador llegan solo valores, saneados (primitivos, 10 000 caracteres) y solo para los filtros, variables y campos declarados. Reglas de datos, memoria, auditoría y límites de escritura se aplican solos (mismo cliente). Claves por el campo durable (ID), nunca `_dir` salvo que la tabla no tenga otro.
- **Validador:** tabla, campos, operadores y valores; búsqueda; tipo de la variable de destino (lista de registros de esa tabla, registro, Sí/No, número); permisos por rol de lectura, búsquedas y **escrituras de manejador** (POST/PATCH/DELETE según el comando). Las propiedades que no aplican (`soloSi`) ya no se validan ni se muestran en el editor de instrucciones.

**Resto de la tanda 2**
- Listas y JSON: Cortar, Invertir, Partir (Multipartir), Calcular (suma, media, máximo, mínimo, cuenta; por propiedad), Crear ficha en memoria (nueva o copia, sin `_dir`), Generar JSON, Leer JSON (falla con código `json`).
- Flujo: **En paralelo** (cada línea a la vez, conservando su número; avisa de Si/Romper sueltos), **Repetir si falla** (hasta 10, con espera; no repite Finalizar/Cancelar), **Con tiempo límite**.
- Diálogos: **Pedir datos** (texto, número, fecha, Sí/No, opciones, texto largo; obligatorios; empieza con el valor de la variable) y **Confirmar escribiendo**.
- Navegación: Recargar, Cambiar parámetros de la dirección (respetan «Atrás» si se quiere), Abrir en otra pestaña, Desplazar hasta.
- Ficheros: Exportar lista a CSV (en el navegador; `;`, BOM y **protección contra fórmulas** de Excel), Imprimir la página (estilos de impresión sin menús), Descargar contenido de campo (por `/api/objeto`, que comprueba rol y reglas).
- Dispositivo: Sonido, Mantener la pantalla encendida (se recupera al volver a la pestaña), Posición, Información del dispositivo (ancho, alto, móvil, orientación, conectado).
- Preferencias del usuario (navegador, por usuario). Registrar en la auditoría (nota en el JSONL de auditoría; quién y cuándo los pone el servidor; cuenta para el límite). Medir tiempo.

**Queda para después** (más grandes o con dependencias): Según, arrays, selección y fila de la rejilla, variables de otra vista, Pedir formulario como comando aparte (ya está Abrir objeto), localizador dedicado, elegir ficheros, cámara y escanear, imprimir informe, cambiar rol/empresa, manejadores TS editables y comandos propios.

**Pruebas:** modelo 279 (17 nuevos, `tanda-2.test.ts`), runtime 63 (5 nuevos, `comandos-datos.test.ts`); punta a punta `comandos-datos.spec.ts` (página `datos_prueba`): 61 en total, todas pasan.

---

## 2026-12-16 — Auditoría (8): editor sin bloqueos, datos de la página, versión fija y sesiones duraderas

Cierra las propuestas 8, 10, 6 y 7 de `claude/AUDITORIA-PROPUESTAS.md` (las dos últimas, en la parte que no depende del agente).

**Validación en segundo plano (§10)**
- Medido: validar la app entera en cada cambio cuesta unos 120 ms con 220 páginas (más en un portátil), en el hilo de la pantalla.
- Ahora va en un **Web Worker** (`componentes/validador.worker.ts`, `lib/validar.ts`):
  - solo viajan las páginas que han cambiado (son objetos nuevos solo si se tocan), la definición si cambia y el orden; el esquema, una vez;
  - nunca hay más de una validación en marcha: los cambios que llegan mientras tanto se juntan en la siguiente;
  - la primera validación, al momento; sin Worker o si falla, en el hilo de la pantalla como antes (nunca se pierde);
  - el contador de problemas baja el tono mientras valida (`aria-busy`).
- No se hace validación por página («incremental»): hay comprobaciones entre páginas y, medido, no compensa el riesgo.

**Datos de la página (§8)**
- **Modelo, `plan-datos.ts`:** una sola fuente de verdad para el runtime y el editor. Pasan al modelo `camposUsados`, `camposLecturaCompleta` y `campoClaveDurable`, y es nuevo `planDeDatos(app, pagina, esquema, rol)`:
  - cada llamada: fuente, tabla, campos, filtros (los de las reglas de datos marcados con candado), orden, filas, quién la usa;
  - lo que no se pide y por qué: rol que no ve el componente, pestaña cerrada o vista no elegida, solo el total;
  - avisos de diseño: fuente sin usar, clave no durable (`_dir`), campos a mano que nadie usa, demasiadas filas, dos fuentes que leen lo mismo, lista sin orden.
- **Editor:** pestaña «Datos» en el centro, con selector de rol; un clic en quien usa una fuente selecciona ese componente.
- **Mejora encontrada con el propio panel:** en `/graficos` la página pedía 20 filas de una lista que solo usan los gráficos (que la leen entera aparte). `fuentesSoloEnteras`: esas listas ya no se piden (sí sus filtros de usuario y de panel). `/graficos`: de 2 lecturas a 1.

**Versión fija (§7, base para el agente)**
- Con `VFRAME_VERSION_FIJA=1` la app se carga una vez y no se mira el disco en cada petición.
- Publicar: `recargarApp()` o la señal SIGHUP. Solo se pone si la versión nueva es válida; si no, se sigue sirviendo la anterior y se avisa. No hace falta reiniciar, así que nadie pierde la sesión.

**Sesiones duraderas (§6)**
- Caducidad absoluta además de la de inactividad (`VFRAME_SESION_MAXIMA_HORAS`, 24 h).
- Con `VFRAME_SESIONES=<carpeta>`, fichero **cifrado** (AES-256-GCM, autenticado; escritura atómica; permisos 0600):
  - sobreviven a reinicios;
  - en el disco va la huella (SHA-256) del identificador de la cookie, nunca el identificador;
  - clave en `VFRAME_CLAVE_SESIONES` o generada junto al fichero;
  - el último uso no se escribe en cada clic (como mucho, al minuto); entrar y salir, en un segundo; al parar el proceso, lo pendiente.
- «Salir en todos los dispositivos» en el pie de la app.

**Pruebas:**
- modelo 262 (5 nuevos), editor 60 (1 nuevo), runtime 58 (5 nuevos);
- punta a punta: `datos-pagina.spec.ts` y comprobación del Worker en `editor.spec.ts`; `/graficos` hace una sola lectura. 57 en total, todas pasan.
- Una vez, con la máquina cargada (ejecución de 6,9 min frente a 4,5), `rejilla-vistas` agotó su tiempo y pasó al repetirla. Vigilarlo.

**Pendiente (con el agente):**
- paquete publicado con firma y vuelta atrás;
- canal con la nube que llame a `recargarApp`;
- sesiones compartidas si algún día hay varios procesos (Redis detrás de la misma interfaz).

---

## 2026-12-16 — Auditoría (7): «Probar conexión» paso a paso

Primera mitad de la propuesta 10 de `claude/AUDITORIA-PROPUESTAS.md` (la otra, la validación en segundo plano, queda pendiente).

**Hecho**
- **Conector, `diagnosticarConexion`:** siete pasos en orden. Cada uno dice qué pasa y qué hacer; si uno falla, los siguientes quedan «sin probar». Nunca lanza y la clave no sale en ningún texto.
  1. **Dirección:** bien escrita, con la ruta al final; http es un aviso (sin cifrar).
  2. **Servidor:** puerto cerrado, nombre que no existe, cortafuegos, sin respuesta…
  3. **Certificado:** el de pruebas de Velneo → «Certificado propio del vServer» o `NODE_EXTRA_CA_CERTS`.
  4. **Ruta de la API:** una petición SIN clave tiene que dar 401 de Velneo. Un 404 vacío es la ruta o la licencia sin servicio HTTPS (lo de esta semana); también detecta una página web (proxy o portal), un 503 (en pausa o sin licencias) y una ruta sin perfil de seguridad.
  5. **Clave:** 401 → cópiala otra vez; 403 → de otra ruta o IP no permitida.
  6. **Permisos:** tablas (cuántas con escritura), procesos y búsquedas que ve esa clave (su openapi.json).
  7. **Velocidad:** una lectura pequeña; aviso si pasa de 1,5 s.
- **Editor (`lib/conexion.ts`):** con el `.env` de la app, además:
  - **cada rol:** que su clave está en el `.env`, que Velneo la acepta y qué permisos ha **perdido** respecto al esquema guardado (si no, la app fallará donde el editor dice que todo está bien);
  - **login:** que su clave puede ejecutar `FWK_LOGIN_INICIO`, `FWK_LOGIN`, `FWK_SESION_VALIDA` y el proceso de sesión;
  - si el `.env` no comprueba el certificado, se avisa (solo pruebas).
- **Pantalla:**
  - botón «Probar conexión» en la pestaña Velneo, que abre una ventana con los pasos, los roles y el login, y «Probar otra vez»;
  - el asistente de nueva app usa el mismo diagnóstico y, si falla, enseña los pasos;
  - `Ventana` pasa a su propio fichero.

**Pruebas:**
- conector 70 (6 nuevos), editor 59 (5 nuevos);
- punta a punta `conexion.spec.ts`: todo bien con los permisos del rol, y el 404 vacío de la licencia explicado paso a paso; 56 en total, todas pasan;
- la app de pruebas lleva ahora su `.env` (simulador), como la de un desarrollador.

**Pendiente:**
- **[VALIDAR]** con Velneo real (cuando vuelva el HTTPS): que sin clave responde 401 con `WWW-Authenticate: Bearer`, y cuánto tarda el openapi.json de vERP completo;
- probar la conexión de PRODUCCIÓN: lo hará el agente.

---

## 2026-12-16 — Auditoría (6): plan de datos y páginas por bloques

Propuesta 1 de `claude/AUDITORIA-PROPUESTAS.md`. Cierra el bloque de rapidez, seguridad y fiabilidad.

**Hecho**
- **Por bloques (streaming):**
  - el marco y el menú salen al momento; el contenido de la página, en cuanto llegan sus fuentes (`Contenido` dentro de `Suspense` en `app/[[...ruta]]/page.tsx`);
  - indicadores, gráficos y líneas piden sus datos aparte: el resto de la página no los espera y ellos llegan después, cada uno con su esqueleto (`componentes/Esqueleto.tsx`); en el lienzo no se difieren;
  - los esqueletos solo aparecen si tarda más de 0,3 s: en las páginas rápidas no hay parpadeo. Respetan «reducir movimiento».
- **Lecturas iguales, una vez por petición (`lib/memoria.ts`):** el cliente de Velneo va envuelto con una memoria de la petición (`cache` de React): dos componentes que piden lo mismo comparten la llamada, y cada uno recibe su copia.
  - Una alta, modificación o baja la vacía.
  - Los procesos no: al pintar son fuentes de datos, y cada acción del usuario es su propia petición.
- **Plan de lecturas completas:** los indicadores y gráficos que leen entera una misma fuente piden la UNIÓN de sus campos (`camposLecturaCompleta`). Con los mismos filtros la lectura es idéntica y se hace una vez.
  - `/graficos`: de 5 lecturas a 2; `/cuadro`: de 5 a 4; `/tarjetas`: de 6 a 5.
- **Arreglado por el camino:** las reglas de datos copiaban el cliente con `...c`, que pierde lo heredado; al encadenar envoltorios se perdían los procesos. Ahora se hereda (prueba unitaria de la cadena completa).

**Pruebas:**
- runtime 53 (4 nuevos);
- punta a punta `plan-datos.spec.ts`: en 10 páginas ninguna lectura se pide dos veces; los gráficos de una fuente comparten una lectura completa; con lo lento a 2 s, el marco sale antes y los esqueletos se sustituyen solos. 54 en total, todas pasan;
- compilación de producción correcta.

**Deuda / pendiente:**
- la relectura de la ficha al guardar sigue pidiendo el registro entero (lo que vuelve al navegador ya se recorta). Para pedir solo sus campos hay que reunir también los de `valoresAlta` y `valoresModificacion`; se deja para cuando se toque guardar;
- el total del periodo anterior de un indicador (`limit=1`) podría salir de su lectura completa; ganancia pequeña.

---

## 2026-12-16 — Auditoría (5): Velneo lento o caído — plazos, cortacircuitos y errores claros

Propuesta 2 de `claude/AUDITORIA-PROPUESTAS.md`.

**Hecho**
- **Plazos (conector):**
  - cada lectura tiene un plazo total, reintentos incluidos (`plazoLecturaMs`, 10 s); un `Retry-After` que se pase del plazo no se espera;
  - además, el plazo de la página (`plazo()`): el runtime da uno por petición con `cache` de React (`VFRAME_PLAZO_PAGINA_MS`, 8 s), compartido por fuentes, indicadores, gráficos, líneas y combos;
  - lo que no llega a tiempo sale en su bloque como «Velneo tarda demasiado: estos datos no han llegado a tiempo»; el resto de la página se ve;
  - las escrituras y los procesos no se cortan por el plazo de la página (cortarlos no los para en Velneo).
- **Cortacircuitos (conector, `cortacircuitos.ts`):** uno por ruta, compartido por todas las claves.
  - 5 fallos seguidos de caída (sin respuesta, plazo agotado tras 3 s o más, 502, 503) lo abren durante 10 s: las peticiones fallan al momento sin salir, escrituras incluidas (así se sabe seguro que no se grabó nada);
  - después deja pasar una sola de prueba; cualquier respuesta de Velneo, aunque sea un 4xx, lo cierra;
  - `VFRAME_CORTACIRCUITOS_FALLOS` y `VFRAME_CORTACIRCUITOS_ESPERA_MS`.
- **Diagnóstico (conector):**
  - 404 sin contenido: «responde, pero no como una API de Velneo… ruta, solución arrancada, licencia con servicio HTTPS» (lo de la licencia);
  - 401: «Velneo no acepta la clave de la API»; redirección: «usa la dirección final (¿http en lugar de https?)»; una página web en lugar de JSON: «¿proxy, portal o ruta equivocada?»;
  - red: ECONNREFUSED, ENOTFOUND, ETIMEDOUT, ECONNRESET, https contra un puerto http…, cada uno con qué revisar;
  - el HTML de la página de error de un proxy ya no se enseña;
  - `VelneoError.deConexion` separa los errores de la conexión de los del dato.
- **Mensajes al usuario (runtime, `lib/errores.ts`):** un solo sitio para todo el runtime.
  - Errores del dato (clave duplicada, trigger, no existe): el texto de Velneo.
  - Errores de conexión en producción: una frase y «avisa al administrador»; el diagnóstico va al registro del servidor (sin repetirlo más de una vez por minuto). En desarrollo, o con `VFRAME_DETALLE_ERRORES=1`, se ve el diagnóstico.
  - La ficha ya no mira si el texto del error contiene «404»: usa el código.
- **Simulador:** `POST /__simulador/fallos` (retraso, código, sin cuerpo, solo una ruta).

**Pruebas:**
- conector 64 (10 nuevos: plazos, cortacircuitos, diagnósticos), runtime 49 (3 nuevos);
- punta a punta `velneo-caido.spec.ts`: lento (la página sale en el plazo), caído (deja de insistir sin llamar a Velneo y se recupera solo), 404 vacío y clave rechazada explicados, guardar con Velneo caído sin perder lo escrito. 42 en total, todas pasan.

**Pendiente:**
- **[VALIDAR]** con Velneo real los tiempos: 8 s por página y 10 s por lectura pueden ser cortos para búsquedas pesadas (se cambian por variable).
- Un esqueleto mientras llega lo lento: va con la propuesta 1 (pintar por bloques).

---

## 2026-12-16 — Auditoría (4): servidor endurecido

Propuesta 5 de `claude/AUDITORIA-PROPUESTAS.md`.

**Hecho**
- **Cabeceras de seguridad** (`packages/runtime/proxy.ts` y `next.config.ts`):
  - CSP con nonce por petición: solo se ejecutan los scripts de la app (`'strict-dynamic'`), sin `object`, sin `base` ajeno, formularios solo a la app;
  - `frame-ancestors`: la propia app y el editor (`VFRAME_EDITOR_ORIGIN`, validado como origen), nadie más;
  - `nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy` (cámara solo la app), `Cross-Origin-Opener-Policy`, sin `X-Powered-By`;
  - HSTS y `upgrade-insecure-requests` **solo si la petición llega por https** (directa o con `x-forwarded-proto`): el agente puede servirse por http en la red del cliente y no se rompe.
- **Login** (`lib/limites.ts`, `app/entrar/acciones.ts`):
  - fallos por usuario (5 gratis) y por dirección (20 gratis); después, espera de 30 s que se dobla hasta 15 min; entrar bien borra los fallos del usuario;
  - durante la espera no se pregunta a Velneo; el mensaje es el mismo exista o no el usuario;
  - al entrar, la sesión anterior del navegador se borra (id nuevo siempre).
- **Límites por usuario y minuto**: 300 escrituras, 120 procesos, 10 exportaciones (`VFRAME_LIMITE_*`). El de escrituras y procesos lo aplica el propio cliente de Velneo: no hay forma de saltárselo.
- **Registro de quién cambia qué** (`lib/auditoria.ts`):
  - el cliente de Velneo va envuelto (por fuera de las reglas de datos): cada alta, modificación, baja y proceso deja una línea JSONL con fecha, app, usuario, rol, tabla o proceso, clave, **nombres** de campos (nunca valores), si salió bien y cuánto tardó;
  - también los intentos rechazados (por reglas de datos o por Velneo);
  - destino detrás de una interfaz; por defecto `~/.vframe/auditoria/auditoria-AAAA-MM-DD.jsonl` (`VFRAME_AUDITORIA`; `no` lo apaga);
  - si no se puede escribir, se avisa en el registro del servidor y se sigue trabajando.
- **Acciones del servidor**: cuerpo máximo de 1 MB; `VFRAME_ORIGENES_PERMITIDOS` para un proxy que no reenvíe el host (protección CSRF de Next).

**Pruebas:**
- runtime 46 (6 nuevos: ventana, espera creciente, auditoría sin valores, límite sin llegar a Velneo);
- punta a punta: `seguridad.spec.ts` (cabeceras, nonce distinto en cada carga, ningún script en línea sin nonce, línea de auditoría tras guardar); 38 en total, todas pasan;
- compilación de producción comprobada en el navegador: la app se hidrata con la CSP y sin errores.

**Decisiones:**
- `style-src 'unsafe-inline'`: React pone anchos y colores en `style`; un estilo no ejecuta código. Quitarlo exigiría reescribir todos los componentes.
- Límites en memoria del proceso (el agente es uno). Si un día hay varios, se cambia el almacén detrás de la misma interfaz.
- Sin proxy delante, `x-forwarded-for` lo puede inventar cualquiera: el límite que de verdad protege es el de usuario.

**Pendiente:**
- el mensaje «Tu usuario entra con …» del login revela que el usuario existe (viene de antes); revisarlo con la propuesta 6 (sesiones);
- **[VALIDAR]** detrás del proxy real del cliente: `x-forwarded-host` y `x-forwarded-proto`;
- leer y filtrar el registro de auditoría desde el editor (con la nube).

---

## 2026-12-16 — Auditoría (3): reglas de datos (aislamiento por diseño)

Propuesta 4 de `claude/AUDITORIA-PROPUESTAS.md`.

**Hecho**
- **Modelo:** `app.json › reglasDatos` por tabla (filtros, valores de alta, roles exentos, descripción); `docs/CAMBIOS-MODELO.md` 0.3.
  - El validador comprueba tabla, campos, roles y que las fórmulas solo usen el usuario y la sesión.
  - Con reglas, las búsquedas tienen que decir su tabla.
- **Runtime (`lib/reglas.ts`):** el cliente de Velneo va **envuelto**, y `clienteVelneo(app, rol, ctx)` exige el contexto: no hay otro camino a los datos.
  - Listar y recorrer suman los filtros.
  - Leer comprueba el registro; uno de fuera es como si no existiera.
  - Crear impone los valores de la regla.
  - Modificar, eliminar y descargar imágenes comprueban antes, sin repetir la lectura si ya se leyó en la misma petición.
  - Lo grabado no puede sacar un registro de la regla.
  - Búsquedas con tabla: se filtran sus registros. Sin tabla, no se ejecutan.
  - Con un valor vacío (sin sesión), falla cerrada.
  - Las 13 llamadas a Velneo del runtime pasan por ahí.
- **Editor:** cada fuente de una tabla con regla enseña «Filtro obligatorio (de la app)».

**Pruebas:**
- modelo 257 (3 nuevos), runtime 40 (7 nuevos);
- punta a punta: `reglas-datos.spec.ts` (rejilla, ficha fuera de la regla, exportar, imagen, alta con el valor impuesto);
- 36 pruebas de punta a punta en total, todas pasan.

**Pendiente:**
- búsqueda como objeto: no sabe su tabla y, con reglas, no se ejecuta; hay que añadirle «tabla»;
- los procesos de Velneo hacen su propia seguridad (no se tocan);
- **[VALIDAR]** si Velneo tiene filtros por registro en el perfil del rol, para reforzarlo en origen.

---

## 2026-12-16 — Auditoría (2): no perder cambios (concurrencia optimista)

Propuesta 3 de `claude/AUDITORIA-PROPUESTAS.md`.

**Fallo de fondo encontrado:** al guardar se comparaba lo escrito con lo que había **ahora** en Velneo, no con lo que el usuario **vio**. Un campo que el usuario no tocó, pero que otra persona cambió mientras tanto, se enviaba con el valor viejo y **pisaba en silencio** el cambio del otro. Pasaba igual en las líneas.

**Hecho**
- **Ficha:** el navegador manda lo que se vio al abrir (`__original`). El servidor (`grabacionConcurrente`, en `lib/fichas.ts`):
  - solo graba lo que el usuario cambió;
  - si otra persona cambió **el mismo campo** a otra cosa, no graba nada y devuelve los conflictos (antes, ahora y lo tuyo);
  - si los dos pusieron lo mismo, no hay nada que preguntar.
- **Panel de conflicto en la ficha:** tabla «Campo · Antes · Ahora (otra persona) · Lo tuyo» con dos botones:
  - **«Guardar lo mío»**: graba lo del usuario en esos campos;
  - **«Quedarme con lo suyo (recargar)»**.
  Vale también para pasos, pestañas y acordeón, que son la misma ficha.
- **Registro eliminado por otra persona:** «Este registro ya no existe: otra persona lo ha eliminado mientras lo editabas».
- **Líneas:** igual, con lo que había al empezar a editar la línea. Si hay conflicto, aviso en la línea, los datos se recargan debajo y el segundo «Guardar» se queda con lo del usuario. Una línea borrada por otro: «Esa línea ya no existe».
- **Lo que se vio no da permisos:** solo decide qué se envía de lo que el usuario ya podía grabar.
- **Límite conocido:** entre leer y grabar quedan unos milisegundos sin protección, porque Velneo no tiene versión ni ETag. **[VALIDAR]** si `MOD_TIM` u otro campo de versión permite cerrarlo.

**Pruebas:**
- runtime: 33 tests (5 nuevos de concurrencia);
- punta a punta: 5 nuevas en `concurrencia.spec.ts`, con la «otra persona» cambiando directamente en el simulador. Cubren ficha (no pisar, conflicto con «Guardar lo mío», «Quedarme con lo suyo», registro borrado) y líneas.

**Integración continua:** las acciones de GitHub pasan a v5 (Node 24).

---

## 2026-12-16 — Auditoría (1): pruebas dentro del producto

Primera propuesta de `claude/AUDITORIA-PROPUESTAS.md` (la 9 de la lista, primera en el orden). Sin API REST real: la licencia nueva del vServer no permite HTTPS.

**Hecho**
- **Simulador de Velneo** (`pruebas/simulador/simulador.mjs`): Node sin dependencias; sustituye al de Python que vivía fuera del repo.
  - Rutas de control: reiniciar datos, escrituras recibidas y peticiones (para contar llamadas a Velneo).
  - Imagen de prueba neutra: la de antes era la foto de una persona real y no entra en el repo.
- **Pruebas de punta a punta en el repo** (`pruebas/e2e`, Playwright): 29 pruebas, convertidas de los scripts sueltos y con comprobaciones de verdad en lugar de mensajes por consola.
  - Cubren:
    - rejilla (búsqueda, filtros, orden, vistas, selección, columnas, mis vistas, detalle de columnas, resaltar, exportar CSV, parámetros manipulados);
    - búsquedas de Velneo;
    - controles (combos, dependiente, maestro, obligatorio, valor trucado rechazado por el servidor);
    - pestañas (diferida, URL, teclado, comando, rol);
    - formularios reutilizables, pila, acordeón y pasos (validación, condicional, resumen, un solo guardado);
    - líneas;
    - ventanas, paneles, procesos y búsquedas como objetos;
    - eventos;
    - cuadro de mando y barra;
    - gráficos y tarjetas;
    - editor (vista previa, lienzo, controles, formularios, asistente desde una tabla y desde una ficha, objetos).
  - Cada prueba arranca con datos y preferencias limpios y falla con cualquier error de consola.
- **Lanzador:** `playwright.config.ts` arranca simulador, runtime y editor en puertos propios. Next permite una carpeta de compilación propia (`VFRAME_DIST_DIR`) para no chocar con el editor abierto.
- **Runtime:** `/api/salud`, comprobación de salud (para las pruebas y, después, para el agente).
- **Integración continua:** `.github/workflows/pruebas.yml` (tipos, tests y punta a punta en cada subida).
- `npm run typecheck` incluye las pruebas.

**Fallo encontrado y arreglado gracias a las pruebas**
- **«Atrás» se perdía en una ventana que aún cargaba.** Con una ventana recién abierta, sin la parte del navegador de su página cargada, «atrás» quitaba la entrada del historial, pero nadie atendía el aviso de cerrar: la ventana se quedaba abierta y el siguiente «atrás» sacaba de la página.
- Arreglo: la página de la ventana avisa cuando ya escucha («lista»). Hasta entonces, cerrar (con ×, Esc o «atrás») la cierra como cancelada.

**Pendiente:** el script de conformidad contra Velneo real, para cuando vuelva la API.

---

## 2026-12-16 — Auditoría de arquitectura: 10 propuestas

Frankie pide priorizar rapidez, seguridad y usabilidad (usuario y desarrollador) y auditar antes de seguir. Propuestas en `claude/AUDITORIA-PROPUESTAS.md`:
1. plan de datos único por página con streaming;
2. plazos, cortacircuitos y errores con diagnóstico;
3. concurrencia optimista campo a campo;
4. reglas de datos por tabla (aislamiento por empresa);
5. endurecer el servidor (cabeceras, límite de intentos de login, auditoría);
6. sesiones duraderas;
7. versión publicada inmutable;
8. auditor de flujos en el editor;
9. e2e y simulador en el repo con integración continua;
10. validación incremental y «Probar conexión».

**Arreglado:** la firma de la caché de la definición no incluía `formularios/`, así que un cambio en un formulario reutilizable no se veía hasta tocar otro fichero.

**Conexión con la instancia de Frankie:** la licencia nueva del vServer no permite el servicio HTTPS. La ruta `/fwk_api` no se sirve (404 sin cuerpo, «La licencia no permite configurar el servicio HTTPS»). Pendiente de licencia.

---

## 2026-12-15 — Asistente de formularios y formulario por pasos

**Decisiones de Frankie:**
- se hacen los dos (asistente del editor y componente de pasos);
- reparto en tablero arrastrando, con propuesta automática;
- guarda solo al finalizar;
- resumen final por defecto;
- los plurales esperan al inspector;
- el asistente se genera una vez y se retoca a mano.

Ficha completa en `claude/ASISTENTE-FORMULARIOS.md`.

**Hecho**
- **`pasos` + `paso`:**
  - indicador de números, barra o lateral;
  - valida cada paso al avanzar; Intro avanza;
  - el paso va en la URL con historial («atrás» vuelve);
  - una URL a un paso posterior lleva al primer paso con errores;
  - pasos condicionales (`incluirSi`, recalculado al escribir; sus campos se desactivan);
  - paso de **resumen** con lo escrito y «Cambiar»;
  - señales «Antes de avanzar» (cancelable), «Al cambiar de paso» y «Al finalizar» (fuera de una ficha);
  - **dentro de una ficha, un solo guardado al finalizar**: la ficha no pinta «Guardar» y, si un campo de otro paso está mal, va a ese paso;
  - accesibilidad: `aria-current`, anuncio del paso y foco en el título;
  - «Activar subcontrol» también va a un paso;
  - un paso puede ser un formulario reutilizable.
- **Layout:** `etiquetas` (arriba | izquierda).
- **Asistente** (`modelo/src/asistente.ts` + `editor/lib/asistente.ts` + `editor/componentes/asistente.tsx`):
  - 5 pasos: qué y dónde, campos, organización, distribución y botones, con vista previa;
  - campos: propuesta de campos y controles por tipo (punteros y estáticas cuando haya inspector);
  - organización: forma (ficha, grupos, pestañas, acordeón o pasos), reparto por tipo o por prefijo, y tablero arrastrable con botones de teclado;
  - distribución: columnas, etiquetas y ancho por la longitud en Velneo;
  - destinos: formulario reutilizable (ids únicos en la app), página nueva (edición, solo alta o solo consulta) o la ficha elegida (sin repetir los campos que ya tiene);
  - se abre desde Formularios, desde Páginas y desde el panel de una ficha;
  - todo es una operación: Ctrl+Z lo deshace.
- **Arreglos:**
  - una imagen de un campo dentro de un formulario reutilizable con tabla daba error;
  - pasos, pestañas, acordeón y pila ocupan toda la fila de la ficha.

**Pruebas:**
- tests: modelo 254 (15 nuevos; generación válida en las 5 formas), editor 54 (4 nuevos), runtime 28;
- e2e en la app: `/pasos/1` (validación, Intro, paso condicional, resumen, atrás, saltar; Finalizar → un PATCH con NAME, PVP y PVP_TPV);
- e2e en el editor: asistente desde Formularios (arrastrar entre pasos, crear y deshacer), desde una ficha y desde Páginas;
- sin errores de consola; regresión de formularios, pestañas, registro, controles y barra.

**Pendiente:**
- plurales y punteros en el asistente (inspector);
- formulario sin tabla (falta un «campo de variable»).

---

## 2026-12-15 — Lote v1, tanda F: formularios reutilizables, subvista, pila y acordeón

**Decisiones de Frankie:** «Dale caña» con las 11 recomendaciones; el asistente, madurarlo antes. Fichas en `claude/FORMULARIOS-REUTILIZABLES.md`; la propuesta del asistente, en `claude/ASISTENTE-FORMULARIOS.md`.

**Hecho**
- **Formulario reutilizable:** `formularios/<id>.json`, una página con `tipo: "formulario"`.
  - Lleva tabla opcional, señales propias y descripción; ruta interna `/_formulario/<id>` (y `/:clave?` si tiene tabla).
  - Solo se abre como objeto o en el lienzo.
  - Si tiene tabla, su contenido se valida como el de una ficha.
- **Expansión** (`formularios.ts`, `expandirPagina`): cada uso (subvista, pestaña, elemento de pila, sección de acordeón) mete el contenido del formulario en la página y suma sus fuentes, variables, manejadores y conexiones. Así todo funciona sin código especial.
  - **Registro:** con tabla dentro de una ficha de esa tabla, mismo registro y un solo «Guardar»; fuera, su propia ficha con la clave del uso; en una ficha de otra tabla, error.
  - **Entradas y señales:** las entradas toman el valor de las fórmulas del uso; las señales propias («Emitir señal») llegan al componente que lo usa.
  - **Límites:** cada formulario, una vez por página. Los nombres repetidos dan un error con la lista.
- **`subvista`, `pila` + `elementoPila`, `acordeon` + `seccionAcordeon`:**
  - las pestañas también aceptan un formulario;
  - pila y acordeón tienen carga diferida y estado en la URL (`.t`);
  - la pila elige por «Mostrar según» (decidido antes de pedir datos cuando se puede) y, dentro de una ficha, cambia al escribir;
  - el acordeón recuerda por usuario y abre la sección de un campo con error.
- **Comandos:** «Activar subcontrol» (antes «Abrir pestaña») para pestañas, pila y acordeón; «Emitir señal del formulario».
- **Datos:** cualquier fórmula dentro de una ficha pide sus `#CAMPO`; antes, una etiqueta y valor no los pedía.
- **Ficha sin campos:** una ficha sin campos editables no enseña «Guardar».
- **Editor:**
  - sección «Formularios reutilizables» (crear con tabla, usos, borrar);
  - panel del formulario: tabla, descripción, señales, «¿Quién lo usa?», convertir página ↔ formulario;
  - panel del uso: formulario, entradas, abrir y **desvincular**;
  - las señales propias salen en los eventos;
  - el elemento de pila elegido se ve en el lienzo;
  - ids libres entre los formularios relacionados (`idsReservados`).
- **Ficheros:** el almacén del editor y el runtime leen y escriben `formularios/`.

**Pruebas:**
- tests: modelo 239 (11 nuevos), runtime 28, editor 50;
- e2e de la app y del editor (ver §9 de la ficha), sin errores de consola;
- siguen pasando los e2e de pestañas, registro, controles, cuadro de mando y barra de acciones.

**Pendiente:**
- asistente (preguntas abiertas);
- usar el mismo formulario dos veces en una página;
- **[VALIDAR]** con Velneo real: mismo registro y un «Guardar» con campos de un formulario.

---

## 2026-12-15 — Lote v1, tanda E (cierre): barra de acciones y panel de filtros

**Decisión de Frankie:** «OK» a la propuesta en bloque (sin parada). Ficha en `claude/COMPONENTES-LOTE-V1.md` §2 sexies.

**Hecho — barra de acciones (`barraAcciones`)**
- Solo admite botones y espaciadores: un espaciador expandible separa izquierda y derecha; uno fijo hace grupos. Nace con «Nuevo · ⟷ · Exportar».
- Props: `fijar` (no, arriba, abajo: sticky), `rejilla` (selección), `titulo`, `estilo` (plana, caja), `tamano`.
- **Lo que no cabe va a «⋯ Más»:** primero los de prioridad baja y luego los normales, de derecha a izquierda; los de prioridad alta no se esconden. Por debajo de 480 px solo quedan los de prioridad alta. Se mide en el navegador con ResizeObserver; el menú se cierra con Esc, al pulsar fuera o al elegir.
- **Selección:** enlazada a una rejilla, enseña «N seleccionadas · Quitar selección» (y la rejilla deja de enseñar su aviso). Los botones con `seleccion` = `una` o `alMenosUna` se desactivan si no se cumple, con el motivo en la ayuda. Las claves llegan al manejador en la variable de selección de la rejilla. Rejilla y barra se hablan por un bus en el navegador (`busSeleccion`), solo con claves.
- **Botón** (sirve en cualquier sitio): `icono`, `soloIcono`, `seleccion`, `prioridad` y `atajo` (Ctrl+S, Alt+N, Supr, F2, Mayús+Supr…; Ctrl vale también con ⌘). El atajo funciona mientras el botón se ve y está activo; dentro de un campo, solo con Ctrl, Alt o una tecla de función. Se enseña en la ayuda («Supr») y en `aria-keyshortcuts`.
- **Validador:** la rejilla enlazada existe y deja elegir filas (y tiene variable de selección); atajos válidos y sin repetir en la barra; aviso si un botón pide filas fuera de una barra enlazada. El espaciador expandible ya no avisa dentro de una barra.

**Hecho — panel de filtros (`filtros`)**
- **Cada filtro** (`FiltroPanel`): `id`, `titulo`, `aplicaA` (fuente → campo; el campo puede llamarse distinto en cada fuente), `control` (según el campo, texto, rango, fechas, sí/no u opciones), `defecto`, `comparacion` (fechas: periodo anterior, mismo del año pasado o ninguna), `atajos` y, para opciones, el origen como el combo (lista, tabla estática, maestro o búsqueda).
- **Fechas:** atajos hoy, ayer, esta semana, este mes, el mes pasado, este trimestre, este año, el año pasado, últimos 30 y 90 días, o «Entre fechas…». En fecha-hora, un día va de 00:00 a 23:59:59.999.
- **Periodo anterior:** el inmediatamente anterior de la misma forma (mes → mes anterior completo, trimestre → trimestre anterior, rango a mano → los mismos días justo antes) o el mismo del año pasado (29 de febrero → 28). El panel enseña «Comparando con 1/11/2026 – 30/11/2026».
- **Indicador:** nueva comparación «El periodo anterior (panel de filtros)». Con origen total o agregado de una fuente, vuelve a leerla con el periodo anterior; con fórmula, tabla o proceso, `filtros.x.desde` y `.hasta` pasan a ser los del periodo anterior. Una suma sin registros vale 0.
- **Fórmulas:** nueva raíz `filtros.<id>.valor | desde | hasta | anteriorDesde | anteriorHasta | activo | texto` (el validador comprueba el id y la propiedad). Sirve para pasar el periodo a procesos y búsquedas de Velneo, que no admiten filtros.
- **Dónde se aplica:** a las listas afectadas (rejillas, tarjetas), a los gráficos y a los indicadores (que leen la fuente entera con los mismos filtros: `DatosFuente.extra`) y a la exportación de la rejilla. La tendencia del indicador no se recorta por su propio campo de fecha.
- **URL:** `<panel>.<filtro>`, `.d`, `.h` (y `.t`, solo el texto que se ve de un maestro). Sin parámetro vale el defecto; `*` = todos. Al cambiar, las fuentes afectadas vuelven a la página 1.
- **Seguridad:** del navegador solo cuentan los filtros declarados de los paneles que el rol ve; el campo lo pone la definición, el valor se convierte al tipo del campo de cada fuente y se suma a los filtros fijos. Probado: `pf.PVP=30` o `pf.otro.d=1` no filtran.
- **Interfaz:** barra horizontal o panel lateral plegable; al momento (texto y números al dejar de escribir) o con «Aplicar»; chips con ✕ y «Limpiar»; en el móvil, un botón «Filtros (n)». El maestro usa el combo con búsqueda en el servidor. Señal «Al cambiar los filtros».
- **Validador:** ids únicos, al menos una fuente, fuentes de lista (una búsqueda o un registro dan error, con la alternativa), campos que existen y se pueden filtrar, tipos compatibles entre fuentes, defecto válido, origen de las opciones completo; un indicador que compara con el periodo anterior necesita un panel.
- **Editor:** editor de filtros (título, id, «afecta a» con un campo por fuente, control, defecto, comparación y opciones); iconos.

**Pruebas**
- modelo: 228 tests (8 nuevos: atajos y periodos, panel con varias fuentes y tipos, URL no declarada, validadores); runtime 28; editor 50.
- e2e del cuadro de mando: defecto «este mes» con comparación; familia (lista), rango de fechas a mano con su periodo anterior, chips, «Limpiar», maestro con búsqueda («poll» → POLLO1, POLLO2), texto, parámetros no declarados ignorados; indicadores con su variación; señal al cambiar.
- e2e de la barra: botones desactivados sin filas, «una» frente a «al menos una», F2, Supr con confirmación, Alt+N, «Quitar selección» desde la barra; a 760 px «Imprimir» pasa a «Más» y funciona desde el menú; a 400 px solo queda «Nuevo». Sin errores de consola.
- Siguen pasando los e2e de tarjetas, gráficos, líneas y controles.

**[VALIDAR] con Velneo real:** `between` con fechas y fecha-hora en el formato de la API con tablas grandes; el coste de releer una fuente con el periodo anterior (con volumen, mejor un proceso que devuelva los dos valores).

**Pendiente:** guardar combinaciones de filtros del cuadro de mando como «Mis vistas».

---

## 2026-12-15 — Lote v1, tanda E: gráficos, indicadores (KPI) y tarjetas

**Decisiones de Frankie:**
- **Tarjetas:** desde cero o predefinidas, con todas las plantillas útiles para un ERP.
- **Indicador:** todas las fuentes reales y útiles.
- **Gráficos:** ECharts; siempre entregan un JSON con la forma que pide cada tipo; muchos tipos; nivel «A+ o S».

Ficha en `claude/COMPONENTES-LOTE-V1.md` §2 quinquies.

**Hecho — gráficos** (commit 53d83ee)
- **modelo** (`graficos.ts`): 13 contratos JSON (categorías, partes, jerarquía, puntos, radar, indicador, matriz, calendario, flujo, cajas, velas, tareas, libre) con ejemplo cada uno; 31 tipos; `validarDatosGrafico` dice qué forma se esperaba; agregación (suma, media, cuenta, cuenta distinta, mínimo, máximo) y agrupación de fechas (día, semana, mes, trimestre, año).
- **componente `grafico`:** datos de una fuente (agregados en el servidor), de un proceso, de un JSON o de una fórmula; opciones extra de ECharts; señal «Al pulsar un punto» con #CATEGORIA, #SERIE y #VALOR.
- **runtime:** ECharts 6 cargado bajo demanda, en español, que se ajusta al tamaño; en desarrollo, un JSON mal formado enseña la forma esperada.
- **editor:** galería de tipos con buscador, editor de series y editor de JSON que lo comprueba al escribir, con botón «ejemplo».

**Hecho — indicador (KPI)**
- **El valor y la comparación** salen de cualquiera de estos orígenes:
  - una fórmula;
  - el total de registros de una fuente;
  - una suma, media, cuenta… de una fuente;
  - una tabla con filtros (sin fuente en la página);
  - un campo de un registro;
  - un proceso (variable de salida).
- **Se pinta:**
  - el valor con su formato y unidad;
  - la variación en %, en diferencia o las dos, en verde o rojo según «más es mejor»;
  - la barra de progreso hacia el objetivo, en verde al cumplirlo;
  - una minigráfica de la tendencia (área o barras, en SVG, sin librería) agrupada por fecha.
- **Al pulsar:** ir a una página o disparar «Al pulsar» (también con el teclado).
- **En el lienzo:** el proceso da un valor de muestra.

**Hecho — tarjetas**
- **15 plantillas** (`PLANTILLAS_TARJETA`): básica, contacto, empleado, producto, documento, tarea u orden de trabajo, incidencia, máquina o activo (GMAO), lote o trazabilidad, evento, indicador por registro, proyecto, archivo, galería y kanban.
  - Cada plantilla tiene unos huecos que se rellenan con fórmulas #CAMPO: título, subtítulo, líneas, valor, etiqueta y su color, fecha, progreso, pie, imagen e icono.
  - En las plantillas con vencimiento, una fecha pasada sale en rojo.
  - El panel enseña solo los huecos de la plantilla elegida.
- **Desde cero:**
  - lo que se pone dentro (etiqueta y valor, imagen, icono, botón…) se repite en cada tarjeta con #CAMPO de su registro;
  - es solo lectura: el validador no deja meter campos, fichas ni listas.
- **En columnas por un campo (kanban):** recuento por columna y orden de columnas elegible.
- **Otras propiedades:**
  - ancho mínimo, con tantas tarjetas por fila como quepan;
  - densidad;
  - paginación de la fuente;
  - al pulsar, ir a una página con parámetros o disparar «Al pulsar una tarjeta» (#CAMPO de la tarjeta).
- **Datos:** `camposUsados` pide a Velneo solo los campos que usan los huecos y los componentes de dentro.
- **Editor:** dentro de una tarjeta desde cero, las fórmulas ven la tabla de sus registros.

**Pruebas**
- modelo: 220 tests; runtime: 28; editor: 50.
- e2e: los 4 orígenes del KPI pintan su valor (el de proceso con el simulador); las 15 plantillas, el kanban y la tarjeta desde cero pintan sus tarjetas; el enlace lleva a `/articulo/1`; las señales de tarjeta y de KPI (pulsado y teclado) notifican; editor con panel por plantilla; sin errores de consola.

**[VALIDAR] con Velneo real**
- Rendimiento de los agregados de tabla y de las minigráficas con tablas grandes: ahora se leen como mucho N páginas. Con volumen, mejor un proceso o una búsqueda que agregue en Velneo.

**Pendiente**
- Barra de acciones y filtros (resto del lote v1).

---

## 2026-12-15 — Lote v1, tanda D: buscador de maestro y líneas de la ficha

**Decisiones de Frankie:**
- **Buscador de maestro:** se busca por código o por nombre; sin altas desde él; resultados en columnas.
- **Líneas:**
  - columnas editables en la propia rejilla;
  - botones en cada fila para editar y borrar sin entrar en la ficha;
  - totales a elegir por columna: suma, valor fijo o lo que tenga sentido.

Ficha en `claude/COMPONENTES-LOTE-V1.md` §2 quater.

**Hecho**
- **modelo:**
  - componentes `buscadorMaestro` (control de campo; código, nombre, columnas, filtros) y `subrejilla` («Líneas (plural)»: tabla, campo de enlace, valor de la cabecera, columnas, orden, máximo, permisos de alta, edición y baja, pregunta al eliminar, valores al añadir; señal «Al cambiar las líneas»);
  - `ColumnaLinea`: editable, total (`suma`, `media`, `cuenta`, `minimo`, `maximo`, `formula`) y `buscarEn` (puntero a un maestro);
  - controles `camposTabla` y `columnasLinea`;
  - validador: dentro de una ficha, tabla, enlace, columnas, columnas no editables, totales no numéricos, fórmula del total, maestro de cada columna, valores al añadir; para el buscador, código y columnas;
  - 4 tests nuevos (209 en total).
- **runtime:**
  - **buscador:** dos consultas, por código (igual si es numérico, «contiene» si es texto) y por nombre («contiene», sin tildes); se juntan sin repetir, primero lo que coincide por código. Lista en columnas con cabecera;
  - `lib/lineas.ts`: carga las líneas de esta cabecera (filtro de enlace), los textos de los punteros (uno por valor distinto) y los totales;
  - acciones `guardarLinea` y `eliminarLinea`:
    - la cabecera se lee en el servidor;
    - una línea que no es de esta cabecera no se toca;
    - del navegador solo cuentan las columnas editables, convertidas a su tipo;
    - el puntero tiene que existir en su maestro;
    - el enlace y los «valores al añadir» los pone el servidor;
    - cada cambio se graba al momento;
  - `LineasCliente`:
    - lápiz o doble clic en una celda: edición en la fila (Intro guarda sin enviar la ficha, Esc cancela);
    - papelera con confirmación en la propia fila; «+ Añadir línea»;
    - buscador en las columnas que son punteros;
    - pie con los totales;
    - tras cada cambio refresca (totales y triggers de Velneo) y dispara «Al cambiar las líneas»;
    - con la cabecera aún sin guardar, avisa;
  - en el lienzo, como mucho 6 líneas de muestra;
  - números hasta sus decimales sin ceros de relleno más allá de 2.
- **editor:**
  - editor de columnas de las líneas (campo, título, editable, total con fórmula, «busca en» con sus campos);
  - iconos; edición en el sitio de la etiqueta del buscador y del título de las líneas.
- **simulador:** altas, modificaciones y bajas reales, con registro de los cuerpos.
- **e2e:**
  - buscador por código «3» → POLLO2 y por nombre «poll» → POLLO1 y POLLO2, con columnas;
  - alta de línea eligiendo el material por código «4» (SUMINSR) y precio «12,5»: el POST lleva el enlace PRV=1 y FAM=LIN; dispara «Al cambiar las líneas»;
  - con dos líneas, la cuenta da 2 y la suma 20; tras modificar a 20 (PATCH solo con PVP), la suma da 27,50; el total por fórmula da el PVP de la cabecera, 100;
  - doble clic pone el foco en la celda; Esc cancela; «abc» da «Precio: no es un número»;
  - un material demasiado largo para el campo se rechaza («máximo 4 caracteres»);
  - eliminar con confirmación en la fila;
  - en el editor, las propiedades y columnas de las líneas y del buscador;
  - siguen en verde las pruebas de controles, pestañas, objetos y registro.

**[VALIDAR] con Velneo real:**
- leer líneas por el campo de enlace en tablas grandes (índice);
- texto de los punteros (¿admite la API campos del maestro en la misma consulta, `PRV.NAME`?, para ahorrar consultas).

**Siguiente:** tanda E, con parada en tarjetas, kpi y gráfico.

---

## 2026-12-15 — Lote v1, tanda C: combo, opciones e interruptor

**Decisión de Frankie (combo):** todos los orígenes posibles (antes, en Velneo, solo tablas estáticas) y **una sola opción**. Para elegir varias se usa otro objeto (localizador, lanzador de objetos). Ficha en `claude/COMPONENTES-LOTE-V1.md` §2 ter.

**Hecho**
- **modelo:**
  - componentes `combo`, `opciones` (radio o segmentos) e `interruptor` (interruptor o casilla, solo booleanos), todos con señal «Al cambiar»;
  - orígenes de las opciones: tabla estática, lista fija, tabla maestra (campo que se graba, campo que se ve, detalle y filtros fijos con fórmula) y búsqueda (con sus variables). `opciones` no admite búsqueda;
  - `COMPONENTES_CAMPO`: los controles de campo se tratan igual que `campo` (validador, campos que se piden, grabación, árbol, «solo dentro de una ficha»);
  - controles nuevos del panel: `tabla`, `tablaEstatica`, `campo` de una tabla, `valoresCampos` de una tabla y variables de una búsqueda; `MetaProp.soloSi` y `propVisible`, para que una propiedad solo salga cuando aplica;
  - validador: que el origen exista y encaje, valores repetidos, campos de la tabla maestra, variables de la búsqueda e interruptor solo con booleanos;
  - 3 tests nuevos (205 en total).
- **runtime:**
  - `lib/opciones.ts`: opciones en el servidor. Una tabla estática se ofrece solo si el rol tiene acceso. En la tabla maestra, los filtros se evalúan con la ficha; un filtro sin valor no ofrece nada (así no salen todas). Al escribir se busca en Velneo con «contiene» y sin tildes. La búsqueda se filtra por lo escrito;
  - acción `opcionesControl`: del navegador solo llegan lo escrito y los valores de la ficha, filtrados a los campos de su tabla y convertidos a su tipo;
  - **al guardar, lo elegido se comprueba con el mismo origen**: un valor trucado se rechaza;
  - en un campo numérico, 0 es «sin elegir» (puntero vacío);
  - **combo** (patrón combobox de WAI-ARIA):
    - se escribe para filtrar y se busca en el servidor si hay más opciones; se abre hacia arriba si no cabe;
    - «(ninguno)» si se puede dejar vacío;
    - un obligatorio vacío no deja guardar (y abre su pestaña si está en una cerrada);
  - **combos encadenados**: si los filtros usan #CAMPO, al cambiar ese campo se vuelven a pedir las opciones y, si lo elegido ya no está, se vacía;
  - opciones en radio o segmentos; interruptor con texto de sí y de no.
- **editor:**
  - las propiedades del origen salen según el origen elegido;
  - las tablas estáticas se ven con sus elementos;
  - los filtros de una tabla maestra proponen `#CAMPO`;
  - iconos nuevos y edición de la etiqueta en el sitio;
  - **«Añadir» un control de campo lo mete en una ficha** (la de lo elegido o la primera de la página).
- **e2e:**
  - estática con teclado (R);
  - lista filtrando «sum» y disparando «Al cambiar»;
  - maestro dependiente de FAM: con SUM ofrece SUMINSR; al cambiar a VTA se vacía y ofrece POLLO1 y POLLO2;
  - un obligatorio vacío no deja guardar;
  - en el maestro, escribir «pollo» busca;
  - segmentos e interruptor;
  - guardar hace PATCH; un valor trucado se rechaza con «lo elegido no es una de las opciones»;
  - en el editor, las propiedades cambian según el origen y un interruptor añadido va a la ficha;
  - siguen en verde las pruebas de pestañas, objetos y validación.

**[VALIDAR] con Velneo real:**
- `contains` sin tildes sobre el campo que se ve, en tablas grandes;
- ítems de tablas estáticas reales en el esquema.

---

## 2026-12-14 — Pestañas y fichas: siempre el mismo registro; avisos cerrados en el lienzo

**Frankie:**
- Un aviso cerrado en la vista previa desaparecía del lienzo, aunque seguía en el árbol.
- La app trabaja sobre todo con fuentes de tipo registro: si las fichas de las pestañas comparten tabla, es siempre el mismo registro.

**Hecho**
- **Aviso:** en el lienzo se ve siempre. Antes el lienzo leía el «cerrado» que la vista previa guarda en la sesión del navegador, porque comparten origen.
- **Pestañas dentro de una ficha:** nunca difieren la carga, aunque digan lo contrario (runtime y `fuentesDiferidas`, de acuerdo entre sí). Todas se pintan, así que los campos de las pestañas cerradas se validan y se envían con el mismo «Guardar»: un registro, una ficha.
- **Fichas separadas del mismo registro en pestañas distintas:**
  - las pestañas ya vistas se quedan pintadas (ocultas), así que lo escrito y no guardado no se pierde al cambiar de pestaña, aunque la carga sea diferida;
  - al volver, el servidor manda los datos al día: los campos no tocados se actualizan y los escritos se conservan;
  - el validador avisa de que cada ficha guarda lo suyo y propone poner las pestañas dentro de una ficha para tener un solo «Guardar».
- 2 tests nuevos (202 en total).
- **e2e:**
  - aviso cerrado en la vista previa y visible en el lienzo;
  - escribir en la ficha de «Nombre», ir a «Referencia» (carga diferida) y volver conserva lo escrito;
  - las pestañas dentro de una ficha tienen pintados los campos de las dos.

---

## 2026-12-14 — Lote v1, tanda B: pestañas

**Decisión de Frankie:** «vamos con lo pendiente». Se toman los valores propuestos: pestaña en la URL, carga diferida, contador, punto de aviso y desplazamiento en el móvil. Ficha completa en `claude/COMPONENTES-LOTE-V1.md` §2 bis.

**Hecho**
- **modelo:**
  - componentes `pestanas` (solo admite `pestana`, nace con dos, señal `alCambiar`) y `pestana` (título, icono, contador, punto de aviso);
  - **cambio general en la declaración de componentes:** `hijosPermitidos`, `padresPermitidos`, `hijosIniciales` y `motivoNoContiene`, que usan el validador y el editor;
  - `pestanas.ts`: `pestanasActivas` (la abierta de cada una, según la URL, los roles y «visible si») y `fuentesDiferidas`. Esta dice qué fuentes no pedir y de cuáles basta el total; también detecta `fuentes.x` dentro de las fórmulas, cosa que antes no se miraba. `fuentesNoCargadas` pasa a usarla;
  - comando «Abrir pestaña» (`abrirPestana`), con validación;
  - `prop.control` con `tipos` y `propPadre` (el editor filtra);
  - 5 tests nuevos (200 en total).
- **runtime:**
  - la pestaña abierta se calcula **una vez** y la usan la carga de datos y el dibujo;
  - `cargarFuentes` admite «solo total»: una fila y solo la clave;
  - `PestanasCliente`: tabs WAI-ARIA con foco itinerante, carga con transición (marca de cargando), estilos subrayado, caja y píldora, contador, punto de aviso, pestañas desplazables en el móvil y «mismo alto»;
  - **validación del navegador:** el punto sale tras el primer intento de guardar. Si el campo inválido está en una pestaña cerrada, se abre esa pestaña;
  - puente del lienzo: mide los botones de pestaña y abre la pestaña que le pide el editor sin recargar.
- **editor:**
  - clic en el botón de una pestaña en el lienzo, o elegir algo de dentro (lienzo o árbol), la abre; el botón de la elegida se marca;
  - «Añadir» con unas pestañas elegidas mete el componente en su primera pestaña; en general, el destino sube hasta un sitio donde quepa;
  - el árbol muestra el título de cada pestaña y grupo; iconos nuevos.
- **e2e** (registro de peticiones del simulador):
  - al cargar se pide la lista de «Todos» entera, de «Caros» solo `limit=1` (su contador), y la pestaña de otro rol no se pide nunca;
  - al cambiar a «Caros», la URL lleva `?t.t=carosT`, se pide su lista y de «Todos» solo el total; se dispara «Al cambiar de pestaña»;
  - «atrás» vuelve a «Todos»; el teclado funciona en las pestañas sin carga diferida; «Abrir pestaña» desde un botón;
  - un enlace a una pestaña sin permiso abre la primera;
  - una ficha con pestañas: al guardar con un obligatorio vacío en «Precio», se abre «Precio» con punto y foco en el campo; al corregirlo, el punto desaparece;
  - en el lienzo: abrir una pestaña con un clic, abrirla desde el árbol, añadir dentro y unas pestañas nuevas con dos pestañas;
  - las pruebas de objetos y del inspector siguen en verde.

**[VALIDAR] con Velneo real:** el total con `limit=1` en tablas sin índice de recorrido.

**Siguiente:** tanda C (interruptor, opciones y combo, con parada en el combo).

---

## 2026-12-14 — Editor: más alto para el lienzo, inspector con árbol en modo foco, insertar que no se pierde

**Pedido de Frankie** (con captura de su app): al insertar dentro de una sección, el menú se pierde por debajo; falta alto para el lienzo; en foco, las propiedades no se pueden cerrar; y hace falta el árbol de la página a la derecha para elegir sin pasar por el lienzo.

**Hecho**
- **Problemas** ya no ocupan una franja abajo. Están en el botón de estado de la barra superior («Sin errores · 5 avisos»), que despliega la lista. Se abre solo si aparecen errores nuevos y se cierra con Esc o con un clic fuera.
- **El aviso de formato migrado** se puede ocultar con su ×.
- **Inspector en modo foco**, en su propia columna, sin tapar el lienzo:
  - arriba, el árbol de la página: clic para elegir; al pasar el ratón, se resalta en el lienzo; lo elegido en el lienzo se ve en el árbol;
  - abajo, las propiedades;
  - separador que se arrastra para repartir el alto;
  - el árbol se puede ocultar;
  - el inspector se pliega a una tira de 40 px. Su estado se recuerda en el navegador.
- **Insertar rápido** («+» o /) flota sobre todo el editor y no lo recorta el lienzo. Se abre debajo del elemento o, si no cabe, encima, y nunca se sale de la pantalla. Si lo elegido no se ve, primero desplaza el lienzo hasta él. Se cierra al desplazar o con un clic fuera.
- e2e: problemas desplegables; foco con inspector y árbol; elegir desde el árbol; plegar (el lienzo gana 300 px de ancho); insertar en una ventana de 560 px de alto, que cabe y añade el componente. El modo normal no cambia.

---

## 2026-12-14 — Objetos y ventanas: manejadores de objeto, ventanas, paneles, procesos y búsquedas

**Decisión de Frankie:** tratar las ventanas como en Velneo, con **manejadores de objeto** (Set / Get de variables, añadir fichas, disparar), «multiplicado por mil». Se marcan las variables de la página (entrada / salida / obligatoria), los dos niveles (Velneo y «Abrir objeto» en un paso) y, en la primera entrega, ventanas completas, panel lateral con «emitir», procesos y búsquedas y «¿Quién usa este objeto?». Diseño en `claude/OBJETOS-Y-VENTANAS.md`.

**Hecho**
- **modelo:**
  - las variables de página se marcan como `entrada`, `salida` y `obligatoria`: son su **interfaz como objeto**;
  - señal de página nueva `antesDeCerrar` (cancelable con «Cancelar»);
  - comandos de nivel Velneo: Crear manejador de objeto, Set / Get variable local de objeto, Añadir ficha / lista al objeto, Disparar objeto (con variable de OK) y Cerrar objeto;
  - comando VFRAME «Abrir objeto» con entradas, salidas y las ramas «Si acepta», «Si cancela» y «Al recibir»;
  - dentro de la página abierta: Aceptar, Cancelar la ventana y Emitir;
  - modos `ventana` (modal, espera), `panel` (al lado, espera) y `vista` (al lado, no espera). Los procesos devuelven sus variables más `RETORNO`; las búsquedas, `REGISTROS` y `TOTAL`;
  - controles nuevos: `busqueda`, `entradasObjeto`, `salidasObjeto`, `manejadorObjeto` y `variableObjeto`. `propAplica` decide qué propiedades cuentan según el tipo de objeto;
  - `interfazObjeto`, `usosDeObjeto` y `operacionesRenombrarVariable`. Esta última renombra una variable en su declaración, fórmulas, fuentes, manejadores y **en las páginas que la abren**;
  - el validador comprueba las entradas y salidas contra la interfaz, las entradas obligatorias, que el manejador de objeto exista y que no se añadan fichas a un proceso;
  - 14 tests nuevos (195 en total).
- **runtime:**
  - **las entradas no viajan en la URL.** Quien abre la página las manda al servidor (`prepararObjeto`), que comprueba la sesión y el rol de la página destino, convierte cada entrada a su tipo, descarta lo que no está declarado como entrada y devuelve un token. El token es de ese usuario y esa página, caduca a los 30 minutos y se guarda en memoria con un máximo de 500;
  - la página abierta pone sus entradas en las variables **antes de pintar**, así que valen en sus fuentes y fórmulas del servidor. En el lienzo valen su valor inicial;
  - `HostVentanas`: todas las ventanas las aloja la ventana superior, de modo que una ventana abierta desde otra se apila encima. Son `<dialog>`: modal para ventana y no modal para panel y vista;
    - cuatro tamaños; en móvil, pantalla completa;
    - el «atrás» del navegador, el × y Esc **intentan cerrar**: pasan por «Antes de cerrar» y, si este cancela, la ventana sigue;
    - mensajes `postMessage` solo del mismo origen, comprobando quién envía cada uno;
  - `comandoServidor` admite procesos y búsquedas como objeto. Las variables se filtran contra el esquema y `FWK_USUARIO` lo sigue poniendo el servidor;
  - «Set variable de objeto» sobre una vista abierta cambia su entrada en el servidor y la repinta.
- **editor:**
  - fichas Entrada / Obligatoria / Salida en las variables de la página;
  - renombrar una variable con doble clic: cambia en todas partes;
  - grupo «Como objeto» en el panel de la página: qué recibe, qué devuelve y **¿Quién usa esta página?**, con lo que da y recoge cada sitio y un salto al manejador;
  - en «Abrir objeto», las entradas y salidas salen de la interfaz del objeto, con su tipo y las obligatorias marcadas. Un botón crea la variable local de una salida con su tipo;
  - Set / Get eligen entre las entradas y salidas del objeto del manejador elegido.
- **e2e:**
  - ventana modal: recibe `FILTRO`; «Aceptar» devuelve `ELEGIDO`, se cierra y se ejecuta «Si acepta»;
  - × y «atrás» cancelan sin salir de la página;
  - el panel emite dos veces sin cerrarse y la página de debajo sigue usable;
  - «Antes de cerrar» impide cerrar con ×, Esc y «atrás»;
  - proceso como objeto (`FWK_PRUEBA`) y búsqueda (`EXS_ALT`, TOTAL);
  - nivel Velneo: Crear, Set, Disparar con OK y Get;
  - un token falso o ajeno se ignora: la página se abre sin entradas;
  - en el editor: fichas, «¿Quién usa?», renombrado en cascada y controles de entradas y salidas.

**Decisiones**
- Las entradas van al servidor y no en la URL: no quedan datos en el historial ni en los registros de acceso, y el servidor puede usarlas en las fuentes.
- La ventana es la misma página de la app en un iframe del mismo origen, sin el marco. No hay una segunda forma de pintar páginas.
- «Abrir objeto» con un proceso o una búsqueda no va a la ventana: es una llamada al servidor con la misma forma de entradas y salidas.

**[VALIDAR] con Velneo real**
- Búsqueda como objeto contra una búsqueda real con variables vacías (ahora no se envían).
- `RETORNO` de un proceso real.

**Siguiente**
- Componente pestañas (pestaña en la URL; carga diferida, contador, punto de aviso, desplazamiento en móvil).
- Tandas C–F de componentes con sus paradas.

---

## 2026-12-14 — Lote v1, tanda A: grupo, espaciador, aviso, etiqueta y valor, icono, imagen

**Decisión de Frankie:** la tanda A tal como se propuso en `COMPONENTES-LOTE-V1.md` §2.

**Hecho**
- **modelo:**
  - declaraciones de `grupo`, `espaciador`, `aviso` (señal `alPulsarAccion`), `etiquetaValor`, `icono` e `imagen`;
  - control nuevo `prop.icono`: catálogo Lucide en kebab-case, validado;
  - validador:
    - el espaciador avisa en una rejilla o en un libre, y si es expandible fuera de un layout;
    - la imagen de un campo tiene que estar dentro de una ficha y el campo ha de ser imagen u objeto;
    - el recurso necesita una ruta segura dentro de `recursos/`;
    - el aviso con acción y sin manejador avisa.
  - 5 tests nuevos (181 en total).
- **runtime:**
  - dibujo de los seis componentes;
  - `IconoVf`: icono por nombre, pintado en el servidor, así que el navegador no descarga el catálogo. **Dependencia nueva `lucide-react`**, la misma del editor;
  - `TandaA.tsx`: grupo plegable que **recuerda por usuario** (acción `guardarPreferenciaGrupo`: comprueba en el servidor la sesión, que el grupo exista y sea plegable, y el rol), aviso cerrable (por sesión) con botón de acción, botón de copiar e imagen ampliable (`<dialog>`);
  - ruta `/api/recurso/...`: solo imágenes de `recursos/`, sin salir de la carpeta ni por enlaces simbólicos, con CSP `sandbox` (un SVG no ejecuta nada) y `nosniff`;
  - **`fuentes.x` en las fórmulas**, que estaba reservado y vacío: de una lista o búsqueda, `total` y `hayMas`; de un registro, sus campos. Sirve para títulos como `'Pedidos (' + fuentes.ped.total + ')'`;
  - el espaciador expandible estira su celda; los layouts pasan a sus hijos en qué tipo de layout están;
  - en una ficha, el grupo y el aviso ocupan la fila entera.
- **editor:**
  - **selector de icono** con buscador que entiende español («camión» → truck) y carga el catálogo solo al abrirlo;
  - iconos de los componentes nuevos;
  - edición en el sitio del título del grupo, el texto del aviso y la etiqueta de la etiqueta con valor.
- **e2e en el lienzo real:**
  - aparecen los seis componentes y no hay errores en la consola;
  - el botón va en la cabecera del grupo plegable y el espaciador empuja el botón a la derecha;
  - el logo SVG carga desde `recursos/`;
  - se edita el título del grupo en el sitio y se cambia un icono buscando «camion»;
  - con datos vacíos, el aviso dice «Hay 0 artículos» y el total pasa a 0;
  - en la ficha, la foto vacía sale en círculo y el precio se ve como «79,19 €» con botón de copiar.

**Siguiente:** parada en `pestanas` y `modal` (preguntas en `COMPONENTES-LOTE-V1.md` §3).

## 2026-12-14 — Lienzo real: el runtime en modo diseño + capa de edición

**Problema (Frankie):** el visor era muy pequeño y el diseño no se correspondía con la vista previa. El lienzo pintaba su propia copia esquemática de cada componente, y esa copia se separaba de lo que pinta el runtime (por ejemplo, la ficha a 2 columnas).

**Decisiones de Frankie**
- El lienzo es la app de verdad: el runtime en un iframe, en modo diseño, con la capa de edición del editor encima.
- Datos de muestra por defecto, con la opción de ver los reales.
- Extras: guías y medidas, edición en el sitio, foco y navegación, estados de la página, y más mejoras para un ERP moderno.

**Hecho**
- **runtime:**
  - `lib/diseno.ts`: borradores en memoria por token (aleatorio de 128 bits, caduca a las 2 h sin uso, máximo 50). Solo existe en desarrollo o con `VFRAME_DISENO=1`. Con `VFRAME_DISENO_SECRETO` hace falta esa cabecera. El borrador tiene que ser de la app abierta.
  - `POST /api/diseno`: recibe el borrador (límite de 4 MB).
  - `/vf-diseno/<token>/<página>`: pinta el borrador con el mismo `Renderizar`, sin eventos ni login. Admite `rol`, `datos` (`muestra`, `reales` (solo en desarrollo), `vacio`, `error`), `ocultos` y `p.<parámetro>` (por defecto 1).
  - `lib/muestra.ts`: un cliente con la forma del de Velneo que se inventa los registros a partir del esquema (tipo, longitud, decimales). Fuentes, filtros, búsquedas, rejillas y fichas funcionan sin cambios y sin datos de negocio.
  - `PuenteDiseno`: manda al editor las medidas de `data-nodo`, `data-celda` y `th[data-col]`, los estilos de letra, los ocultos y el alto, solo al origen del editor. Escucha «refrescar» (`router.refresh()`, sin recargar). La página no responde al ratón ni al teclado.
  - `Renderizar`: con `ocultos`, lo oculto por «visible si» se pinta rayado. `Marco` pasa a su propio componente.
- **editor:**
  - acción `enviarBorrador`, de servidor a servidor, así que el secreto no llega al navegador;
  - `lienzo.tsx` reescrito: iframe escalado más una capa que dibuja a partir de las medidas;
  - el arrastre con el puntero usa refs síncronas (los eventos llegan más rápido que los repintados) y `preventDefault`: sin selección de texto ni arrastre nativo, que cortaban el gesto con un `pointercancel`.
- **Lo que hay en el lienzo:**
  - lo de antes: selección múltiple, alinear, repartir, igualar, cuadrícula, orden de tabulación, columnas de la rejilla de datos y asistente de campos;
  - además: **guías inteligentes** al mover en un libre (bordes y centros de los hermanos y del contenedor, imán de 6 px);
  - **medidas con Alt** respecto al componente señalado;
  - **edición en el sitio** con doble clic o Intro (texto, botón, título de sección, etiqueta de campo), con su tipo de letra;
  - **insertar rápido** con «/», «+» o el botón de la barra flotante;
  - **barra flotante** junto a lo seleccionado (contenedor, insertar, duplicar, borrar) y **selección por recuadro**;
  - **ancho de pantalla libre** arrastrando el borde, además de los tres anchos fijos;
  - **zoom** con Ctrl+rueda alrededor del puntero, Ctrl+0, Ctrl+1 y Ctrl ±; «ajustar» no baja del 80 %;
  - **desplazar** con Espacio o el botón central, **reglas** con lo seleccionado marcado y **modo foco** (F);
  - **ver como un rol**, **datos de muestra, reales, vacíos o con error**, **parámetros de la ruta**, **ver lo oculto**;
  - **rayos X** de la estructura y **problemas del validador** sobre cada componente.
- **Pruebas:** runtime 25 (3 nuevas de datos de muestra), modelo 176, editor 50. e2e del lienzo real sin errores de consola: seleccionar, reordenar, guías en el libre (b3 alineado con b1), editar en el sitio, insertar rápido, paleta en el libre, datos vacíos, rayos X, deshacer, columnas (añadir PRV, mover PVP), recuadro, medir con Alt, asa de ancho y asistente de campos en la ficha.

**Deuda:**
- datos reales en el lienzo solo en desarrollo (en la nube, con la sesión del desarrollador, cuando exista el agente);
- borradores en memoria de un proceso (con el agente, en su almacén).

## 2026-12-13 — Lienzo de diseño, tanda 3: barra de maquetación, orden de tabulación, columnas y asistente de campos

**Decisiones de Frankie**
- Las columnas de la rejilla de datos se editan arrastrando en el lienzo, y el asistente de campos entra en esta tanda.
- Los contenedores de formularios se llaman como en el catálogo: `pestanas`/`pestana`, `pila`, `acordeon` (la caja de formularios de Velneo) y `subvista` para incrustar uno.

**Hecho**
- **editor · `lib/lienzo.ts`** (9 tests nuevos, 50 en el editor):
  - `operacionesAlinear` (con la referencia), `operacionesRepartir`, `operacionesIgualar` (en una rejilla, el ancho son columnas) y `ajustar` (cuadrícula);
  - `operacionOrdenTab` y `operacionesOrdenarPorPosicion`;
  - columnas de la rejilla de datos: `operacionAnadirColumnas` (sin repetir), `operacionMoverColumna`, `operacionQuitarColumna` y `operacionAnchoColumna`;
  - `operacionesSoltarCampos` (asistente): varios campos fuera de una rejilla → layout rejilla de 2 columnas; los que ya están en la ficha no se repiten.
- **editor · lienzo:**
  - **selección múltiple** con Ctrl o Mayús + clic; la última es la **referencia**, y Ctrl+clic en una marcada la cambia;
  - **barra de maquetación**: alinear (6), repartir (h y v), igualar ancho, alto y tamaño, cuadrícula de 10 px (al soltar, en las asas y dibujada en los libres) y mostrar dimensiones;
  - **flechas** en un libre: 1 px; Mayús, 10 px. En un libre, arrastrar uno de los seleccionados mueve a todos. Supr borra todos;
  - **orden de tabulación**: números en los controles; en un libre se pulsan en orden; en los demás layouts el orden es el visual (se avisa); «Ordenar por posición»;
  - **rejilla de datos**: soltar campos de su tabla añade columnas con guía; arrastrar una cabecera la reordena; con la rejilla seleccionada, × quita y el asa fija el ancho por defecto;
  - **árbol de Velneo**: Ctrl+clic y Mayús+clic marcan varios campos, que se arrastran juntos con un letrero «N campos».
- **Decisión técnica:** sin propiedad nueva para el orden de tabulación. En web, tabulación = orden del documento = orden de apilado en el móvil, y `tabindex > 0` es un antipatrón de accesibilidad. Por eso el orden en un libre es el orden de sus hijos.
- **e2e:** alinear, repartir, igualar, flechas, dimensiones, orden de tabulación, columnas (añadir, repetido, reordenar, quitar, ancho) y asistente con Mayús+clic, con un campo repetido. Sin errores de consola.

**Siguiente:** tanda 4, retoques por pantalla.

## 2026-12-13 — Lienzo de diseño, tanda 2: arrastrar y soltar

**Hecho**
- **editor · `lib/lienzo.ts`** (lógica pura, 5 tests):
  - `indiceDeCaida` y `lineaDeCaida`: dónde cae algo según el tipo de layout, y la guía que se pinta;
  - `puedeCaer`: solo en contenedores, un campo solo dentro de una ficha, y nada dentro de sí mismo;
  - `operacionMover`: corrige el índice si se mueve dentro del mismo padre;
  - `operacionesEnvolver`, `operacionesQuitarLayout` y `operacionPegar` (renombra los ids que choquen).
- **editor · lienzo:**
  - mover y reordenar arrastrando, con una guía azul de dónde va a caer y el contenedor marcado (en rojo, con el motivo, si no se puede);
  - en un layout libre, la caída es la posición X/Y, respetando dónde se agarró la caja;
  - **paleta** de componentes por categoría: se arrastra al lienzo o, con un clic, se añade en lo seleccionado;
  - **campos de Velneo** arrastrados desde la pestaña «Velneo» a una ficha: crea el control del campo; si el campo es de otra tabla, avisa y no lo pone;
  - **asas** de ancho y alto en lo seleccionado: px fijos, o columnas que ocupa si está en una rejilla;
  - **Envolver en…** (horizontal, vertical, rejilla, flujo) y **Quitar layout**: el tamaño y la posición pasan al layout, y al quitarlo se limpian;
  - **copiar, pegar y duplicar** (Ctrl+C, Ctrl+V, Ctrl+D, y botones); si lo seleccionado es lo copiado, la copia va detrás;
  - todo son operaciones normales, así que Ctrl+Z las deshace.
- **e2e:** reordenar, soltar desde la paleta, rechazo de un campo fuera de la ficha, envolver y quitar, pegar, ancho con el asa, deshacer los 8 pasos, y PRV soltado en la rejilla de la ficha. Sin errores de consola.

**Siguiente:** tanda 3: contenedor libre (alinear, distribuir, rejilla magnética) y orden de tabulación.

## 2026-12-13 — Lienzo de diseño, tanda 1: maquetación y pestaña «Diseño»

**Decisiones de Frankie** (`claude/LIENZO.md` del proyecto)
- Layouts como los de Velneo, más un contenedor libre X/Y.
- Adaptable, con retoques por pantalla.
- Lienzo esquemático: los datos reales, en la vista previa.
- Páginas y formularios reutilizables.

**Hecho**
- **modelo:**
  - `maquetacion.ts`: `estiloLayout`, `clasesLayout`, `estiloCelda`, `Medida` (`auto` | px | `2*`), `Tamano`, `Posicion` y `CSS_MAQUETACION`, con *container queries* para pasar a una columna en ≤ 640 px;
  - componente **`layout`** (vertical, horizontal, rejilla, flujo, libre; columnas, alineaciones, espaciado, margen, una columna en el móvil, alto en libre);
  - propiedades comunes `tamano` y `posicion`;
  - el validador avisa de tamaño fuera de un layout, posición fuera de uno libre y columnas fuera de una rejilla;
  - 5 tests nuevos (176 en total).
- **runtime:**
  - `Layout` pinta cada hijo en una celda con su tamaño, y una celda vacía (control oculto) no ocupa sitio;
  - la página va en `.vf-pagina` (el contenedor de las *container queries*);
  - un layout dentro de una ficha ocupa todo el ancho.
- **editor:**
  - pestaña central **Diseño** (`componentes/lienzo.tsx`): cajas esquemáticas con la misma maquetación que la app;
  - escritorio (1280), tablet (820) y móvil (390), con el zoom ajustado al ancho o a mano;
  - migas de lo seleccionado y selección sincronizada con el árbol y el panel;
  - en el panel, grupo **«En el layout»**: ancho y alto (automático, fijo, proporcional), columnas que ocupa y X/Y en libre.
- **e2e** (app de pruebas con un layout horizontal de botones y la ficha en una rejilla de 2 columnas):
  - el lienzo y la app real pintan la misma estructura;
  - en el móvil pasa a una columna, tanto en el lienzo como en la app (390 px);
  - cambiar a proporcional desde el panel y deshacer funcionan.

**Siguiente:** tanda 2, arrastrar y soltar.

## 2026-12-13 — Personalización de rejillas, tanda C: aspecto, totales, resaltado y exportar (tema cerrado)

**Hecho**
- **modelo:** las preferencias y las vistas comparten la «presentación».
  - **Campos nuevos:** `titulos`, `formatos` (decimales; fecha corta, larga o ISO), `ajustar`, `totales`, `densidad`, `porPagina` (5–500), `fijas` (0–5) y `resaltados` (como mucho 10 reglas: campo, operador, valor, color).
  - **Funciones:** `cumpleResaltado`, `sinPresentacion`, `puedeExportar`.
  - **Props:** `exportar` (por defecto sí) y `rolesExportan`.
  - 4 tests nuevos (171 en total).
- **runtime:**
  - panel con pestañas: Columnas (⚙ por columna: título, decimales o formato de fecha, total al pie, ajustar texto), Aspecto (densidad, filas por página, columnas fijas) y Resaltar filas;
  - total al pie **de la página**, rotulado así;
  - columnas fijas con `position: sticky` y desplazamientos medidos en el navegador;
  - el servidor evalúa el resaltado y pide el dato de la regla aunque la columna no se vea, si está permitido.
- **Exportar** (`/api/exportar`):
  - CSV con BOM, `;` y coma decimal;
  - exporta lo que ve el usuario: columnas (sin objetos), vista activa, filtros, orden y permisos, recalculado en el servidor;
  - de 500 en 500 hasta 10.000 filas, y avisa si se corta;
  - sin dependencias nuevas.
- **e2e:**
  - 2 decimales y total 170,00;
  - título «Artículo»;
  - compacta, 10 por página (`limit=10`) y 2 columnas fijas;
  - Precio > 50 en rojo;
  - exportar con un filtro de cabecera solo da las 2 filas filtradas;
  - todo se mantiene al recargar.
  - Las pruebas de las tandas A y B, la búsqueda y las vistas siguen pasando.

## 2026-12-13 — Personalización de rejillas, tanda B: «Mis vistas» y filtro desde la cabecera

**Hecho**
- **«Mis vistas»:**
  - **Qué guarda:** una vista = columnas + consulta de la rejilla (filtros, búsqueda rápida, orden, pestaña, variables de búsqueda), sin la página.
  - **Acciones:** guardar como nueva, aplicar, actualizar con lo actual, renombrar, eliminar, usar por defecto, compartir y dejar de compartir.
  - **Vista por defecto:** al abrir la página sin nada de la rejilla en la URL, el servidor redirige a su consulta. «Original» (`<nodo>.mv=-`) vuelve a la del desarrollador sin filtros.
  - **Vistas compartidas:**
    - viven en el almacén bajo un usuario técnico;
    - las publica quien tiene `rolesCompartenVistas`, solo para roles de la app;
    - al aplicarlas, columnas y consulta se limpian contra los permisos de quien las abre.
- **Filtro desde la cabecera:**
  - embudo en cada columna, con un popover fijo que no se recorta con el desplazamiento horizontal;
  - en una rejilla personalizable vale para **cualquier columna visible** de tipo filtrable, y lo mismo para ordenar;
  - el servidor lo vuelve a calcular (`columnasVisiblesFiltrables`): un filtro en la URL por un campo que no se ve se ignora (probado con `EMP`).
- `ControlesFiltro` sale de `BarraRejilla` y lo comparten el panel y la cabecera.
- La rejilla ya no recorta los menús: el desplazamiento horizontal va en `.rejilla-tabla`.
- **e2e:**
  - filtro de cabecera en «Código»;
  - guardar la vista;
  - por defecto → al abrir se aplica;
  - «Original» limpia;
  - compartir con un rol;
  - manipulación ignorada.
  - Las pruebas de las tandas anteriores siguen pasando.

## 2026-12-13 — Personalización de rejillas por usuario, tanda A (columnas)

**Decisión de Frankie:** las preferencias se guardan en el agente (en desarrollo, un fichero) y el navegador hace de respaldo. Ver `claude/PERSONALIZACION-REJILLA.md`.

**Hecho**
- **modelo** (`rejilla/personalizacion.ts`):
  - `PreferenciasRejilla` (estricto): orden, ocultas, añadidas, anchos. Solo cambios, nunca una copia;
  - `columnasEfectivas` (las columnas nuevas del desarrollador llegan al final del orden del usuario; nunca se queda sin columnas), `camposAnadibles` (nivel `campos`, lectura de la tabla en el perfil del rol, sin excluidos), `limpiarPreferencias`, `nivelPara`;
  - props de la rejilla `personalizacion` (`ninguna` / `columnas` / `campos`), `rolesPersonalizan` y `camposExcluidos`;
  - 6 tests (164 en total).
- **runtime:**
  - `AlmacenPreferencias` con la versión de fichero en `~/.vframe/preferencias` (o `VFRAME_PREFERENCIAS`), fuera de la carpeta de la app y con escritura atómica;
  - acción `guardarPreferenciasRejilla`: comprueba la rejilla, el rol y el nivel, y limpia contra los permisos;
  - los campos añadidos se piden a Velneo **solo si el servidor los permite en ese momento**;
  - panel «Columnas»: casillas, arrastrar, ↑↓, «Añadir campo de la tabla…», «Restablecer», con estado optimista;
  - asa de ancho en la cabecera (doble clic = ancho por defecto);
  - sin conexión, queda pendiente en el navegador y se reintenta.
- **e2e:**
  - ocultar Foto, añadir Nombre TPV (pedido a Velneo con `fields`), subir Precio y ensanchar Nombre;
  - todo se mantiene al recargar;
  - «Restablecer» vuelve a la definición;
  - EMP excluido no se ofrece y, metido a mano en el fichero, ni se pide ni se pinta.

**[VALIDAR]** Permisos por campo del perfil de la API en lectura. Hoy se usa el permiso de lectura de la tabla.

## 2026-12-13 — Formulario de búsqueda (variables de un objeto búsqueda de Velneo)

**Decisiones de Frankie**
- Se busca con **Intro**.
- La configuración vive en la fuente.
- La fuente de búsqueda lleva `tabla`.
- Personalización por usuario «hasta la extenuación»: `claude/PERSONALIZACION-REJILLA.md` del proyecto. Las preferencias se guardan en el agente.

**Hecho**
- **modelo:**
  - `FuenteBusqueda` gana `tabla`, `preguntar`, `rangos` y `buscarAlAbrir`;
  - `busqueda/formulario.ts`: controles deducidos (tipo del openapi + nombre), parejas desde-hasta por el nombre, conversión de lo escrito, obligatorias, valor inicial por fórmula;
  - validador: fija y preguntada a la vez, variable inexistente, opciones vacías, rango con variable no preguntada, tabla inexistente, y aviso si una variable con pinta de seguridad (EMP, EJE, USR…) la elige el usuario;
  - 7 tests nuevos (158 en total).
- **runtime:**
  - el servidor solo acepta de la URL las variables preguntadas (`<fuente>.var.X`) y pone él las fijas, que mandan;
  - las vacías no se envían;
  - si falta una obligatoria, no llama a Velneo;
  - `FormularioBusqueda` (Intro, Buscar, Limpiar, chips de aviso);
  - mensaje «Rellena X para buscar».
- **editor:** en la fuente de búsqueda, cada variable es «Fija (fórmula)», «La elige el usuario» (etiqueta, control, opciones, obligatoria, valor inicial) o «Sin valor». Más «Tabla de los resultados» y «Buscar al abrir».
- **e2e** contra el simulador (`EXS_ALT` con las variables reales):
  - `EMP` fija siempre;
  - «25,5» → `PRE=25.5`;
  - «abc» en un número no se envía y se avisa;
  - sin la obligatoria no se llama a Velneo.

**[VALIDAR]**
- Si Velneo distingue una variable vacía de una no enviada.
- Cómo espera Velneo las variables sí/no y fecha.

## 2026-12-13 — Rejilla, tanda 2: vistas y selección de varias filas

**Hecho**
- **Vistas**: props `textoVistaPrincipal` y `vistas` (id, texto, fuente, roles).
  - Son pestañas sobre la rejilla y la elegida va en la URL (`articulos.v=caros`).
  - **Solo se piden los datos de la vista elegida** (`fuentesNoCargadas`). Una vista sin el rol no existe: ni pestaña ni datos.
  - Los filtros del usuario se aplican a la vista elegida.
  - Pestañas, orden y paginación usan `Link` (navegación sin recargar).
- **Selección**: props `seleccion` (ninguna / una / varias) y `variableSeleccion`.
  - Casillas o botones de opción, Mayús+clic para un tramo y casilla de cabecera para la página.
  - Barra «N seleccionadas · Quitar selección».
  - Se guardan claves, nunca el `_dir`, y la selección se conserva al cambiar de página, filtro o vista.
  - La variable de la página (Lista) recibe las claves y se dispara la señal nueva `alCambiarSeleccion`.
  - Nueva función `ponerVariable` en el anfitrión de eventos.
- **Validador:**
  - vistas de otra tabla;
  - identificadores repetidos;
  - fuente inexistente;
  - variable de selección sin declarar o que no es Lista;
  - aviso si hay variable pero la selección es «Ninguna».
- **Ejemplo `articulos`:**
  - vista «Precio ≥ 50»;
  - selección de varias filas en `SELECCION`;
  - botón «Ver selección».
- **Tests:**
  - modelo 151;
  - editor 36, ajustados para no depender del tamaño del ejemplo;
  - runtime 22;
  - la comparación de la migración 0.2 → 0.3 va ahora contra una copia congelada (`fixtures/articulos-0.3-esperado`).
- **e2e:** vistas, Mayús+clic, «Ver selección» → "Seleccionadas (4): 1, 2, 3, 4", la selección sigue al cambiar de vista. Editor: grupos «Vistas» y «Selección».

**Deuda**
- `fuentesNoCargadas` decide si «otro componente usa la fuente» mirando sus props. Si una fórmula leyera datos de la fuente de una vista no elegida, esos datos no estarían. Hoy ninguna fórmula lee fuentes.

## 2026-12-09 — Rejilla, tanda 1: búsqueda rápida, filtros del usuario y orden

**Hecho**
- Sondeo 5 analizado: ver `claude/HALLAZGOS-API-V38-FILTROS.md` en el proyecto.
- `modelo/src/rejilla/filtros.ts`: de la URL a filtros de Velneo. Es una función pura con 8 tests y solo acepta los campos declarados.
- Props de la rejilla `busquedaRapida`, `filtrosUsuario` y `ordenUsuario`, y validación (3 tests).
- Runtime:
  - `BarraRejilla`: búsqueda con espera, panel de filtros, chips y «Limpiar»;
  - cabeceras que se ordenan (asc → desc → sin orden);
  - `ObjetoCelda`: arreglo del `DSC`, que salía como imagen rota.
- Editor: control «campos».
- e2e con el simulador: búsqueda, rango con coma decimal, sí/no, orden y limpiar.

**Decisiones**
- Los filtros del usuario se suman a los fijos de la fuente y nunca los sustituyen.
- La búsqueda rápida busca en un solo campo, que el usuario elige, porque la API no tiene OR.

**Siguiente**
- Sondeo 5b (Frankie).
- Tanda 2: vistas, selección de varias filas y filtro de puntero por el maestro.

## 2026-12-09 (noche) — Variables con tipo, listas y JSON

**Decisiones de Frankie**
- Las variables locales siempre se declaran, como en Velneo.
- Dentro de una lista o un JSON se lee solo con funciones.
- Las funciones nuevas llevan nombres en inglés, como las de Velneo.

**Hecho**
- **Tipos de variable**, con su valor vacío, su conversión al asignar y su tipo en TypeScript.
- **25 funciones de listas y JSON**, más 5 comandos de listas y JSON.
- **Validador de tipos.**
- **Intérprete:** las locales nacen vacías de su tipo.
- **Editor:**
  - franja «Variables del manejador» encima del código;
  - el parámetro de variable de cada comando es un selector de las variables declaradas, con «＋ Declarar nueva…», «Pasarla a la página» y «Declararla aquí» si falta;
  - variables de la página con tipo;
  - categorías Listas y JSON en la ventana de fórmulas.
- **Ya estaba antes:**
  - las variables de un Set podían pasar a la página;
  - los mensajes claros para parámetros sin rellenar.
- **Pruebas:** 137 modelo, 22 runtime, 36 editor, y extremo a extremo en el editor.

---

## 2026-12-09 — Eventos tanda 1: manejadores, conexiones y código híbrido

**Pedido (Frankie):** "arranca con los eventos sin miedo": señales abajo a la derecha del panel y el código en el centro, con libertad para hacerlo lo más usable posible.

**Hecho**
- **Formato 0.3** con migración automática desde 0.2 (ver `CAMBIOS-MODELO.md`). El ejemplo de artículos ya está migrado.
- **Modelo (`modelo/src/eventos/`):**
  - catálogo de comandos (`definirComando`) con 38 comandos de la tanda 1, cada uno con su texto Velneo y su TypeScript fiel; las fórmulas se traducen por su árbol a `op.sumar`, `op.igual`…;
  - señales por componente;
  - validador de conexiones, de estructura (Si no tras Si, Salir del bucle en un bucle, Cancelar solo en «Antes de…») y de parámetros (procesos, controles, variables, páginas y sus parámetros);
  - intérprete y lista blanca del servidor (`autorizarComando`, `manejadoresParaRol`);
  - ayudantes de edición.
- **Runtime:**
  - los manejadores se ejecutan en el navegador, con diálogos (Mensaje, Pregunta), notificaciones que siguen visibles al navegar, indicador de carga, Mostrar/Ocultar/Habilitar/Deshabilitar/Foco/Solo lectura, Navegar, Volver y Refrescar;
  - «Al cargar» de la página;
  - fichas con antesDeGuardar → grabar → alGuardar;
  - procesos y variables de sesión por la lista blanca (`app/eventos.ts`);
  - fuera `motor.ts` y los avisos por URL.
- **Editor:**
  - grupo **Eventos** abajo del panel de propiedades: cada señal con su manejador (Abrir) o **Conectar**, que lo crea y lo abre, o «usar uno existente»;
  - pestaña central **Eventos**: lista de manejadores con sus conexiones y editor de líneas numeradas, con sangría y subramas;
  - **selector de comandos** (Insert, Ctrl+Intro o Mayús+F4) agrupado por carpetas como en vDevelop, con búsqueda por relevancia;
  - teclas de vDevelop: Supr, Alt+↑↓, Ctrl+/ desactivar, Ctrl+C/V;
  - parámetros de la línea a la derecha, con fórmulas que autocompletan variables locales, de página y `resultado.x`;
  - vistas **Líneas / Texto Velneo / TypeScript / Líneas + TS**, con los mismos números de línea;
  - **Dividir**: el código junto a la vista previa;
  - **consola**: la vista previa manda la traza (inicio, Debug mensaje, errores, tiempo) solo al origen del editor (`VFRAME_EDITOR_ORIGIN`), y las líneas ejecutadas se marcan;
  - variables de página y «Al cargar» en el panel de la página;
  - mapa y plantillas al nuevo formato.
- **Pruebas:** 125 modelo, 22 runtime, 36 editor y 53 conector, más pruebas de extremo a extremo con Playwright (botón con bucle, pregunta, indicador de carga, proceso y ocultar; acción de fila; navegar; guardar; editar en el editor y ver la traza en la consola).

**Hallazgos**
- `scrollIntoView` devuelve una promesa en los Chrome recientes: no puede ir como retorno de un `useEffect`.
- Un Mensaje dentro de «Indicador de carga» quedaba tapado: los diálogos van siempre por encima.

**Seguridad**
- Las claves siguen sin salir del servidor.
- Del navegador al servidor solo viajan los valores ya calculados de los argumentos; qué proceso se ejecuta sale de la definición. Los procesos deben validar sus entradas, como con cualquier formulario.
- Las variables de sesión ($EMPRESA…) llegan ahora al navegador para que las fórmulas de los manejadores las vean. Son del propio usuario.

**Queda (tanda 2):**
- manejadores en TypeScript (escribirlos y ejecutarlos), «Para cada» con listas de procesos y comandos de lista/registro;
- señales de campo (al cambiar);
- filtros de rejilla (sondeo 5);
- tutorial y pestaña Componentes.

---

## 2026-12-09 — Mapa de la app

**Decisiones (Frankie):** eventos al estilo Velneo (manejadores + conexiones), código híbrido comandos Velneo + TypeScript (`CODIGO-HIBRIDO.md`), variables locales **sin prefijo** en las fórmulas, orden mapa → eventos. Requisito: "que un ERP no encuentre límites en lenguajes ni acciones".

**Hecho**
- **Pestaña «Mapa»** en el centro, junto a «Vista previa»: una tarjeta por página con su esquema (botones, rejilla, campos de la ficha), ruta, carpeta, tablas, roles y errores; flechas de todas las navegaciones (botones, acciones de fila, al guardar, al eliminar, siOk/siError, menú) agrupadas por pareja y con etiqueta; lazo para «a sí misma»; tarjeta fantasma para destinos que no existen.
- **Análisis**: páginas huérfanas, flechas rotas, parámetros obligatorios que no se pasan y roles que ven el botón pero no pueden entrar en el destino. Panel «Lo que el mapa ha encontrado»: un clic lleva a la página o al botón.
- Colocación automática por distancia desde Inicio (y el menú); arrastrar para moverse, Ctrl+rueda para zoom (mínimo legible 65 %), ajustar; al pasar por una tarjeta se atenúa lo no relacionado; clic abre la página, doble clic su vista previa; clic en una flecha selecciona el botón.
- Lógica pura en `editor/lib/mapa.ts` (4 tests).
- **Arreglo**: una página sin `fuentes` en su JSON (escrita a mano) tumbaba el editor al abrirla.

---

## 2026-12-09 — Primera prueba de Frankie desde cero: arreglos

- **Fallo:** al añadir «Navegar» a un botón, la acción nacía con la página vacía; eso era «estructura rota» y el editor **no guardaba nada** (ni las páginas recién creadas: 404 en la vista previa). Ahora una página o un proceso sin elegir es un **borrador válido** que se guarda y sale en Problemas como «Elige a qué página lleva esta acción» / «Elige el proceso que lanza esta acción». Además, «Navegar» nace apuntando a otra página de la app.
- **Nueva app:** si la dirección no empieza por https:// lo dice así (Frankie escribió «vatps://»), y avisa si falta el nombre de la ruta.
- Tests: 91 modelo + 32 editor.

---

## 2026-12-08 — Tus apps y «Nueva app» (empezar de cero)

**Acordado con Frankie:** empezar desde un lienzo en blanco: entrar, elegir la instancia, crear la app y seguir un tutorial. Carpeta de trabajo separada del código (`C:\VFRAME-apps`). Componentes: entrega por lotes dentro de cada versión y pestaña «Componentes» a la izquierda (CATALOGO-COMPONENTES §8).

**Hecho**
- **Pantalla de inicio del editor** (`/`): las apps de la carpeta de trabajo (`VFRAME_APPS`; por defecto `C:\VFRAME-apps` / `~/VFRAME-apps`) con instancia, páginas, última modificación y avisos (falta `.env` o esquema); el logo del editor vuelve aquí. Cada app se edita en `/app/<id>`.
- **Nueva app** en tres pasos: conexión de desarrollo (aviso de que se graba de verdad; dirección, clave oculta, «Certificado propio del vServer»; «Probar conexión» = lista de tablas + openapi.json, con errores explicados: clave rechazada, ruta inexistente, sin licencias, certificado, servidor inalcanzable), nombre (con la carpeta donde quedará) y crear (carpeta, `.env`, `.gitignore`, esquema completo, rol `admin` con `VELNEO_KEY`, página Inicio en blanco; si falla, no queda nada a medias) → se abre el editor.
- **Añadir una app existente**: copia una carpeta (p. ej. `C:\VFRAME\ejemplos\articulos`, con su `.env`) a la carpeta de trabajo.
- **Vista previa que sigue a la app abierta**: el editor anota la app activa en `.vframe-activa`; el runtime, sin `VFRAME_APP`, sirve esa. El `.env` de cada app se lee aparte (no se mezclan direcciones ni claves; la caché de clientes incluye la huella de la clave) y una sesión no vale en otra app. `VFRAME_APP` sigue sirviendo para una app fija (agente, pruebas).
- `npm run editor` ya no necesita `VFRAME_APP` (si está puesta, la ignora y lo avisa).
- Probado en navegador con un Velneo simulado: clave mala (explicada), clave buena, nombre, crear, editor abierto con la vista previa de la app nueva, vuelta a la lista; sin errores en consola.
- Tests: 53 conector + 90 modelo + 26 runtime + 32 editor.

**Deuda**
- Certificado propio: hoy se desactiva la comprobación para todo el proceso (editor y runtime). Hacerlo por cliente (dispatcher de undici) antes del agente.
- En la nube, la conexión y la clave las guardará el agente, no el editor.

**Siguiente**
- Tutorial con pasos que se comprueban solos, con menú, login y textos con datos editables; después, la pestaña «Componentes».

---

## 2026-12-08 — Carpetas, páginas y «Nueva página»

**Pedido por Frankie:** entender cómo se crean y organizan las páginas; en vDevelop hay carpetas del usuario para gestionar los objetos.

**Decisión (Frankie): opción A.** La carpeta va en cada página (`"carpeta": "Ventas/Clientes"`) y `app.json` guarda la lista de carpetas (también vacías). Mover una página solo toca esa página (una página, un documento: trabajo simultáneo sin choques). Descartadas: el árbol entero en `app.json` (choques) y subcarpetas en disco (ata la organización a los ficheros; en la nube será base de datos). Las carpetas solo organizan: carpeta ≠ ruta ≠ menú. Dentro de cada carpeta, por nombre (como vDevelop).

**Hecho**
- **Modelo** (`modelo/src/carpetas.ts`): `arbolCarpetas`, `todasLasCarpetas`, operaciones para crear, renombrar o mover (arrastra subcarpetas y páginas), borrar (su contenido sube; no se pierde ninguna página) y mover una página. Todo con las operaciones genéricas: se deshace en un paso. Formato 0.2 ampliado (cambio menor, ver CAMBIOS-MODELO).
- **Pestaña Estructura**: arriba, carpetas y páginas (ajustes de la app, nueva carpeta, nueva página, subcarpetas, renombrar con doble clic, borrar, arrastrar páginas y carpetas, icono de casa en la de inicio); abajo, solo los componentes de la página abierta (como abrir un objeto en vDevelop). Carpeta también en el panel de la página.
- **Ventana «Nueva página»**: punto de partida (en blanco, lista de una tabla, ficha de una tabla, lista + ficha enlazadas), tabla con buscador, título, carpeta, quién la ve, «es la página de inicio», identificador y ruta (se rellenan solos), resumen de lo que se creará y comprobaciones (identificador repetido, rutas que chocan). Plantillas en `editor/lib/plantillas.ts`: columnas principales, campos de la ficha sin campos técnicos de vERP (EMP, ALT_/MOD_, *_TIM), quién crea y modifica si hay ALT_USR/MOD_USR; la ficha de «lista + ficha» va en `/ficha-<id>/:clave?` para no chocar con la lista.
- **Arreglo**: el cuerpo del editor no ocupaba toda la altura cuando no había aviso arriba (fallo de la rejilla del marco).
- Probado en navegador: crear carpeta y subcarpeta, arrastrar una página, crear «lista + ficha» en una subcarpeta, renombrar, deshacer, guardar (ficheros comprobados en disco); sin errores en consola.
- Tests: 53 conector + 90 modelo + 26 runtime + 26 editor.

---

## 2026-12-08 — Editor: ventana de fórmulas, datos en contexto y pestaña Velneo

**Pedido por Frankie:** la lista de todas las tablas abajo a la izquierda confunde; los campos deben salir donde se usan. Las fórmulas se editan en una ventana con autocompletado (choose…). Después: empezar de cero (elegir instancia → app en blanco → tutorial hasta login + inicio + artículos).

**Decisión (Frankie): la vista previa trabaja siempre contra el entorno de DESARROLLO.** Lo que se crea o modifica al probar se graba de verdad, pero solo en la instancia de desarrollo; el editor nunca conoce la conexión de producción (sus claves solo viven en el agente). La instancia actual (`/fwk_api`) es de pruebas y queda como desarrollo. Pendiente para el tutorial: franja "Vista previa · datos de DESARROLLO" e interruptor **"Probar sin grabar"** (altas, modificaciones y bajas simuladas mostrando lo que se enviaría; los procesos no se pueden simular: se pregunta antes de lanzarlos).

**Hecho**
- **Ventana de fórmulas** (`editor/componentes/formula.tsx`), como el asistente de vDevelop:
  - Autocompletado mientras se escribe: `#` campos (por identificador o por nombre), `$` variables de sesión, `usuario.` / `param.` sus miembros, palabra suelta → funciones (el cursor queda dentro del paréntesis), `true`/`false`. Ctrl+Espacio muestra todo. Nada dentro de un texto entre comillas.
  - Ayuda de la función en curso con el parámetro que se está escribiendo resaltado.
  - Paneles: Campos (de la tabla que toca), Variables (sesión, usuario, parámetros), Funciones por categoría con descripción y ejemplo, Operadores con ejemplos.
  - Comprobación en vivo; "Columna N" lleva al error; avisa de campos, variables o parámetros que aquí no existen.
  - **Dos correcciones de paréntesis**: "Lo habitual" (cálculos → comparaciones → & → |) y "Como Velneo (izquierda a derecha)". Antes solo se ofrecía la segunda, que en `#A > 1 & #B = 2` daba `((#A > 1) & #B) = 2`: correcta para Velneo pero casi nunca lo que se quería.
  - "Probar con valores de ejemplo": rellena los campos y variables que usa la fórmula y muestra el resultado.
  - Aceptar / Cancelar (Ctrl+Intro / Esc); nada cambia hasta aceptar.
  - La entrada pequeña del panel tiene el mismo autocompletado; doble clic o Ctrl+Intro abre la ventana.
- **Datos en contexto** (apartado "Datos de TABLA" en el panel): rejilla → clic añade o quita columna · formulario → clic añade el campo a la ficha, y "Añadir los que faltan" · campo → clic lo enlaza a otro campo · otro componente dentro de una ficha → clic copia `#CAMPO`.
- **Izquierda en dos pestañas**: Estructura (páginas y componentes) y Velneo (tablas, procesos y búsquedas; el buscador encuentra también campos).
- **Modelo**: `ErrorFormula.alternativa` (agrupación por prioridad). No cambia el formato de las apps.
- Probado en navegador (Playwright): autocompletar función, campo y `usuario.`, corrección, probar con valores, aceptar, columna con un clic + deshacer, pestaña Velneo; sin errores en consola.
- Tests: 53 conector + 81 modelo + 26 runtime + 20 editor.

**Siguiente (orden acordado)**
1. Pantalla de inicio del editor con la lista de apps (carpeta de trabajo, p. ej. `C:\VFRAME-apps`, separada del código) y asistente "Nueva app": conexión de desarrollo (URL + clave + "Probar conexión"), nombre, crear (carpeta, `.env`, esquema, página Inicio en blanco).
2. Tutorial con pasos que se comprueban solos (conexión, login, inicio, lista, ficha, menú, probar) + menú, login y textos con datos editables.

---

## 2026-12-08 — Fase 4 (adelantada): editor base, primera versión local

**Decisión (Frankie):** tras probar la conexión de punta a punta (listado, ficha, login, usuario, un enganche), centrarse en el producto: el editor. "Tope de gama"; retoques sobre la marcha.

**Hecho**
- **Operaciones de edición** (`modelo/src/operaciones.ts`, Z7.4): `insertarNodo`, `borrarNodo`, `moverNodo`, `cambiarNodo`, `crearPagina`, `borrarPagina`, `cambiarPagina`, `cambiarApp`; puras, con inversa exacta; bloques todo o nada; `duplicarNodo`, `idLibre`; `Historial` (deshacer/rehacer, agrupa tecleo en la misma propiedad). Base para conceptos, IA, historial y lienzo.
- **`prop.*`** (`modelo/src/props.ts`): cada propiedad valida (Zod) y dice cómo editarse (etiqueta, ayuda, grupo, control ligado al esquema: campo, fuente, página, fórmula con contexto ficha/fila, acciones, columnas, valores de campos, listas). Declaraciones con descripción, icono y plantilla. Resuelve la deuda "migrar a prop.*" de v0 y el [A DECIDIR] de CONCEPTOS §8 para componentes.
- **Paquete `editor`** (Next.js, solo 127.0.0.1:3100; `npm run editor` arranca runtime + editor):
  - Almacén detrás de una interfaz (`lib/almacen.ts`): ficheros hoy, PostgreSQL mañana. Guarda el JSON tal cual (sin defaults de Zod), con escritura atómica; borra páginas eliminadas; no guarda estructura rota.
  - Árbol de páginas y componentes (marcas de errores/avisos, duplicar, borrar), objetos de Velneo (tablas con campos, procesos).
  - Panel de propiedades generado por la declaración; propiedades comunes (seguridad, condiciones, estilos); eventos; página (título, ruta, roles, fuentes de datos completas: lista con orden y filtros, registro, búsqueda); app.
  - Editor de fórmulas: comprobación en vivo, corrección de paréntesis con un clic, insertar campos de la tabla que toca, sesión, usuario, parámetros y funciones de Velneo.
  - Editor de acciones: proceso con sus variables del esquema y siOk/siError anidados, aviso, navegar con los parámetros de la ruta destino, refrescar.
  - Problemas del validador al instante (en el navegador), situados en su nodo y su propiedad.
  - Vista previa: el runtime real en un iframe, con parámetros de ruta; se recarga al guardar.
  - Catálogo por categorías, subir/bajar, atajos (Ctrl+Z, Ctrl+Shift+Z, Ctrl+S, Supr, Alt+↑/↓), aviso al cerrar con cambios.
- **Runtime**: la definición se relee cuando cambian los ficheros (firma por fecha de cambio), también en `next start`.
- Probado en navegador (Playwright) contra el Velneo simulado: editar, fórmula con error y corrección, aviso de seguridad, añadir, deshacer/rehacer, guardar, vista previa actualizada; sin errores en la consola.
- Tests: 53 conector + 80 modelo + 26 runtime + 7 editor.

**Siguiente (retoques sobre la marcha)**
- Selección desde la vista previa (clic en la app → nodo en el árbol) y resaltado del nodo elegido.
- Arrastrar en el árbol; arrastrar objetos de Velneo (tabla → rejilla, campo → campo).
- Asistente (P1) y conceptos sobre las operaciones.
- Editar roles, menú y sesión de la app desde el editor.

---

## 2026-12-08 — Login con la clave del rol principal (enganches)

**Visto por Frankie:** con la web en marcha aparecen **dos enganches** en vServer. Hipótesis: uno por clave de API (login + admin), no uno por usuario de la web **[VALIDAR]**: usuario de cada enganche, si crecen con más usuarios a la vez, cuánto tardan en caducar.

**Decisión (Frankie):** de momento, una sola clave. `login.apiKeyEnv` pasa a ser **opcional**: sin ella, los procesos de login usan la clave del rol principal (el primero de `roles`). La clave propia de login sigue disponible como opción más estricta.

---

## 2026-12-08 — Fichas: quién da el alta o modifica (valores que pone el servidor)

**Visto por Frankie en su Velneo:** al crear y modificar desde la web, `ALT_USR`/`MOD_USR` quedan con el usuario de la ruta ("Velneo"), aunque se haya entrado como JUANJO. Es lo esperado (sondeo 4): las grabaciones directas a tabla las hace el usuario de la ruta.

**Decisión (Frankie):** opción B, valores que pone el servidor en el formulario (`valoresAlta`, `valoresModificacion`), frente a A (un proceso de grabación por tabla) y C (cambiar vERP).

**Hecho**
- Modelo, validador (campo existe, no calculado, fórmula válida), runtime (`valoresFijos`: convierte al tipo; vacío no se envía; error claro si no encaja, p. ej. un id no numérico en un campo numérico).
- Ejemplo: `ALT_USR`/`MOD_USR` = `usuario.id` en el alta, `MOD_USR` en la modificación.
- Probado con login contra el Velneo simulado: el alta envía `ALT_USR: 7, MOD_USR: 7`; la modificación, solo lo cambiado + `MOD_USR: 7`.

**[VALIDAR] con vERP real:** si `ALT_USR`/`MOD_USR` se rellenan con un **trigger** anterior a alta/modificación, el trigger machaca el valor de la web. En ese caso: proceso de grabación (opción A) para esas tablas, o que el trigger solo rellene si viene vacío.

---

## 2026-12-08 (noche del 7) — Fase 1, tarea 6, primer paso: la ficha (CRUD de artículos)

**Hecho**
- **Sondeo 4 (escrituras) contra Velneo real** → `claude/HALLAZGOS-API-V38-ESCRITURAS.md`: alta 201 con la ficha completa; PATCH/PUT 200 sin la ficha; DELETE 200; alta masiva con errores por índice; las peticiones de la API gastan licencias de ejecución.
- **Conector**: `crear`, `modificar` (PATCH con `{"fields"}`), `eliminar`, `crearVarios`. Modificar y eliminar reciben la **clave**; el `_dir` se obtiene en el momento con una lectura por clave (deuda: quitarla si Velneo admite PATCH/DELETE con `?key[…]` [VALIDAR]). Las escrituras nunca se reintentan. 8 tests con respuestas reales.
- **Modelo**: componentes `formulario`, `campo` y `boton`; rutas con parámetro opcional (`/articulo/:clave?`) y `construirRuta`/`encajarRuta`; validador: campos que existen, calculados u objeto (se muestran sin editar), campo fuera de formulario, fórmulas con los `#CAMPO` de la ficha, permisos de alta/modificación/baja de cada rol, parámetros obligatorios de `navegar`.
- **Runtime**:
  - Ficha con controles según el tipo (texto con longitud máxima, número con coma decimal, sí/no, fecha, fecha y hora, hora; el resto, solo lectura).
  - Guardar: el servidor decide qué campos se graban (los declarados que el rol puede ver y editar, recalculando `soloLecturaSi`/`obligatorioSi` con el registro real); en modificación solo envía lo que cambia; tras guardar relee la ficha (los triggers).
  - Eliminar con confirmación; exige poder editar la ficha.
  - Botón de página y `navegar` de verdad (también desde las acciones de fila), con los avisos viajando a la página siguiente (id de un solo uso, no el texto en la URL).
  - Errores de Velneo (trigger que rechaza, permisos, 503 de licencias) en la ficha.
- **Ejemplo**: botón "Nuevo artículo", acción de fila "Editar" y página `ficha_articulo` (`/articulo/:clave?`).
- Recorrido en navegador contra un Velneo simulado con datos en memoria: nuevo, obligatorio, trigger que rechaza, alta con coma decimal, recarga sin repetir aviso, sin cambios, modificación (solo lo cambiado), volver, editar desde la fila, eliminar, ficha eliminada.
- Tests: 53 conector + 64 modelo + 24 runtime.

**[VALIDAR] con Velneo real**
- Formato de fecha al grabar (`AAAA-MM-DD`, `AAAA-MM-DDTHH:mm:ss`).
- PATCH/DELETE por clave (`?key[ID]=`).

**Deuda técnica**
- Las condiciones de pantalla (`visibleSi`, `soloLecturaSi`…) se calculan al pintar, no mientras se escribe (el evaluador ya sirve en el navegador: añadirlo con los siguientes componentes).
- Punteros como texto (código del maestro) hasta el `buscadorMaestro`.
- Campos objeto (imagen, texto largo) sin editar.

---

## 2026-12-07 — Fase 1, tarea 5: login (método Velneo) y sesión

**Hecho (VFRAME)**
- `app.json`: `login` y `sesion` (opcionales; sin `login`, modo desarrollo con el primer rol).
- Pantalla `/entrar`: usuario y contraseña → `FWK_LOGIN_INICIO` + `FWK_LOGIN` con la **clave del perfil de login** (no la de un rol). Si el usuario tiene varios roles de la app, elige uno (un rol activo por sesión). Mensajes de Velneo tal cual; usuario inexistente o contraseña mal, mismo mensaje.
- Sesión en el servidor (`lib/sesiones.ts`): cookie httpOnly con un id aleatorio de 256 bits; caduca tras 8 h sin uso; `FWK_SESION_VALIDA` cada 5 min (si Velneo dice que ya no, se cierra). Salir desde el pie.
- `FWK_SESION_INICIO` → variables de sesión (solo las declaradas) → `$EMPRESA` en las fórmulas. `usuario.id` y `usuario.nombre` disponibles.
- `FWK_USUARIO`: el motor lo rellena con el usuario de la sesión en los procesos que tienen esa variable (según el esquema); se descarta si viene de otro sitio. El validador lo prohíbe en los argumentos.
- Cada petición a Velneo usa la clave del **rol activo de la sesión** (página, acciones de fila y proxy de objetos).
- Validador: variables de sesión declaradas y presentes en el proceso de inicio, procesos de login en el esquema, rutas reservadas.
- Tests: 45 conector + 58 modelo + 15 runtime. Recorrido completo en navegador (Playwright) contra un Velneo simulado: entrar, contraseña mal, `$EMPRESA` en un `visibleSi`, `FWK_USUARIO` recibido por el proceso, salir, usuario con dos roles.

**Velneo (Frankie):** campos `FWK_*` directamente en `USR_M` (decisión del autor para su vERP; la implementación de referencia para otros clientes usará tabla de extensión) y procesos de `claude/VELNEO-LOGIN-PROCESOS.md`.

**Deuda técnica**
- Sesiones en memoria: reiniciar el runtime obliga a entrar de nuevo. Resolver con el agente (fase 3).
- Sin límite de intentos por IP en VFRAME (lo hace Velneo por usuario con `FWK_INTENTOS`). Añadir con el agente.
- Métodos externos (Microsoft/Google): pendiente del dominio.

---

## 2026-12-07 — Fase 1, tarea 4: propiedades comunes

**Hecho**
- Modelo: `roles`, `rolesEdicion`, `visibleSi`, `activoSi`, `soloLecturaSi`, `obligatorioSi`, `estiloSi` en todos los nodos; `roles`, `visibleSi`, `activoSi` en las acciones de fila; `usuario.rol` en las fórmulas.
- `packages/modelo/src/visibilidad.ts` (puro, probado): estado de cada nodo (permitido, visible, activo, solo lectura, obligatorio, variante) con herencia; estado de cada acción de fila con su registro; camino a un nodo y sus roles efectivos; fuentes que el rol puede necesitar.
- Seguridad en el servidor:
  - una página con `roles` no se muestra a otros roles;
  - lo que el rol no puede ver no se envía al navegador;
  - las fuentes que solo usan nodos prohibidos no se piden a Velneo;
  - la acción de fila vuelve a comprobar el rol en el servidor;
  - el menú oculta lo que el rol no puede abrir.
- Pantalla: `visibleSi` falso → no se pinta; `activoSi` falso → inactivo (botones en gris, se hereda); `estiloSi` → clase `variante-*`. En la rejilla, cada fila evalúa las condiciones de sus acciones; los campos que usan se piden solos a Velneo.
- Validador: roles inexistentes; fórmulas de cada condición; `#CAMPO` fuera de la fila; aviso si una condición solo mira el rol ("usa roles"); aviso de propiedades sin efecto en componentes no editables.
- Prueba de humo del runtime con un Velneo simulado: todo lo anterior comprobado en el HTML.
- Tests: 45 conector + 56 modelo + 3 runtime.

**Notas**
- `visibleSi`/`activoSi` son de pantalla: el servidor no los vuelve a comprobar al ejecutar una acción. Las reglas de negocio las valida Velneo en el proceso.
- `rolesEdicion`, `soloLecturaSi`, `obligatorioSi` se probarán de verdad con los campos de formulario (tarea 6).
- Mientras no haya login, el rol es el primero de `app.json` (tarea 5).

---

## 2026-12-07 — Fase 1, tarea 3: formato 0.2 (fórmulas en la definición)

**Decisión (Frankie):** los textos que mezclan palabras fijas y datos se escriben como **fórmula**, igual que en Velneo: `'Artículo: ' + #NAME + ' (' + #COD + ')'`. Sin plantillas `{{ }}`.

**Hecho**
- Formato `0.2`, con migración automática desde `0.1` (`packages/modelo/src/migracion-0.2.ts`). El ejemplo de artículos ya está en 0.2; el 0.1 se guarda como caso de prueba y se comprueba que migra exactamente al 0.2.
- `src/valores.ts` sustituye a `expresiones.ts`: `evaluarValor` (con caché de fórmulas compiladas; una fórmula rota da vacío y no tumba la página), `formulasDeAcciones`, `camposDeAcciones`.
- Validador: cada fórmula se compila y se señalan errores con columna y "Velneo la calcularía como: …"; campos que no existen; olvidos de `#` ("¿Querías decir #NAME?"); `$VARIABLE` aún no declarables; `resultado.x` sin proceso anterior; `param.x` que no está en la ruta; aviso para `#PUNTERO.CAMPO` (la API no navega punteros).
- Runtime: motor de acciones y carga de fuentes usan las fórmulas, con la zona horaria de la app.
- Tests: 45 conector + 44 modelo + 3 runtime.

**Siguiente**
- Tarea 4: propiedades comunes.

---

## 2026-12-07 — Fase 1, tarea 2: núcleo de las fórmulas

**Hecho**
- `packages/modelo/src/formulas/`: léxico, sintaxis (árbol), evaluador y catálogo de funciones. Sintaxis Velneo: `#CAMPO`, `#PUNTERO.CAMPO`, `$VARIABLE`, `usuario.rol`/`estado.x`…, textos con `'` o `"`, `= ! & |` y también `== != && ||`.
- **Regla de paréntesis**: mezclar operadores de distinta prioridad sin paréntesis es error, con la fórmula corregida propuesta (de izquierda a derecha, que es lo que calcularía Velneo).
- `+`: decide el primer operando (texto concatena, número suma). Vacío = `""` / `0`.
- Primer lote de funciones (nombres de Velneo): choose, abs, round, cut, max, min, len, left, right, mid, toUpper, toLower, isEmpty, currentDate, addDays, dateToString, year, month, day.
- Cada función es una **declaración** (categoría, parámetros, descripción, ejemplo): de ahí saldrán el panel del editor de fórmulas y lo que sabe la IA. Las propias se registran con `definirFuncion`.
- API: `compilarFormula()` (árbol + dependencias, o error con columna y sugerencia) y `evaluarFormula()`. Puro: sirve en servidor y navegador.
- Tests: 24 nuevos. Total: 45 conector + 39 modelo + 3 runtime.

**Comprobado en la documentación de Velneo**
- `mid`: la primera posición es la 0; sin longitud, hasta el final.
- `dateToString`: d dd ddd dddd · M MM MMM MMMM · yy yyyy; el texto literal entre comillas simples (estándar CLDR).

**[VALIDAR] con Velneo real**
- Dividir por cero (ahora da 0). Redondeo de medios en `round` (ahora se aleja de cero). Abreviaturas de día y mes (`ddd`, `MMM`; Velneo depende de la plataforma).
- `choose` evalúa siempre los tres parámetros, como Velneo.

**Pendiente (fuera de esta tarea)**
- Comprobación de tipos contra el esquema (`esquema.lock.json`) y avisos de campos inexistentes.
- Migración 0.1 → 0.2: pasar las expresiones v0 (`{{}}`, `$fila`) a fórmulas (tarea 3).

---

## 2026-12-07 — Fase 1, tarea 1: base de versionado

**Hecho**
- Formato de las apps numerado como `0.1` (antes `1.0` en el ejemplo): estamos en versión previa hasta el primer usuario externo.
- Mecanismo de migraciones en `packages/modelo/src/migraciones.ts`: migraciones encadenadas sobre el JSON crudo, sin modificar el original (las versiones publicadas son inmutables), con avisos y errores claros (formato más nuevo que VFRAME, versión sin camino de migración, sin versión).
- `prepararApp()`: migra en memoria y valida la estructura. El runtime lo usa al cargar la app y muestra como aviso si ha migrado algo.
- Tests: 6 nuevos en `modelo` (mecanismo probado con migraciones de prueba 0.1 → 0.2 → 0.3). Total: 45 conector + 15 modelo + 3 runtime.
- Documentación: este fichero y `docs/CAMBIOS-MODELO.md`.

**Decisiones**
- Las migraciones trabajan sobre el JSON **antes** de validar con Zod (así pueden convertir formatos que el esquema actual ya no acepta).

**Siguiente**
- Tarea 2: fórmulas con sintaxis Velneo (diseño breve → analizador, evaluador, regla de paréntesis, primer lote de funciones).
