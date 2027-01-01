/**
 * Pruebas de punta a punta EN LA NUBE (NUBE-MINIMA.md §8.7): el editor con PostgreSQL, cuentas y sesiones.
 * Necesitan un PostgreSQL de pruebas: VFRAME_PRUEBAS_PG = URL del dueño (p. ej. postgres://postgres:clave@localhost:5432/postgres).
 */
import { tmpdir } from "node:os";
import { join } from "node:path";

export const URL_DUENO = process.env.VFRAME_PRUEBAS_PG ?? "";
export const BASE_DATOS = "vframe_e2e_nube";
export const PUERTO = Number(process.env.VFRAME_E2E_NUBE ?? 3921);
export const URL_EDITOR = `http://127.0.0.1:${PUERTO}`;
// Vista previa de la nube (runtime con VFRAME_VISTA_REMOTA) y un simulador de Velneo propio.
export const PUERTO_VISTA = PUERTO + 1;
export const URL_VISTA = `http://127.0.0.1:${PUERTO_VISTA}`;
export const PUERTO_SIMULADOR = Number(process.env.VFRAME_E2E_NUBE_SIM ?? 8798);
export const URL_SIMULADOR = `http://127.0.0.1:${PUERTO_SIMULADOR}`;
export const CLAVE_SIMULADOR = "clave-de-pruebas";
export const SECRETO_VISTA = "secreto-de-la-vista-e2e";
// Runtime de producción (app.DOMINIO en el VPS): la clave pública la escribe preparar.mjs (npm run nube -- clave-publica).
export const PUERTO_PRODUCCION = PUERTO + 2;
export const URL_PRODUCCION = `http://127.0.0.1:${PUERTO_PRODUCCION}`;
export const TOKEN_PRODUCCION = "token-de-produccion-e2e-nube";
// Agente (N2): otro runtime, en modo agente, que se empareja con la nube y sirve la app por su subdominio.
export const PUERTO_AGENTE = PUERTO + 3;
export const URL_AGENTE = `http://127.0.0.1:${PUERTO_AGENTE}`;
// *.localhost va a 127.0.0.1 en el navegador (y Next en desarrollo lo admite): así se prueba el subdominio de verdad.
export const HOST_AGENTE = "art.localhost";
export const CARPETA = join(tmpdir(), "vframe-e2e-nube");
export const DATOS = join(CARPETA, "datos.json");
export const CARPETA_AGENTE = join(CARPETA, "agente");
// Correo en modo «fichero»: cada correo enviado, un .json aquí.
export const CORREOS = join(CARPETA, "correos");
// Fijas de las pruebas: nunca se usan fuera de ellas.
export const CLAVE_MAESTRA = Buffer.alloc(32, 9).toString("base64");
export const USUARIO = "vframe_editor_e2e";
export const CLAVE_USUARIO = "clave-del-editor-e2e";

const conBase = (url, base, usuario, clave) => {
  const u = new URL(url);
  u.pathname = `/${base}`;
  if (usuario) {
    u.username = usuario;
    u.password = clave;
  }
  return u.toString();
};
export const URL_BD_DUENO = URL_DUENO ? conBase(URL_DUENO, BASE_DATOS) : "";
export const URL_BD_EDITOR = URL_DUENO ? conBase(URL_DUENO, BASE_DATOS, USUARIO, CLAVE_USUARIO) : "";
