# Registro de cambios del formato de las apps (modelo)

Reglas: `claude/VERSIONADO.md` del proyecto. **Menor** = solo añade; **mayor** = con migración automática.
Mientras el formato esté en `0.x` (sin usuarios externos) se permiten cambios incompatibles, pero se escribe migración cuando hay apps que migrar.

Cada entrada: **Añadido** · **Obsoleto** · **Retirado** · **Migración**.

---

## 0.1 — 2026-12-07 (versión actual)

Primera versión numerada. Corresponde a lo implementado en la v0 del modelo y el runtime (el ejemplo de artículos).

- **Añadido:** `app.json` (roles, navegación, tema, `zonaHoraria`); páginas con ruta y fuentes `lista` / `registro` / `busqueda`; componentes `seccion`, `texto`, `rejilla` (columnas, `accionesFila`, miniaturas); acciones `ejecutarProceso`, `aviso`, `refrescar`, `navegar`; expresiones v0 (`$fila`, `$param`, `$resultado`, `$error`, plantillas `{{…}}`).
- **Cambio de numeración:** el ejemplo decía `"modelo": "1.0"`; pasa a `"0.1"` porque el formato aún no es estable (VERSIONADO.md §9).
- **Migración:** ninguna (punto de partida). El mecanismo existe (`migrarApp`, `prepararApp`) y se prueba con migraciones de prueba.

## 0.2 — en preparación

Previsto: fórmulas con sintaxis Velneo (`FORMULAS.md`) con migración de las expresiones v0; propiedades comunes (`roles`, `rolesEdicion`, `visibleSi`, `activoSi`, `soloLecturaSi`, `obligatorioSi`, `estiloSi`); `sesion` en `app.json`; mapa `componentes` con versión por componente.
