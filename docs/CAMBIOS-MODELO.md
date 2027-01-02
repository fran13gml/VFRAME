# Registro de cambios del formato de las apps (modelo)

Reglas: `claude/VERSIONADO.md` del proyecto. **Menor** = solo añade; **mayor** = con migración automática.
Mientras el formato esté en `0.x` (sin usuarios externos) se permiten cambios incompatibles, pero se escribe migración cuando hay apps que migrar.

Cada entrada: **Añadido** · **Obsoleto** · **Retirado** · **Migración**.

---

## 0.1 — 2026-12-07

Primera versión numerada. Corresponde a lo implementado en la v0 del modelo y el runtime (el ejemplo de artículos).

- **Añadido:** `app.json` (roles, navegación, tema, `zonaHoraria`); páginas con ruta y fuentes `lista` / `registro` / `busqueda`; componentes `seccion`, `texto`, `rejilla` (columnas, `accionesFila`, miniaturas); acciones `ejecutarProceso`, `aviso`, `refrescar`, `navegar`; expresiones v0 (`$fila`, `$param`, `$resultado`, `$error`, plantillas `{{…}}`).
- **Cambio de numeración:** el ejemplo decía `"modelo": "1.0"`; pasa a `"0.1"` porque el formato aún no es estable (VERSIONADO.md §9).
- **Migración:** ninguna (punto de partida). El mecanismo existe (`migrarApp`, `prepararApp`) y se prueba con migraciones de prueba.

## 0.2 — 2026-12-07

- **Cambiado:** los valores de la definición son **fórmulas con sintaxis Velneo** (`claude/FORMULAS.md`). Un texto en un sitio de valor (argumentos de proceso, parámetros de `navegar`, valor de filtros, variables de búsqueda, clave de registro, texto de `aviso`) es una fórmula; números, booleanos y null siguen siendo constantes. Los textos fijos van entre comillas (`'Guardado'`) y se unen con `+`, como en Velneo.
- **Referencias:** `#CAMPO` (registro en curso), `$VARIABLE` (sesión, llega con el login), `param.x`, `resultado.p.valor`, `resultado.p.variables.X`, `error.mensaje`, `error.codigo`.
- **Retirado:** expresiones v0 (`$fila.X`, `$param.x`, `$resultado…`, `$error…`, plantillas `{{…}}`). En 0.2 `$` significa variable de sesión.
- **Migración automática:** `$fila.NAME` → `#NAME`; `$param.id` → `param.id`; `"Hola"` → `'Hola'`; `"TXT = {{$fila.NAME}} €"` → `'TXT = ' + #NAME + ' €'`; una plantilla que empieza por un dato se antepone `''` para que `+` concatene. Las referencias no válidas pasan a texto fijo con aviso.
- No cambian: textos de los componentes (`titulo`, `texto` de `texto`, etiquetas de botones), que siguen siendo texto fijo.

### 0.2 · añadido (2026-12-07, tarea 4) — propiedades comunes

Cambio menor (solo añade), dentro de 0.2.

- **Añadido en todos los nodos:** `roles`, `rolesEdicion` (seguridad, en el servidor; se heredan del padre y de la página) · `visibleSi`, `activoSi`, `soloLecturaSi`, `obligatorioSi` (fórmulas de pantalla; activo y solo lectura se heredan) · `estiloSi`: lista de `{ condicion, variante }`, gana la primera que se cumple; variantes `destacado`, `exito`, `aviso`, `error`, `apagado`.
- **Añadido en las acciones de fila de la rejilla:** `roles`, `visibleSi`, `activoSi` (evaluadas fila a fila, con `#CAMPO`).
- **Añadido en las fórmulas:** `usuario.rol`.
- **Declaración de componentes:** `editable` (solo en los editables tienen efecto `rolesEdicion`, `soloLecturaSi`, `obligatorioSi`).

### 0.2 · añadido (2026-12-07, tarea 5) — login y sesión

Cambio menor (solo añade), dentro de 0.2.

- **Añadido en `app.json`:** `login` (`apiKeyEnv` de la clave del perfil de login — opcional desde el 2026-12-08: sin ella se usa la del rol principal —, `validarCadaMinutos` = 5, `caducidadHoras` = 8). Sin él, la app funciona sin login con el primer rol (modo desarrollo).
- **Añadido en `app.json`:** `sesion` (`variables` con `tipo`, `nombre`, `opcional`; `inicio` = `FWK_SESION_INICIO`). En las fórmulas: `$EMPRESA`.
- **Añadido en las fórmulas:** `usuario.id`, `usuario.nombre`.
- **Reservado:** las rutas `/entrar`, `/salir`, `/api`, `/_next`; el argumento `FWK_USUARIO` (lo pone VFRAME).

### 0.2 · añadido (2026-12-08, tarea 6, primer paso) — fichas

Cambio menor (solo añade), dentro de 0.2.

- **Componente `formulario`** (ficha): `fuente` (de tipo `registro`), `textoGuardar`, `permitirEliminar`, `textoEliminar`, `confirmarEliminar`, `alGuardar`, `alEliminar`. Clave de la fuente vacía = alta; con valor = modificación. En `alGuardar`/`alEliminar`, `#CAMPO` es el registro guardado o eliminado.
- **Componente `campo`**: `campo`, `etiqueta`, `ayuda`. El control sale del tipo del esquema. Usa las propiedades comunes (`soloLecturaSi`, `obligatorioSi`, `rolesEdicion`…), cuyas fórmulas ven el registro de la ficha.
- **Componente `boton`**: `texto`, `variante` (`principal`, `secundario`, `peligro`), `confirmar`; acciones en `eventos.alPulsar`.
- **Rutas con parámetro opcional al final**: `/articulo/:clave?`.
- **`formulario.valoresAlta` / `valoresModificacion`** (2026-12-08): campos que pone el servidor al grabar, con fórmulas (`{ "ALT_USR": "usuario.id", "EMP": "$EMPRESA" }`). Ganan a lo escrito por el usuario; un valor vacío no se envía; se convierten al tipo del campo.
- `navegar` exige los parámetros obligatorios de la ruta destino (validador).

## Próximo (previsto)

Mapa `componentes` con versión por componente.
- **Añadido (2026-12-08, cambio menor, sin migración):** carpetas del editor, como las de vDevelop. `app.json` → `carpetas: ["Ventas", "Ventas/Clientes"]` (también las vacías); cada página → `carpeta: "Ventas/Clientes"`. Solo organizan el editor: no cambian rutas, menú ni permisos, y el runtime las ignora. Mover una página solo toca su fichero (una página, un documento).

## 0.3 — 2026-12-09 (versión actual) — eventos al estilo Velneo

Cambio mayor con **migración automática**. Diseño: `claude/EVENTOS-Y-CODIGO.md`, `claude/CODIGO-HIBRIDO.md`, `claude/CATALOGO-COMANDOS.md`.

- **Añadido en cada página:**
  - `manejadores`: `{ ID: { nombre?, lenguaje: "velneo", instrucciones: [...] } }`. El ID va en MAYÚSCULAS, como en Velneo.
  - `conexiones`: `[{ control, subcontrol?, senal, manejador }]`. `control: ""` es la página. Hay una conexión por control + señal.
  - `variables`: `{ NOMBRE: { inicial? } }`. Son variables de página que comparten sus manejadores.
- **Instrucción:** `{ cmd, desactivada?, ...parámetros }`, con las subramas (`cuerpo`, `siOk`/`siError`, `si`/`no`) dentro.
  - Las líneas hermanas siguen el orden de Velneo: «Si / Si no si / Si no» e «Intentar / Si falla / Al final».
  - Hay 38 comandos de la tanda 1 (`modelo/src/eventos/serie.ts`). Cada uno trae su texto Velneo y su vista TypeScript.
- **Señales:**
  - Página: `alCargar`.
  - Botón: `alPulsar`.
  - Ficha: `antesDeGuardar` (cancelable), `alGuardar`, `antesDeEliminar` (cancelable) y `alEliminar`.
  - Rejilla: `alPulsar` con `subcontrol` = id de la acción de fila.
- **Fórmulas:** se pueden usar variables locales y de página **sin prefijo** (MAYÚSCULAS).
- **Retirado:**
  - `nodo.eventos`.
  - Las props `alGuardar` y `alEliminar` del formulario.
  - `alPulsar` de cada acción de fila.
  - Las acciones en línea (`{ accion: … }`).
- **Migración:** las acciones pasan a manejadores y conexiones, y no se pierde nada.
  - `nodo.eventos.alPulsar` → manejador `<NODO>_AL_PULSAR` + conexión.
  - `alGuardar`/`alEliminar` del formulario → `<FICHA>_AL_GUARDAR`/`…_AL_ELIMINAR`.
  - Acción de fila `editar` de `rejilla` → `REJILLA_EDITAR`.
  - Cada acción pasa a su comando: `aviso` → `notificar`, y `ejecutarProceso` conserva `siOk`/`siError`.
- **Cambio de comportamiento:**
  - Los manejadores se ejecutan **en el navegador**.
  - Lo que toca el servidor (procesos, variables de sesión) pasa por una lista blanca. Solo se ejecuta una instrucción que existe en la definición, en un manejador alcanzable desde una conexión que el rol puede ver.
  - Al navegador solo llegan los manejadores que el rol puede disparar.

### 0.3 · añadido (2026-12-13) — maquetación (lienzo, tanda 1)

- Componente `layout`.
- Propiedades comunes opcionales:
  - `tamano: {ancho?, alto?, columnas?}`, donde una medida es `"auto"`, un número de px o `"N*"`;
  - `posicion: {x, y}`.
- Es un cambio menor que no requiere migración.

### 0.3 · añadido (2026-12-13) — exportar la rejilla

- Props opcionales de `rejilla`:
  - `exportar` (por defecto true);
  - `rolesExportan`.

### 0.3 · añadido (2026-12-13) — personalización de la rejilla

- Props opcionales de `rejilla`:
  - `personalizacion` (por defecto `columnas`);
  - `rolesPersonalizan`;
  - `camposExcluidos`.
- Las preferencias de usuario **no** forman parte de la definición: van en el almacén de preferencias.

### 0.3 · añadido (2026-12-13) — formulario de búsqueda

- La fuente `busqueda` gana estas propiedades opcionales:
  - `tabla`;
  - `preguntar: {VAR: {etiqueta?, control?, obligatoria?, inicial?, opciones?}}`;
  - `rangos: [{desde, hasta, etiqueta?}]`;
  - `buscarAlAbrir` (por defecto true).
- Es un cambio menor que no requiere migración. Sin `preguntar`, se preguntan todas las variables no fijas.

### 0.3 · añadido (2026-12-13) — vistas y selección en la rejilla

- Props opcionales de `rejilla`:
  - `textoVistaPrincipal`;
  - `vistas: [{id, texto, fuente, roles?}]`;
  - `seleccion: ninguna | una | varias`;
  - `variableSeleccion`.
- Señal nueva `alCambiarSeleccion`.
- Es un cambio menor que no requiere migración.

### 0.3 · añadido (2026-12-09) — filtros del usuario en la rejilla

- Props opcionales de `rejilla`:
  - `busquedaRapida: string[]`;
  - `filtrosUsuario: (string | {campo, titulo?, control?})[]`;
  - `ordenUsuario: string[]`.
- Es un cambio menor que no requiere migración.

### 0.3 · añadido (2026-12-09) — variables con tipo, listas y JSON

Cambio menor dentro de 0.3, que aún no ha salido. Decisiones de Frankie:
- las variables locales se declaran siempre, como en Velneo;
- dentro de listas y JSON se lee solo con funciones;
- los nombres de las funciones van en inglés.

- **Añadido:**
  - **Manejador:** `variables: { NOMBRE: { tipo, elemento?, tabla?, nombre? } }`, sus variables locales declaradas. Empiezan vacías de su tipo.
  - **Variables de la página:** llevan `tipo`, `elemento` y `tabla`. Si no tienen tipo, son texto.
  - **Tipos:** `texto`, `numero`, `fecha`, `hora`, `fechaHora`, `booleano`, `lista` (con `elemento`), `objeto` (JSON), `registro` y `listaRegistros` (con `tabla`).
  - **Fórmulas:** los valores pueden ser listas y objetos.
  - **25 funciones nuevas:**
    - listas: `listNew`, `listCount`, `listGet`, `listAppend`, `listInsert`, `listRemove`, `listIndexOf`, `listContains`, `listJoin`, `listSplit`, `listSlice`, `listField`, `listSum`, `listMax`, `listMin`, `listSort`, `listUnique`;
    - JSON: `objNew`, `jsonParse`, `jsonStringify`, `jsonGet`, `jsonSet`, `jsonRemove`, `jsonHas`, `jsonKeys`, `typeOf`.
  - **Comandos:** Añadir a lista, Quitar de lista, Poner propiedad, Ordenar lista y Filtrar lista.
- **Validador:**
  - Variable sin declarar → error.
  - Asignar una lista u objeto a una variable simple, o al revés → error.
  - La variable de «Para» tiene que ser Número, y «Para cada» tiene que recorrer una lista.
  - `PEDIDO.cliente` → error que propone usar `jsonGet(PEDIDO, 'cliente')`.
  - Una local con el mismo nombre que una de la página → error.
- **Ejecución:**
  - Al asignar, el valor se convierte al tipo declarado, como en Velneo.
  - Las listas y los objetos llegan a los procesos como texto JSON.
  - Límite de 1.000.000 de caracteres por lista u objeto.


### 0.3 · añadido (2026-12-16) — reglas de datos (aislamiento por diseño)

Cambio menor (solo añade), dentro de 0.3.

- **Añadido en `app.json`:** `reglasDatos`, por tabla: `{ filtros: FiltroFuente[], alta: { CAMPO: fórmula }, exentos: [roles], descripcion? }`.
  - El servidor la aplica a **toda** lectura y escritura de esa tabla, la pida quien la pida (listas, fichas, combos, indicadores, gráficos, líneas, exportar, imágenes, búsquedas con tabla).
  - Las fórmulas solo pueden usar el usuario (`usuario.id`, `usuario.rol`, `usuario.nombre`) y la sesión (`$VARIABLE`).
  - Si un valor queda vacío, la regla no deja ver ni grabar nada (falla cerrada).
  - Los «igual a» de los filtros también se imponen en las altas.
- **Validador:** comprueba tabla, campos, roles exentos y fórmulas.
  - Con reglas, una fuente de búsqueda tiene que decir su `tabla`; sin ella, el servidor no la ejecuta.
  - Avisa si una regla usa la sesión y la app no tiene login.
- **Migración:** ninguna.

### 0.3 · añadido (2026-12-19) — tema y sistema de diseño

Cambio menor (solo añade), dentro de 0.3. Diseño: `claude/ESTILOS.md`.

- **Añadido en `app.json › tema`:** `sistema` (id de un sistema de diseño: de serie `vframe-…` o propio en `temas/<id>.json`), `colores.claro` / `colores.oscuro` (11 colores), `tipografia` (`familia`, `titulos`, `tamano`), `forma` (`radio`, `sombra`), `densidad`, `cabecera`, `menu`, `modo` (claro, oscuro, automático), `logo`, `favicon` (en `recursos/`) y `componentes` (propiedades por defecto de cada tipo de componente; el nodo manda).
- **Añadido:** formato `SistemaDiseno` (`id`, `nombre`, `descripcion` + los mismos campos) para los ficheros de `temas/`.
- **Sigue valiendo:** el tema antiguo (`base`, `colorPrincipal`), que se lee como retoque del principal.
- **Al publicar:** la versión lleva el tema resuelto, sin `sistema`.
- **Migración:** ninguna.

### 0.3 · añadido (2026-12-20) — Procesar rejilla y Modificar campo

Cambio menor (solo añade), dentro de 0.3. Diseño: `claude/PROCESAR-REJILLA.md`.

- **Añadido:** comando `procesarRejilla` (`control`, `fichas`: `enCurso` | `seleccionadas` | `todas`; subramas `cuerpo`, `siOk`, `siError`) y comando `modificarCampo` (`valores`: campo → fórmula; solo dentro del `cuerpo` de un `procesarRejilla`).
- **Cambiado (validador):** en un comando con bucle, solo la subrama `cuerpo` cuenta como bucle (antes también sus otras subramas).
- **Migración:** ninguna.

## 0.4 (2026-12-20) — «Si falla» sigue con la línea siguiente

Cambio de comportamiento, con migración. Decisión de Frankie (`claude/AUDITORIA-COMANDOS.md` §1.3).

- **Cambiado:**
  - tras ejecutar «Si falla», el manejador **sigue con la línea siguiente**, como en Velneo; para parar, «Finalizar» dentro;
  - un permiso negado (código `cancelado`) va a «Si cancela» si el comando la tiene.
- **Añadido:** ramas en 22 comandos (§1.2 de la auditoría): «Si falla» donde puede fallar, «Si existe / Si no existe», «Si hay fila / Si no hay fila», «Si la hay / Si no la hay», «Si va bien», «Si no da permiso».
  - Todo comando que declara «Si falla» la usa también para los fallos que no trata él mismo.
  - Los errores de sus otras ramas no van a ella.
- **Validador:** avisa si «Si falla» no termina y lo de abajo usa lo que deja el comando.
- **Migración 0.3 → 0.4 (`migracion-0.4.ts`):** a cada «Si falla» con contenido que no acabe ya en Finalizar, Cancelar, Lanzar error, Cerrar sesión o Recargar se le añade «Finalizar». Así todo hace lo mismo que antes.

### 0.4 · añadido (2026-12-20) — Velneo de uso diario (tanda 2)

Cambio menor (solo añade). Diseño: `claude/AUDITORIA-COMANDOS.md` §4.

- **Añadido (comandos):** `eliminarFicha` (solo dentro de Procesar), `abrirFichaRejilla`, `dispararSenal`, `cambiarTexto`, `destacarControl`, `estadoControl`, `pegar`, `estadoConexion`, `cambiarEmpresa`, `cambiarRol`.
- **Cambiado:** `modificarCampo` vale también en un manejador de formulario (ficha abierta), no solo dentro de Procesar.
- **Añadido (rejilla):** `modificarEnBloque` (lista de campos), `rolesModificanEnBloque`, `quitarSeleccionadas`, `soloSeleccionadas`.
- **Añadido (señal de página):** `alCambiarConexion`.
- **Migración:** ninguna.

### 0.4 · añadido (2026-12-21) — campos de maestros

Cambio menor (solo añade). Diseño: `claude/PLAN-VERSION-INTERNA.md` §2, `claude/HALLAZGOS-INSPECTOR-V38.md`.

- **Añadido:** `#PUNTERO.CAMPO` en las fórmulas (`#FAM.NAME`, hasta 3 maestros encadenados; de una tabla estática, `.ID` y `.NAME`). Lo resuelve el servidor leyendo los maestros por clave.
- **Añadido:** columnas de rejilla de un maestro (`"FAM.NAME"`), con título «Familia › Nombre». No se ordenan ni se filtran desde la cabecera.
- **Cambiado:** el validador comprueba esas rutas con el esquema (inspector): puntero, tabla publicada y campo final. Antes solo avisaba de que no estaba disponible.
- **Cambiado:** el validador comprueba los `#CAMPO` del valor de «Etiqueta y valor».
- **Migración:** ninguna.

### 0.4 · añadido (2026-12-21) — líneas desde plurales y comandos de maestros

Cambio menor (solo añade).

- **Añadido (comandos):**
  - `leerMaestro` (Leer ficha de maestro): `puntero`, `tabla`, `campos`, `variable`; ramas «Si existe», «Si no existe» y «Si falla»;
  - `cargarPlurales` (Cargar plurales): `plural`, `tabla`, `campoEnlace`, `valorEnlace` (`#ID` por defecto), `orden`, `campos`, `limite`, `variable` y `total`; ramas «Con la lista» y «Si falla».
- **Añadido (declaración de comando):** `completar(i, {esquema, tabla})`. El editor rellena la tabla del maestro o del plural al elegir el puntero o el plural, y así lo que se pide a Velneo queda en la definición.
- **Añadido (asistente):** `PlanAsistente.lineas` (plurales elegidos), `lineasPropuestas` y `nodoLineas`. Las líneas son subrejillas enlazadas por la primera parte del índice del plural.
- **Migración:** ninguna.

### 0.4 · añadido (2026-12-27) — ficheros: disco del servidor y documentos

Cambio menor (solo añade), dentro de 0.4. Diseño: `claude/DISCO-VIRTUAL.md`.

- **Añadido en `app.json`:** `documentos` = `{ maximoMB (7), tablaTemporal ("FWK_DISCO_TMP"), destinos, porDefecto }`. Destinos: `{ tipo: "disco", proceso ("FWK_DISCO"), carpetas: { NOMBRE: { leer, escribir, borrar, descripcion? } } }` o `{ tipo: "proceso", subir, bajar, borrar?, permisos }` (gestor documental de la solución). Roles por id; `"*"` = todos.
- **Componentes:** `exploradorDisco` (carpeta, subcarpeta, navegar, permitir subir/crear/renombrar/eliminar, tipos, máximo; señales `alElegirFichero` y `alSubir` con #RUTA, #NOMBRE, #BYTES, #MODIFICADO, #DIRECTORIO) y `documentos` (tabla de documentos y sus campos, valores al añadir, destino, carpeta, `plantillaRuta` con {tabla}, {clave}, {nombre}, {base}, {ext}, {fecha}, {hora}, {aleatorio}; señal `alCambiarDocumentos`).
- **Comandos (carpeta «Velneo › Disco del servidor»):** `subirAlDisco`, `bajarDelDisco`, `listarDisco`, `atributosDisco`, `moverEnDisco`, `eliminarDelDisco`, `crearDirectorioDisco`. Rutas relativas a la carpeta. Subrama `siNoExiste` donde aplica.
- **Props del editor:** `prop.destinoFicheros`, `prop.carpetaDisco`.
- **Esquema (`esquema.lock.json`):** `disco` (carpetas de FWK_DISCO.js: existe, instancias) y `idRef` por tabla (del inspector).
- **Esbozo de la IA:** `documentos` (se mezcla con lo que haya) y `js` en cada proceso necesario (el proceso como script JavaScript para pegar).
- **Migración:** ninguna.

### 0.4 · añadido (2026-12-27) — plan de la app

Cambio menor (solo añade), dentro de 0.4. Diseño: `claude/IA-APP-COMPLETA.md` §4.

- **Añadido en `app.json`:** `plan` = `{ objetivo?, personas: [{ rol, tareas[], dispositivo? }], modulos: [{ id, titulo, icono?, roles[], paginas: [{ id, titulo, tipo, tabla?, para? }] }], inicios?: { rol: página }, origen? }`. Tipos de página: `lista`, `ficha`, `listaFicha`, `panel`, `inicio`, `libre`. El runtime lo ignora.
- El estado (hecha, pendiente, para la IA) no se guarda: sale de si la página existe.
- El validador solo da **avisos** del plan (roles, tablas, «para», páginas repetidas, inicios).
- Las plantillas de página («Nueva página») pasan del editor al modelo (`plantillas-pagina.ts`).
- **Migración:** ninguna.

### 0.4 · añadido (2026-12-27, noche) — P3: componentes de negocio y personalizados

Cambio menor (solo añade), dentro de 0.4. Diseño: `claude/IA-APP-COMPLETA.md` §6.

- **Componentes de serie nuevos** (`componentes-negocio.ts`):
  - `calendario` (fuente lista, campoInicio, campoFin?, titulo, detalle, color, vista, vistaMovil, horas, finDeSemana, maximoRegistros, enlace). Señales `alPulsarEvento`, `alPulsarDia` (#FECHA, #HORA) y `alMover` (#FECHA_NUEVA, #FIN_NUEVA). Lee de Velneo solo el rango de la vista (`between`).
  - `lineaEstados` (campo de la ficha o fórmula, estados «valor:texto» o los de la tabla estática, aparte, pulsar, confirmar). Señal `alElegirEstado` (#ESTADO_NUEVO, #ESTADO_ANTERIOR).
  - `arbol` (fuente lista, campoPadre o el puntero a sí misma, titulo, detalle, icono, abiertos, buscador). Señal `alElegir`.
  - `actividad` (cambios de la auditoría de VFRAME de la ficha, sin valores; notas de una fuente con campoTexto/Fecha/Autor). Señal `alEnviarNota` (#TEXTO).
  - `firma` (etiqueta, pedirNombre, texto legal, campoImagen). Señal `alFirmar` (#FIRMA en PNG, #FIRMANTE, #FECHA_FIRMA).
- **Añadido en `app.json`:**
  - `componentes`: componentes propios de la app. `compuesto` (contenido con componentes de serie, `{{prop}}` en sus textos, manejadores y conexiones internos, señales `desde` un componente de dentro) o `html` (html, css, js, alto; corre en un marco aislado sin red). Propiedades tipadas (texto, numero, booleano, formula, fuente con `campos`, campo, opciones, icono).
  - `comandos`: comandos propios (parámetros, variables, salida, instrucciones).
  - `pendientesVelneo`: procesos y cambios que pidió la IA y aceptó el desarrollador.
- **Nodo `propio`** (`componente`, `valores`) y **comando `comandoPropio`** (`comando`, `argumentos`, `variable`).
- Al cargar, los compuestos se expanden a componentes de serie y los comandos pasan a ser manejadores `CMD_<ID>` en cada página. La lista blanca del servidor los sigue.
- **Esbozo de la IA:** `componentesNuevos` y `comandosNuevos` (`porQue` + `definicion`). Las preguntas pueden traer opciones.
- **Migración:** ninguna.

## 0.4 — 2026-12-29 (menor) — tablas nuevas en el plan

**Añadido**
- `plan.tablasNuevas`: tablas que hay que crear en Velneo (`id`, `nombre`, `singular`, `tipo`, `para`, `campos` con tipo `codigo|alfa|numero|fecha|fechaHora|hora|booleano|textoLargo|imagen|binario|puntero|estatica`, longitud, decimales, tabla enlazada, contenido inicial; `indices`; `plurales`). VFRAME las convierte en tareas paso a paso para vDevelop. Sus listas y fichas quedan en estado `esperaVelneo` hasta que la tabla existe.

## 0.4 — 2026-12-29 (menor) — listas reutilizables

**Añadido**
- `app.json › listas`: objetos Lista (`nombre`, `tabla`, `descripcion`, `campoClave`, `entradas`, `columnas`, `carga`, `buscar`, `filtros`, `vistas`, `fila{abrir,seleccion,exportar}`, `pagina`, `medida`, `origen`). La `carga` es obligatoria: `filtro` | `busqueda` | `indice` | `buscarPrimero` | `todo`.
- Nodo `lista` (`lista`, `entradas`, `titulo`, `vista`): al cargar se expande en una `rejilla` con el mismo id, sus fuentes (`<id>` y `<id>_<vista>`) y el manejador `<ID>_ABRIR` (botón «Abrir» y doble clic).
- Fuente `lista`: `esperarBusqueda` (no llama a Velneo hasta que el usuario busca o filtra).
- Rejilla: `mostrando` y `listaOrigen` (los pone la expansión); en cada vista, `mostrando`.
- Esbozo de la IA: `listasNuevas`.
- **Migración:** ninguna. Una app sin `listas` sigue igual.

## 0.4 — 2026-12-29 (menor) — contextos de datos y lógica de negocio

**Añadido**
- `app.json › contextos`: subconjuntos de una tabla (`nombre`, `singular`, `tabla`, `filtros`, `alta`, `campos{importan,sobran,motivos}`, `carga{busqueda}`, `descripcion`, `origen{tipo,pista}`, `revisar[]` con `valor` o `campoNuevo`).
- `Pagina.contextos` y `Lista.contexto`: el servidor aplica los contextos de la página como reglas de la petición (AND con las reglas de datos). Un contexto que espera un campo o un valor queda cerrado.
- `app.json › vocabulario`: ampliación del vocabulario de negocio (dominio → pistas, campos, contrarios).
- `app.json › logica`: reglas del desarrollador (`id`, `texto`, `ambito{tabla|contexto|rol}`, `efecto`, `activa`, `origen`). Efectos: `camposImportan`, `camposSobran`, `campoObligatorio`, `valorInicial`, `cargaInicial`, `componente`, `accionPrincipal`, `requiereVelneo`.
- Plan: en cada página, `de` (pista del contexto) y `contexto`.
- Esbozo de la IA: `contextosNuevos` y `logicaNueva`.
- `ContextoValores.contextosDatos`: solo lo pone el servidor; no se ve en las fórmulas.
- **Migración:** ninguna.

## 0.4 — 2026-12-30 (menor) — ficha ERP y tema por defecto

**Añadido**
- `formulario.props.disposicion`: `"simple"` (por defecto, la ficha de siempre) o `"erp"`:
  - cabecera fija con el título del registro, «Cambios sin guardar», Guardar (Ctrl+S) y «⋯» con Eliminar;
  - identificación arriba y «Más datos» plegado;
  - las líneas, la actividad y los documentos en pestañas;
  - los botones `variante: "principal"` en la barra.
- `formulario.props.campoTitulo`: el campo del registro que da el título de la ficha ERP.
- Común a todos los nodos: `seccion` (`identificacion`, `importa` o `mas`). Solo tiene efecto en los hijos directos de una ficha ERP; sin él, «importa».
- Las fichas nuevas (asistente, plantillas e IA) salen en disposición ERP. Las existentes no cambian.
- Tema de serie `vframe` (grafito y coral, cabecera clara y menú oscuro), el primero de la lista: es el que ven las apps **sin** `tema.sistema`.
  - Los demás sistemas siguen montándose sobre el azul de antes (`vframe-azul`), que sigue disponible.
- **Migración:** ninguna. **Ojo:** una app sin sistema de diseño elegido pasa del azul al grafito y coral. Quien quiera el de antes elige «Azul VFRAME» en Estilo.

## 0.4 — 2026-12-30 (menor) — barra de la lista

**Añadido**
- `rejilla.props.textoNuevo` y `lista.props.textoNuevo`: el botón principal de la barra. La expansión de la lista lo pasa a la rejilla.
- Señal `alNuevo` («Al pulsar «Nuevo»») en la rejilla y en el nodo lista.
- `ColumnaLista` (objeto) admite `total` (`suma`, `media`, `cuenta`, `minimo` o `maximo`).
- **Migración:** ninguna.

## 0.4 — 2026-12-30 (menor) — IA en contexto (esbozo)

**Añadido** (formato del esbozo de la IA, no de la app)
- Retoque `{"tipo":"manejador","pagina","manejador","variables"?,"instrucciones"}`: las líneas completas de un manejador que ya existe; las variables se suman a las suyas.
- `AmbitoIA` (`app`, `pagina` o `manejador`), y en el registro de la IA el campo `ambito` (solo el tipo).
- **Migración:** ninguna. Las apps no cambian.

## 0.4 — 2026-12-30 (menor) — IA en contexto: componente y fórmula (esbozo)

**Añadido** (formato del esbozo y de la petición a la IA; las apps no cambian)
- `AmbitoIA` admite `nodo` (`pagina`, `nodo`) y `formula` (`para`, `actual`, `tabla`, `campos`, `variables`, `pagina` opcional).
- Herramienta `proponer_formula` (`formula`, `explicacion`) para el ámbito fórmula.
- Petición con `modo: "explicar"`: solo texto.

**Cambiado**
- Los retoques `fuente` y `variable` se validan con su esquema y rellenan los valores por defecto.
- **Migración:** ninguna.

## 0.4 — 2026-12-30 (menor) — Comandos: nombres de Velneo y bloques

**Cambiado** (catálogo de comandos; el formato de las apps no cambia: las instrucciones se guardan por `cmd`, no por nombre)
- 57 comandos usan como `nombre` su nombre exacto de Velneo (If, Else, For, Interfaz: mostrar…); el anterior queda en `alias`. El texto de cada línea empieza por el nombre nuevo.

**Añadido**
- `LineaTexto.hueco`: fila del editor para el cuerpo vacío de un bloque (no sale en el texto Velneo).
- `dondeAnadir`, `cuerpoDeBloque`, `meterEnBloque`, `sacarDeBloque` (edición de bloques).
- **Migración:** ninguna.

## 0.5 — 2026-12-30 (mayor dentro de 0.x) — For como el de Velneo

**Cambiado**
- Instrucción `para` (For): `{ variable, desde, hasta, paso? }` → `{ variable, desde (valor inicial), condicion, paso? (incremento, 1 por defecto) }`. Se repite mientras se cumpla `condicion`.
- **Migración 0.4 → 0.5:** `hasta: H` → `condicion: "VAR <= (H)"` (o `>=` si `paso` es un número negativo literal). Si `paso` es una fórmula, aviso para revisar.

## 0.5 — 2026-12-30 (menor) — Historial de documentos y presupuesto de IA por persona

**Añadido** (el formato de las apps no cambia)
- `historial.ts`: `documentosCambiados`, `reconstruirEn`, `deshacerGuardados`, `operacionesHacia`, `nombreDocumento`; tipos `AppJson`, `GuardadoHistorial`, `CambioDocumento`.
- `LimitesIA.personaEUR` (tope diario de IA por persona, `VFRAME_IA_PERSONA_EUR`, 5 € por defecto).
- **Migración:** ninguna.

## 0.5 — 2026-12-31 (menor) — Propuestas de cambio

**Añadido** (el formato de las apps no cambia)
- `propuestas.ts`:
  - `Propuesta`, `nuevaPropuesta`, `idPropuesta`, `actualizarPropuesta`, `appConPropuesta`;
  - `fusionarPropuesta` (a tres bandas, con `Choque` y `Elecciones`), `choquesDePropuesta`, `textoRuta`;
  - `propiedadesCambiadas`, `eventosCambiados`, `diferenciaTexto`.
- `historial.ts` exporta `leerDoc`, `ponerDoc` e `igualContenido`.
- `EntradaDiario.propuesta?`: el guardado fue en una propuesta, no en la app.
- **Migración:** ninguna. Las propuestas guardan su `modelo` y se migran al leerlas si cambia el formato.

## 0.5 — 2027-01-01 (menor) — Informes de la app

**Añadido**
- `App.informes` (`app.json › informes`): informes por bandas (INFORMES-DISENO.md). Esquema en `informes/esquema.ts`: `Informe`, `BandaInforme`, `GrupoInforme`, `VariableInforme`, `TablaInforme`, `FuenteInforme` (lista, registro, búsqueda, proceso), `ParametroInforme`, `EstiloInforme`, `FormatoInforme`, `PaginaInforme`.
- `expandirTabla`, `construirDocumento` (documento lógico), `paginar` y `maquetarBanda`, `htmlPaginas`, `documentoHtmlInforme`, `cssTexto` y `cssInforme`, `validarInformes`, `informeDeTabla`, `datosDeMuestra` y `camposDeInforme`, `formatearValor`, `informesDeApp`.
- Comando `informeApp` («Informe de la app»: informe, parámetros, destino ver o imprimir) y los controles `informe` y `parametrosInforme`.
- **Migración:** ninguna (solo se añade; una app sin `informes` no cambia).

## 0.5 — 2027-01-01 (menor) — Informes con varias fuentes

**Añadido**
- `BandaInforme.listas: SubLista[]`. Cada `SubLista` lleva `id`, `fuente`, `vinculo?` (`campo`, `valor`), `titulo?`, `sangria`, `tabla`, `sinDatos?` y `separacion`.
- Raíz de fórmula `padre` (la fila de la banda, dentro de una lista).
- `piezasTabla`, `anchoUtil`, `listasDe`, `ESTILOS_TABLA`; `bandasDe` dice si cada banda tiene fila (`conFila`).
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — Informes: exportar, lotes

**Añadido**
- `tablaDeDocumento`, `csvDeTabla`, `xlsxDeTabla` (informes/exportar.ts); `crearZip` y `crc32` pasan al modelo.
- El elemento de texto resuelto lleva `crudo` (el número sin formatear).
- Comando `informeApp`: destinos `pdf`, `excel` y `csv`; un parámetro que da una lista es un lote.
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — IA de informes, asistentes, contextos

**Añadido**
- `Informe.contextos` (contextos de datos que se aplican al leer sus fuentes). El validador recibe los contextos de la app.
- `sistemaInformes`, `contextoInformeIA`, `HERRAMIENTA_INFORME`, `juzgarInforme` (informes/ia.ts).
- `fichaDeTabla`, `documentoDeTablas`, `lineasPosibles` (asistentes).

**Cambiado**
- Fórmulas: `leerRuta` encuentra una clave con puntos en cualquier nivel del contexto (`datos.cabecera.CLT.NAME` con el maestro ya resuelto). Antes solo en la raíz. Lo que ya funcionaba sigue igual.
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — Etiquetas, códigos, imagen de un campo, marca de agua

**Añadido**
- Elemento de informe `codigo` (formato de `FORMATOS_GENERAR`, `valor`, `textoLegible`).
- `ElementoImagen.origen` admite `"campo"` con `valor` (un campo objeto). Sin `origen`, sigue siendo `"logo"`.
- `pagina.etiquetas` (columnas, filas, ancho, alto, separacionH/V, empezarEn, copias, orden) y `pagina.marcaAgua`.
- `completarDocumentos` y `PintoresInforme`; `etiquetasDeTabla` y `PLANTILLAS_ETIQUETAS`.
- Documento lógico: `etiquetas`, `marcaAgua` y los elementos resueltos `codigo` e `imagen.objeto`.
- **Migración:** ninguna. Todo lo que ya había valida igual.

## 0.5 — 2027-01-02 (menor) — Gráficos, tablas cruzadas y subinformes

**Añadido**
- Elemento de informe `grafico` (grafico, fuente, categoria, series[], orden, maximo, titulo, leyenda, etiquetas, formato).
- `BandaInforme.cruzadas[]` (TablaCruzada) y `BandaInforme.subinformes[]` (SubInforme: informe, parametros, sangria, separacion).
- `EntornoInforme.subinformes`, `profundidad` y `cadena`; `DocumentoLogico.pendientes`; `pivotar`, `opcionGrafico`, `svgDeGrafico`, `PintoresInforme.grafico`.
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — Personalización de informes y estilo de la casa

**Añadido**
- `Informe.personalizable` (columnas, filtros, orden, textos, logo, compartir).
- `PreferenciasInforme`, `PersonalizacionCompartida`, `limpiarPreferenciasInforme`, `personalizarInforme`, `literalFormula`.
- Tema y sistema de diseño: `informes` (estilo de la casa de los informes); `EstiloCasaInformes`, `aplicarEstiloCasa`, `estiloCasaDe`, `estiloCasaDeTema`.
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — Textos de la documentación

**Añadido**
- `Pagina.ayuda` (AyudaPagina: texto, componentes, origen) y `App.guias` (GuiaApp: titulo, roles, resumen, pasos[{texto, pagina?, componente?}], origen).
- Documentación: `documentacionTecnica`, `documentoHtmlApp`, `documentacionUsuario`, `bloquesDeTexto`, `trozosNegrita`, `estaRevisado`, `validarTextosDocumentacion`; IA: `estructuraPaginaIA`, `estructuraRolIA`, `juzgarAyuda`, `juzgarGuia`, `HERRAMIENTA_AYUDA`, `HERRAMIENTA_GUIA`.
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — Capturas de la documentación

**Añadido**
- `AyudaPagina.captura` y `PasoGuia.captura` (`RutaCaptura`: solo `capturas/<nombre>.webp|png` de los recursos de la app).
- `BloqueDoc` de tipo `imagen` (recurso, alt); `documentoHtmlApp(doc, { src })` con `FuenteRecurso` (por defecto `/api/recurso/…`).
- **Migración:** ninguna.

## 0.5 — 2027-01-02 (menor) — Correos de las apps

**Añadido**
- `App.correos` (CorreosApp: rol, remitente, porMinuto, tabla, plantillas). `PlantillaCorreo`: nombre, tabla, asunto, cuerpo, responderA, adjunto (informe, parámetros, nombre, siFalla). Textos con `{{ fórmula }}` y formato opcional (`| moneda`, `| fecha`, `| numero:2`…).
- `componerCorreo`, `trozosPlantilla`, `rellenarTexto`, `direcciones`, `usosDePlantilla`, `datosDePlantilla`, `muestraCorreo`, `validarCorreos`, `ErrorCorreo`; constantes `TABLA_COLA_CORREO`, `REINTENTOS_CORREO`, `CERROJO_CORREO_MIN`, `CAMPOS_COLA_CORREO`.
- Comando `enviarCorreo` (carpeta «Comunicación», corre en el servidor) y controles `plantillaCorreo` y `datosCorreo`.
- Piezas de Velneo: `FWK_CORREO.js`, `TABLA_FWK_CORREO_COLA`, `scriptCorreo`, `pasosProcesoCorreo`, `VARIABLES_FWK_CORREO`.
- **Migración:** ninguna.
