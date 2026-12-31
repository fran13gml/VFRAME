#!/bin/bash
# Primera vez que arranca PostgreSQL (base vacía): el usuario del editor, sin privilegios.
# Las tablas y vframe_app las crea `npm run nube -- migrar`; aquí se deja vframe_app creado para poder darlo ya.
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v clave="$PG_CLAVE_EDITOR" <<'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vframe_app') THEN
    CREATE ROLE vframe_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
CREATE ROLE vframe_editor LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
ALTER ROLE vframe_editor PASSWORD :'clave';
GRANT vframe_app TO vframe_editor;
SQL
