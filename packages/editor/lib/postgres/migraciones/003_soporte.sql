-- Velella · soporte (E4, NUBE-MINIMA.md §10): incidencias que llegan desde las apps publicadas, su conversación y el
-- canal (token) con el que cada runtime de producción habla con la nube. Lo aplica el papel dueño.

-- Un canal por app × destino. Solo la huella del token: con una copia de la base de datos no se puede suplantar a un
-- runtime. Se consulta por la huella (como las sesiones), sin espacio; lo demás lleva seguridad por fila.
CREATE TABLE canales_soporte (
  huella bytea PRIMARY KEY,
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  app text NOT NULL,
  destino text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  creado timestamptz NOT NULL DEFAULT now(),
  usado timestamptz,
  UNIQUE (espacio, app, destino)
);

CREATE TABLE incidencias (
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  numero integer NOT NULL CHECK (numero > 0),
  app text NOT NULL,
  destino text,
  titulo text NOT NULL CHECK (length(titulo) BETWEEN 1 AND 160),
  -- Lo que eligió el cliente…
  motivo text NOT NULL CHECK (motivo IN ('no-funciona', 'duda', 'cambio')),
  -- …y la clasificación del equipo.
  tipo text NOT NULL DEFAULT 'sin-clasificar' CHECK (tipo IN ('sin-clasificar', 'fallo-app', 'fallo-velneo', 'datos', 'duda', 'peticion')),
  estado text NOT NULL DEFAULT 'nueva' CHECK (estado IN ('nueva', 'analisis', 'curso', 'revision', 'publicada', 'cerrada')),
  asignado uuid REFERENCES cuentas(id) ON DELETE SET NULL,
  -- Quién informa, tal como lo dice el runtime (su sesión): identificador y nombre en la app del cliente.
  usuario_id text NOT NULL DEFAULT '',
  usuario_nombre text NOT NULL DEFAULT '',
  rol text NOT NULL DEFAULT '',
  -- Página, versión, navegador y errores técnicos (solo estructura).
  contexto jsonb NOT NULL DEFAULT '{}',
  propuesta text,
  -- Versión publicada que la resolvió.
  version integer,
  creada timestamptz NOT NULL DEFAULT now(),
  actualizada timestamptz NOT NULL DEFAULT now(),
  primera_respuesta timestamptz,
  publicada timestamptz,
  cerrada timestamptz,
  reaperturas integer NOT NULL DEFAULT 0,
  PRIMARY KEY (espacio, numero)
);
CREATE INDEX incidencias_estado ON incidencias (espacio, estado);
CREATE INDEX incidencias_usuario ON incidencias (espacio, app, destino, usuario_id);
CREATE INDEX incidencias_propuesta ON incidencias (espacio, app, propuesta);

CREATE TABLE incidencia_mensajes (
  espacio uuid NOT NULL,
  numero integer NOT NULL,
  n bigserial,
  autor text NOT NULL CHECK (autor IN ('cliente', 'equipo', 'sistema')),
  cuenta uuid REFERENCES cuentas(id) ON DELETE SET NULL,
  nombre text NOT NULL DEFAULT '',
  texto text NOT NULL CHECK (length(texto) BETWEEN 1 AND 5000),
  -- Notas del equipo que el cliente no ve.
  interno boolean NOT NULL DEFAULT false,
  cuando timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espacio, numero, n),
  FOREIGN KEY (espacio, numero) REFERENCES incidencias (espacio, numero) ON DELETE CASCADE
);

ALTER TABLE incidencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidencias FORCE ROW LEVEL SECURITY;
CREATE POLICY por_espacio ON incidencias
  USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid)
  WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);

ALTER TABLE incidencia_mensajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidencia_mensajes FORCE ROW LEVEL SECURITY;
CREATE POLICY por_espacio ON incidencia_mensajes
  USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid)
  WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);
