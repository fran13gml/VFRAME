-- Velella · cuentas, sesiones y permisos (NUBE-MINIMA.md §8). Lo aplica el papel dueño, nunca vframe_app.
--
-- Las tablas de entrada (cuentas, sesiones, invitaciones, enlaces_clave, intentos) no son de un espacio: el editor
-- las consulta por email o por la huella de un testigo, nunca enteras. Lo que sí es de un espacio (miembros,
-- registro) lleva seguridad por fila como el resto.

CREATE TABLE cuentas (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
  -- scrypt$N$r$p$sal$hash (base64). NULL: aún sin contraseña (la primera cuenta, hasta usar su enlace).
  clave text,
  -- Segundo factor (TOTP): el secreto va cifrado como los demás secretos.
  totp bytea,
  totp_activo boolean NOT NULL DEFAULT false,
  -- Último periodo de 30 s cuyo código se usó: el mismo código no vale dos veces.
  totp_ultimo bigint,
  creada timestamptz NOT NULL DEFAULT now(),
  desactivada timestamptz
);

CREATE TABLE miembros (
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  cuenta uuid NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
  permiso text NOT NULL CHECK (permiso IN ('propietario', 'editor', 'lectura')),
  desde timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (espacio, cuenta)
);
CREATE INDEX miembros_cuenta ON miembros (cuenta);

-- Solo la huella del testigo: con una copia de la base de datos no se puede entrar.
CREATE TABLE sesiones (
  huella bytea PRIMARY KEY,
  cuenta uuid NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
  espacio uuid REFERENCES espacios(id) ON DELETE SET NULL,
  -- Con el segundo factor activo, la sesión no vale hasta escribir el código.
  falta_totp boolean NOT NULL DEFAULT false,
  creada timestamptz NOT NULL DEFAULT now(),
  usada timestamptz NOT NULL DEFAULT now(),
  caduca timestamptz NOT NULL,
  navegador text
);
CREATE INDEX sesiones_cuenta ON sesiones (cuenta);

CREATE TABLE invitaciones (
  huella bytea PRIMARY KEY,
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  permiso text NOT NULL CHECK (permiso IN ('propietario', 'editor', 'lectura')),
  nota text,
  por uuid REFERENCES cuentas(id) ON DELETE SET NULL,
  creada timestamptz NOT NULL DEFAULT now(),
  caduca timestamptz NOT NULL,
  usada timestamptz,
  usada_por uuid REFERENCES cuentas(id) ON DELETE SET NULL
);
CREATE INDEX invitaciones_espacio ON invitaciones (espacio);

CREATE TABLE enlaces_clave (
  huella bytea PRIMARY KEY,
  cuenta uuid NOT NULL REFERENCES cuentas(id) ON DELETE CASCADE,
  por uuid REFERENCES cuentas(id) ON DELETE SET NULL,
  creado timestamptz NOT NULL DEFAULT now(),
  caduca timestamptz NOT NULL,
  usado timestamptz
);

-- Para limitar intentos de entrada (por email y por IP).
CREATE TABLE intentos (
  n bigserial PRIMARY KEY,
  clave text NOT NULL,
  cuando timestamptz NOT NULL DEFAULT now(),
  bien boolean NOT NULL
);
CREATE INDEX intentos_clave ON intentos (clave, cuando);

-- Auditoría: quién entra, invita, cambia permisos, publica…
CREATE TABLE registro (
  espacio uuid NOT NULL REFERENCES espacios(id) ON DELETE CASCADE,
  n bigserial,
  cuando timestamptz NOT NULL DEFAULT now(),
  cuenta uuid REFERENCES cuentas(id) ON DELETE SET NULL,
  accion text NOT NULL,
  detalle jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (espacio, n)
);

-- miembros: las filas del espacio en el que estoy, o las de mi cuenta (para elegir espacio al entrar).
ALTER TABLE miembros ENABLE ROW LEVEL SECURITY;
ALTER TABLE miembros FORCE ROW LEVEL SECURITY;
CREATE POLICY por_espacio_o_cuenta ON miembros
  USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid OR cuenta = nullif(current_setting('vframe.cuenta', true), '')::uuid)
  WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);

ALTER TABLE registro ENABLE ROW LEVEL SECURITY;
ALTER TABLE registro FORCE ROW LEVEL SECURITY;
CREATE POLICY por_espacio ON registro
  USING (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid)
  WITH CHECK (espacio = nullif(current_setting('vframe.espacio', true), '')::uuid);

-- espacios: además del mío, los de los que soy miembro (solo para leer su nombre).
CREATE POLICY mis_espacios ON espacios FOR SELECT
  USING (id IN (SELECT m.espacio FROM miembros m WHERE m.cuenta = nullif(current_setting('vframe.cuenta', true), '')::uuid));
