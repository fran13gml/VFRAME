# Bitácora de VFRAME

Una entrada por sesión de trabajo: qué se hizo, qué se decidió y qué queda. Lo más reciente, arriba.
Diseño y decisiones de fondo: documentos del proyecto (`claude/*.md`). Hoja de ruta: `claude/HOJA-DE-RUTA-FASE-1.md`.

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
