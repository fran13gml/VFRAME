-- Correo (NUBE-MINIMA.md §11): cada cuenta decide si recibe los avisos de soporte por correo.
ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS avisos_soporte boolean NOT NULL DEFAULT true;
