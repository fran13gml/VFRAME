/**
 * IA de la documentación (D2): borrador de la ayuda de una página o de una guía para un rol. Solo estructura
 * (estructuraPaginaIA / estructuraRolIA), nunca datos. El juez decide; si no vale, se le devuelven los errores y tiene
 * dos intentos más. Lo que sale queda como borrador sin revisar.
 */
import "server-only";
import { costeUSD, estructuraPaginaIA, estructuraRolIA, HERRAMIENTA_AYUDA, HERRAMIENTA_GUIA, juzgarAyuda, juzgarGuia, SISTEMA_DOCUMENTACION, type AppCargada, type AyudaPagina, type GuiaApp } from "@velneo-builder/modelo";
import type { MensajeIA, ProveedorIA, UsoIA } from "./proveedor";

export type ResultadoDocIA =
  | { ok: true; ayuda?: AyudaPagina; guia?: GuiaApp; avisos: string[]; intentos: number; uso: UsoIA }
  | { ok: false; error: string; intentos: number; uso: UsoIA };

const INTENTOS = 3;

export async function documentacionConIA(
  proveedor: ProveedorIA,
  e: { app: AppCargada; tipo: "pagina"; pagina: string; peticion?: string; modelo?: string; senal?: AbortSignal } | { app: AppCargada; tipo: "guia"; rol: string; peticion: string; modelo?: string; senal?: AbortSignal },
): Promise<ResultadoDocIA> {
  const modelo = e.modelo ?? proveedor.modelo;
  const uso: UsoIA = { entrada: 0, salida: 0, cache: 0, cacheEscrita: 0, llamadas: 0, costeUSD: 0 };
  const sumar = (m: string, u: UsoIA) => {
    uso.entrada += u.entrada;
    uso.salida += u.salida;
    uso.cache += u.cache;
    uso.cacheEscrita = (uso.cacheEscrita ?? 0) + (u.cacheEscrita ?? 0);
    uso.llamadas = (uso.llamadas ?? 0) + 1;
    const c = u.costeUSD ?? costeUSD(m, { entrada: u.entrada, salida: u.salida, cache: u.cache, cacheEscrita: u.cacheEscrita ?? 0 });
    if (c === null) uso.sinPrecio = true;
    else uso.costeUSD = (uso.costeUSD ?? 0) + c;
  };
  const pagina = e.tipo === "pagina" ? e.app.paginas.find((p) => p.id === e.pagina) : undefined;
  if (e.tipo === "pagina" && !pagina) return { ok: false, error: "No existe esa página", intentos: 0, uso };
  if (e.tipo === "guia" && !e.app.app.roles.some((r) => r.id === e.rol)) return { ok: false, error: "No existe ese rol", intentos: 0, uso };
  const herramienta = e.tipo === "pagina" ? HERRAMIENTA_AYUDA : HERRAMIENTA_GUIA;
  const contexto = e.tipo === "pagina" ? `# PÁGINA\n${estructuraPaginaIA(e.app, pagina!)}\n\n# PETICIÓN\nEscribe la ayuda de esta página.${e.peticion ? ` ${e.peticion}` : ""}` : `# LO QUE VE EL ROL\n${estructuraRolIA(e.app, e.rol)}\n\n# PETICIÓN\nEscribe una guía paso a paso para: ${e.peticion}`;
  const mensajes: MensajeIA[] = [{ rol: "usuario", bloques: [{ tipo: "texto", texto: contexto }] }];
  for (let intento = 1; intento <= INTENTOS; intento++) {
    const r = await proveedor.conversar({ sistema: [{ texto: SISTEMA_DOCUMENTACION, cachear: true }], mensajes, herramientas: [herramienta], maxTokens: 4000, modelo, ...(e.senal ? { senal: e.senal } : {}) });
    sumar(r.modelo ?? modelo, r.uso);
    const llamada = r.bloques.find((b): b is Extract<typeof b, { tipo: "herramienta" }> => b.tipo === "herramienta" && b.nombre === herramienta.nombre);
    if (!llamada) return { ok: false, error: "La IA no propuso nada", intentos: intento, uso };
    const juicio = e.tipo === "pagina" ? juzgarAyuda(llamada.entrada, pagina!) : juzgarGuia(llamada.entrada, e.app, e.rol);
    if (juicio.ok) return { ok: true, ...("ayuda" in juicio ? { ayuda: juicio.ayuda } : { guia: juicio.guia }), avisos: juicio.avisos, intentos: intento, uso };
    mensajes.push(
      { rol: "asistente", bloques: r.bloques },
      { rol: "usuario", bloques: [{ tipo: "resultado", id: llamada.id, contenido: `No vale. Corrige y vuelve a proponerlo:\n- ${juicio.errores.join("\n- ")}`, error: true }] },
    );
  }
  return { ok: false, error: "La IA no consiguió un borrador válido; prueba otra vez o escríbelo tú", intentos: INTENTOS, uso };
}
