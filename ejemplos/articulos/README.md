# Ejemplo: artículos

Caso de prueba del framework (no es una app de negocio): una página con la rejilla de `ART_M`,
miniaturas de `IMG` y un botón por fila que lanza el proceso `FWK_PRUEBA`.

Requisitos en la instancia: ruta "Apirest instancia", tabla `ART_M` (vERP) y el proceso de prueba `FWK_PRUEBA`
(variables `TXT` alfa y `NUM` numérica, acceso web).

```powershell
copy .env.example .env      # y rellena la clave
# esquema de la instancia para este ejemplo (desde la raíz del repo):
node packages/conector/dist/cli/velneo-esquema.js --salida ejemplos/articulos/esquema.lock.json --rol admin=VELNEO_KEY
```
