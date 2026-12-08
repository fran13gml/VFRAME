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

## 0.2 — 2026-12-07 (versión actual)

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
