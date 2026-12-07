# Bitácora de VFRAME

Una entrada por sesión de trabajo: qué se hizo, qué se decidió y qué queda. Lo más reciente, arriba.
Diseño y decisiones de fondo: documentos del proyecto (`claude/*.md`). Hoja de ruta: `claude/HOJA-DE-RUTA-FASE-1.md`.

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
