-- Agentes (N2, NUBE-MINIMA.md §13): el runtime junto al vServer del cliente. La nube no guarda claves de Velneo.
CREATE TABLE agentes (
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
  creado timestamptz NOT NULL DEFAULT now(),
  visto timestamptz,
  runtime text,
  -- Lo que dice el agente de cada app: versión en marcha, guardadas, si le falta el .env y el último error.
  informe jsonb NOT NULL DEFAULT '[]',
  PRIMARY KEY (espacio, id)
);

-- La credencial del agente, solo su huella (como las sesiones). Se busca por ella, sin espacio fijado.
CREATE TABLE credenciales_agente (
  huella bytea PRIMARY KEY,
  espacio uuid NOT NULL,
  agente uuid NOT NULL,
  creada timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (espacio, agente) REFERENCES agentes(espacio, id) ON DELETE CASCADE
);

-- Códigos de un solo uso para emparejar (10 minutos). Solo su huella.
CREATE TABLE emparejamientos (
  huella bytea PRIMARY KEY,
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
  por uuid,
  caduca timestamptz NOT NULL,
  usado timestamptz
);

-- Qué app sirve cada agente, en qué subdominio y qué versión debe tener.
CREATE TABLE despliegues (
  espacio uuid NOT NULL,
  agente uuid NOT NULL,
  app text NOT NULL,
  host text NOT NULL CHECK (host ~ '^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$'),
  version integer,
  actualizado timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espacio, agente, app),
  FOREIGN KEY (espacio, agente) REFERENCES agentes(espacio, id) ON DELETE CASCADE,
  FOREIGN KEY (espacio, app) REFERENCES apps(espacio, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX despliegues_host ON despliegues (agente, host);

ALTER TABLE agentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE despliegues ENABLE ROW LEVEL SECURITY;
CREATE POLICY por_espacio ON agentes USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid) WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);
CREATE POLICY por_espacio ON despliegues USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid) WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);
