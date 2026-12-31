/**
 * Exportar una rejilla a CSV para el Excel en español (PERSONALIZACION-REJILLA tanda C).
 * Exporta LO QUE VE el usuario: sus columnas (sin objetos), la vista activa, sus filtros, su orden y sus
 * permisos (todo recalculado aquí, como al pintar), hasta 10.000 filas, pidiendo a Velneo de 500 en 500.
 * Separador «;», coma decimal y BOM UTF-8 para que Excel lo abra bien con doble clic.
 */
import type { CampoEsquema } from "@velneo-builder/conector";
import { mensajeError } from "@/lib/errores";
import { rutaMaestro, caminoA, clavePreferencias, columnasEfectivas, PreferenciasRejilla, puedeExportar, rolesDelCamino, rolPermitido, type ConfigPersonalizacion } from "@velneo-builder/modelo";
import { valorCsv } from "@/componentes/formato";
import { buscarPagina } from "@/lib/app";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { almacenPreferencias } from "@/lib/preferencias";
import { limites, textoEspera } from "@/lib/limites";
import { sesionActual } from "@/lib/sesion";
import { campoClave, tablaEsquema } from "@/lib/velneo";
import { vistaRejilla } from "@/lib/vista-rejilla";

export const dynamic = "force-dynamic";
const MAXIMO = 10_000;
const BLOQUE = 500;
const TIPOS_FUERA = new Set(["objeto", "imagen", "textoEnriquecido", "binario"]);

const celda = (t: string) => (/[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const query = Object.fromEntries([...url.searchParams.entries()].filter(([k]) => !k.startsWith("_")));
  const carga = await appDeLaPeticion();
  if (!carga.ok) return new Response("App con errores", { status: 503 });
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return new Response("Sin sesión", { status: 401 });
  const rol = sesion.usuario.rol;

  const encontrada = buscarPagina(app, url.searchParams.get("_camino") ?? "");
  const pagina = encontrada?.pagina;
  if (!pagina || pagina.id !== url.searchParams.get("_pagina")) return new Response("No encontrado", { status: 404 });
  const camino = caminoA(pagina.raiz, url.searchParams.get("_nodo") ?? "");
  const nodo = camino?.at(-1);
  if (!camino || !nodo || nodo.tipo !== "rejilla" || !rolPermitido(rolesDelCamino(pagina, camino), rol) || !rolPermitido(pagina.roles, rol)) return new Response("No encontrado", { status: 404 });
  if (!puedeExportar((nodo.props ?? {}) as ConfigPersonalizacion, rol)) return new Response("No puedes exportar esta rejilla", { status: 403 });
  // Cada exportación puede leer 10.000 filas: pocas por minuto y usuario.
  const permiso = limites.exportaciones.intentar(`${app.app.id}|${sesion.usuario.id || `rol:${rol}`}`);
  if (!permiso.ok)
    return new Response(`Demasiadas exportaciones seguidas. Espera ${textoEspera(permiso.esperaSegundos)}`, { status: 429, headers: { "retry-after": String(permiso.esperaSegundos) } });

  const prefsTodas = almacenPreferencias().leerTodas(app.dir, sesion.usuario.id);
  const pr = PreferenciasRejilla.safeParse(prefsTodas[clavePreferencias(pagina.id, nodo.id)] ?? null);
  const vista = vistaRejilla(app, sesion, pagina, encontrada!.param, nodo, query, prefsTodas);
  if (!vista) return new Response("No encontrado", { status: 404 });
  const { cx, tabla } = vista;
  // Columna de un maestro («FAM.NAME»): tipo y nombre del campo final («Familia › Nombre»).
  const defMaestro = (campo: string) => {
    if (!tabla || !app.esquema || !campo.includes(".")) return undefined;
    const r = rutaMaestro(app.esquema, tabla.id, campo);
    if (!r.ok) return undefined;
    const nombres = r.pasos.map((x) => tablaEsquema(app, x.desde)?.campos.find((c) => c.id === x.puntero)?.nombre || x.puntero);
    return { ...r.campo, id: campo, nombre: [...nombres, r.campo.nombre].join(" › ") } as CampoEsquema;
  };
  const cols = columnasEfectivas(cx.declaradas, pr.success ? pr.data : null, cx.anadibles, cx.nivel)
    .map((c) => ({ ...c, def: tabla?.campos.find((x) => x.id === c.campo) ?? defMaestro(c.campo) }))
    .filter((c) => !TIPOS_FUERA.has(c.def?.tipo ?? ""));
  if (!cols.length) return new Response("Nada que exportar", { status: 400 });

  const campos = [...new Set([...cols.map((c) => c.campo), ...(campoClave(tabla) ? [campoClave(tabla)!] : [])])];
  const filas: Record<string, unknown>[] = [];
  let cortado = false;
  try {
    for (let offset = 0; offset < MAXIMO; offset += BLOQUE) {
      const p = await vista.leer(campos, offset, BLOQUE);
      filas.push(...p.registros);
      if (!p.hayMas) break;
      if (offset + BLOQUE >= MAXIMO) cortado = true;
    }
  } catch (e) {
    return new Response(mensajeError(e, "No se ha podido exportar"), { status: 502 });
  }

  const lineas = [cols.map((c) => celda(c.titulo || c.def?.nombre || c.campo)).join(";")];
  for (const r of filas) lineas.push(cols.map((c) => celda(valorCsv(r[c.campo], c.def))).join(";"));
  if (cortado) lineas.push(celda(`Exportación cortada en ${MAXIMO} filas: filtra más para exportar el resto.`));
  const nombre = `${pagina.id}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response("﻿" + lineas.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "no-store",
    },
  });
}
