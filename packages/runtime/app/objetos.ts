"use server";
/** Abrir una página como objeto (ventana, panel o vista): el servidor recibe sus entradas y da la dirección. */
import { appDeLaPeticion } from "@/lib/app-peticion";
import { construirRuta, rolPermitido } from "@velneo-builder/modelo";
import { cambiarEnPaso, entradasDePagina, guardarPaso } from "@/lib/objetos";
import { sesionActual } from "@/lib/sesion";

export type RespuestaObjeto = { ok: true; url: string; titulo: string } | { ok: false; mensaje: string; codigo?: string };

export async function prepararObjeto(entrada: { pagina: string; entradas: Record<string, unknown> }): Promise<RespuestaObjeto> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { ok: false, mensaje: "La app tiene errores de definición" };
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return { ok: false, mensaje: "Tu sesión ha caducado. Vuelve a entrar", codigo: "sesion" };
  const pagina = app.paginas.find((p) => p.id === String(entrada.pagina));
  if (!pagina) return { ok: false, mensaje: `La página "${String(entrada.pagina)}" no existe` };
  // Seguridad: una página que el rol no ve no se abre (ni se piden sus datos).
  if (!rolPermitido(pagina.roles, sesion.usuario.rol)) return { ok: false, mensaje: "No tienes permiso para abrir esta página" };
  const crudas = entrada.entradas && typeof entrada.entradas === "object" ? entrada.entradas : {};
  if (JSON.stringify(crudas).length > 1_000_000) return { ok: false, mensaje: "Las entradas son demasiado grandes" };
  const { parametros, variables } = entradasDePagina(pagina, crudas);
  let url: string;
  try {
    url = construirRuta(pagina.ruta, parametros);
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : "Faltan parámetros de la ruta" };
  }
  const token = guardarPaso(sesion.usuario.id, pagina.id, variables);
  return { ok: true, url: `${url}${url.includes("?") ? "&" : "?"}_o=${token}`, titulo: pagina.titulo ?? pagina.id };
}

/** Set variable de objeto sobre una vista o panel abiertos: cambia su entrada y se repinta. */
export async function cambiarEntradaObjeto(entrada: { token: string; pagina: string; variable: string; valor: unknown }): Promise<{ ok: boolean }> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { ok: false };
  const sesion = await sesionActual(carga.app);
  const pagina = carga.app.paginas.find((p) => p.id === String(entrada.pagina));
  if (!sesion || !pagina) return { ok: false };
  return { ok: cambiarEnPaso(String(entrada.token), sesion.usuario.id, pagina, String(entrada.variable), entrada.valor) };
}
