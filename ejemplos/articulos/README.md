# Ejemplo: artículos

Caso de prueba del framework (no es una app de negocio): una página con la rejilla de `ART_M`,
miniaturas de `IMG`, un botón "Nuevo artículo", y por fila "Editar" y "Probar proceso" (`FWK_PRUEBA`).
La ficha (`/articulo` para alta, `/articulo/5` para editar) permite crear, modificar y eliminar.

El perfil del rol `admin` necesita en `ART_M` permiso de lectura, alta, modificación y baja
(si falta alguno, el validador lo dice al arrancar).

Requisitos en la instancia: ruta "Apirest instancia", tabla `ART_M` (vERP) y el proceso de prueba `FWK_PRUEBA`
(variables `TXT` alfa y `NUM` numérica, acceso web).

```powershell
copy .env.example .env      # y rellena la clave
# esquema de la instancia para este ejemplo (desde la raíz del repo):
node packages/conector/dist/cli/velneo-esquema.js --salida ejemplos/articulos/esquema.lock.json --rol admin=VELNEO_KEY
```

## Activar el login (fase 1, tarea 5)

Sin el apartado `login` la app funciona sin pantalla de entrada, con el primer rol (modo desarrollo).
Para entrar con tu usuario de vERP:

1. Crea en Velneo los campos `FWK_*` y los procesos `FWK_LOGIN_INICIO`, `FWK_LOGIN`, `FWK_SESION_VALIDA`
   y `FWK_SESION_INICIO` (documento del proyecto `claude/VELNEO-LOGIN-PROCESOS.md`), y el perfil de login
   con su clave en `.env` como `VELNEO_KEY_LOGIN`.
2. Añade a `app.json`:

   ```json
   "login": { "apiKeyEnv": "VELNEO_KEY_LOGIN" },
   "sesion": { "variables": { "EMPRESA": { "tipo": "texto", "nombre": "Empresa" } } }
   ```

3. Vuelve a generar el esquema (así VFRAME sabe qué procesos tienen `FWK_USUARIO`).
4. Prueba en una fórmula: por ejemplo, en el texto del aviso del botón
   `'Velneo: ' + resultado.prueba.variables.TXT + ' · empresa ' + $EMPRESA + ' · ' + usuario.nombre`.
