-- Velella · almacén en PostgreSQL (NUBE-MINIMA.md §7). Lo aplica el papel dueño, nunca vframe_app.
-- Todas las tablas llevan `espacio` y seguridad por fila: cada consulta solo ve las filas del espacio fijado en la
-- transacción (SET LOCAL vframe.espacio). Sin espacio fijado no se ve nada.

CREATE TABLE espacios (
  id uuid PRIMARY KEY,
  nombre text NOT NULL,
  creado timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE apps (
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^[a-z0-9][a-z0-9-]*$'),
  nombre text NOT NULL,
  creada timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espacio, id)
);

-- app.json y cada página o formulario: un documento, con su revisión (concurrencia optimista).
CREATE TABLE documentos (
  espacio uuid NOT NULL,
  app text NOT NULL,
  doc text NOT NULL CHECK (doc = 'app' OR doc ~ '^pagina:[a-z][a-zA-Z0-9_]*$'),
  contenido jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  actualizado timestamptz NOT NULL DEFAULT now(),
  autor text,
  PRIMARY KEY (espacio, app, doc),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE esquemas (
  espacio uuid NOT NULL,
  app text NOT NULL,
  contenido jsonb NOT NULL,
  actualizado timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espacio, app),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

-- Conexión de desarrollo y tokens de destinos: cifrados (AES-256-GCM, clave maestra solo en el servidor).
CREATE TABLE secretos (
  espacio uuid NOT NULL,
  app text NOT NULL,
  nombre text NOT NULL CHECK (nombre ~ '^[A-Za-z_][A-Za-z0-9_]*$'),
  valor bytea NOT NULL,
  PRIMARY KEY (espacio, app, nombre),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE destinos (
  espacio uuid NOT NULL,
  app text NOT NULL,
  id text NOT NULL,
  nombre text NOT NULL,
  url text NOT NULL,
  orden integer NOT NULL DEFAULT 0,
  PRIMARY KEY (espacio, app, id),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE versiones (
  espacio uuid NOT NULL,
  app text NOT NULL,
  version integer NOT NULL,
  paquete jsonb NOT NULL,
  PRIMARY KEY (espacio, app, version),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE recursos (
  espacio uuid NOT NULL,
  app text NOT NULL,
  ruta text NOT NULL,
  datos bytea NOT NULL,
  PRIMARY KEY (espacio, app, ruta),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE diario (
  espacio uuid NOT NULL,
  app text NOT NULL,
  n bigserial,
  cuando timestamptz NOT NULL,
  autor text NOT NULL,
  entrada jsonb NOT NULL,
  PRIMARY KEY (espacio, app, n),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);
CREATE INDEX diario_cuando ON diario (espacio, app, cuando);

CREATE TABLE historial (
  espacio uuid NOT NULL,
  app text NOT NULL,
  n bigserial,
  cuando timestamptz NOT NULL,
  autor text NOT NULL,
  guardado jsonb NOT NULL,
  PRIMARY KEY (espacio, app, n),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);
CREATE INDEX historial_cuando ON historial (espacio, app, cuando);

CREATE TABLE registro_ia (
  espacio uuid NOT NULL,
  app text NOT NULL,
  n bigserial,
  cuando timestamptz NOT NULL,
  autor text,
  entrada jsonb NOT NULL,
  PRIMARY KEY (espacio, app, n),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);
CREATE INDEX registro_ia_cuando ON registro_ia (espacio, app, cuando);
CREATE INDEX registro_ia_autor ON registro_ia (espacio, autor, cuando);

CREATE TABLE propuestas (
  espacio uuid NOT NULL,
  app text NOT NULL,
  id text NOT NULL,
  contenido jsonb NOT NULL,
  actualizada timestamptz NOT NULL,
  PRIMARY KEY (espacio, app, id),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE equipo (
  espacio uuid NOT NULL,
  app text NOT NULL,
  ajustes jsonb NOT NULL,
  PRIMARY KEY (espacio, app),
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);

CREATE TABLE temas (
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  id text NOT NULL,
  contenido jsonb NOT NULL,
  PRIMARY KEY (espacio, id)
);

CREATE TABLE firma (
  espacio uuid PRIMARY KEY REFERENCES espacios(id) ON DELETE CASCADE,
  privada bytea NOT NULL
);

-- Seguridad por fila: el espacio de la transacción. current_setting(..., true) da NULL si no se fijó: no ve nada.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['apps','documentos','esquemas','secretos','destinos','versiones','recursos','diario','historial','registro_ia','propuestas','equipo','temas'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY por_espacio ON %I USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid) WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid)$p$, t);
  END LOOP;
END $$;
ALTER TABLE espacios ENABLE ROW LEVEL SECURITY;
ALTER TABLE espacios FORCE ROW LEVEL SECURITY;
CREATE POLICY por_espacio ON espacios USING (id = nullif(current_setting('vframe.espacio', true), '')::uuid) WITH CHECK (id = nullif(current_setting('vframe.espacio', true), '')::uuid);
ALTER TABLE firma ENABLE ROW LEVEL SECURITY;
ALTER TABLE firma FORCE ROW LEVEL SECURITY;
CREATE POLICY por_espacio ON firma USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid) WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);

-- El papel con el que trabaja el editor: sin BYPASSRLS ni ser dueño de las tablas.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vframe_app') THEN
    CREATE ROLE vframe_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO vframe_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vframe_app;
