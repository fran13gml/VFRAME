/**
 * Exportar una rejilla a CSV para el Excel en español (PERSONALIZACION-REJILLA tanda C).
 * Exporta LO QUE VE el usuario: sus columnas (sin objetos), la vista activa, sus filtros, su orden y sus
 * permisos (todo recalculado aquí, como al pintar), hasta 10.000 filas, pidiendo a Velneo de 500 en 500.
 * Separador «;», coma decimal y BOM UTF-8 para que Excel lo abra bien con doble clic.
 */
import { codigoError, mensajeError } from "@/lib/errores";
import { VelneoError, type Filtro } from "@velneo-builder/conector";
import {
  caminoA,
  clavePreferencias,
  columnasEfectivas,
  estadoBusqueda,
  evaluarValor,
  PreferenciasRejilla,
  puedeExportar,
  rolesDelCamino,
  rolPermitido,
  type ConfigPersonalizacion,
} from "@velneo-builder/modelo";
import { valorCsv } from "@/componentes/formato";
import { buscarPagina, cargarApp } from "@/lib/app";
import { filtroDe, filtrosUsuarioDePagina, panelDePagina } from "@/lib/datos";
import { contextoPersonalizacion } from "@/lib/personalizacion";
import { almacenPreferencias } from "@/lib/preferencias";
import { limites, textoEspera } from "@/lib/limites";
import { sesionActual } from "@/lib/sesion";
import { campoClave, clienteVelneo, tablaEsquema } from "@/lib/velneo";

export const dynamic = "force-dynamic";
const MAXIMO = 10_000;
const BLOQUE = 500;
const TIPOS_FUERA = new Set(["objeto", "imagen", "textoEnriquecido", "binario"]);

const celda = (t: string) => (/[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const query = Object.fromEntries([...url.searchParams.entries()].filter(([k]) => !k.startsWith("_")));
  const carga = cargarApp();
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
  const cx = contextoPersonalizacion(app, pagina, nodo, rol, query);
  const f = pagina.fuentes[cx.fuente];
  if (!f || f.tipo === "registro") return new Response("No encontrado", { status: 404 });
  const tabla = cx.tabla ? tablaEsquema(app, cx.tabla) : undefined;
  const cols = columnasEfectivas(cx.declaradas, pr.success ? pr.data : null, cx.anadibles, cx.nivel)
    .map((c) => ({ ...c, def: tabla?.campos.find((x) => x.id === c.campo) }))
    .filter((c) => !TIPOS_FUERA.has(c.def?.tipo ?? ""));
  if (!cols.length) return new Response("Nada que exportar", { status: 400 });

  // Lo que se ve: también los filtros de los paneles de la página.
  const panel = panelDePagina(app, pagina, query, rol);
  const valores = { param: encontrada!.param, usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria, filtros: panel.valores as Record<string, unknown> };
  const velneo = clienteVelneo(app, rol, valores);
  const campos = [...new Set([...cols.map((c) => c.campo), ...(campoClave(tabla) ? [campoClave(tabla)!] : [])])];
  const filas: Record<string, unknown>[] = [];
  let cortado = false;
  try {
    if (f.tipo === "lista") {
      const u = filtrosUsuarioDePagina(app, pagina, query, rol, prefsTodas).get(cx.fuente);
      const filtros = [...f.filtros.map((x) => filtroDe(x, valores)).filter((x): x is Filtro => x !== null), ...((u?.filtros ?? []) as Filtro[]), ...((panel.porFuente.get(cx.fuente)?.actual ?? []) as Filtro[])];
      for (let offset = 0; offset < MAXIMO; offset += BLOQUE) {
        const p = await velneo.tablas.listar(f.tabla, { campos, orden: u?.orden ?? f.orden, filtros, limite: BLOQUE, offset });
        filas.push(...p.registros);
        if (!p.hayMas) break;
        if (offset + BLOQUE >= MAXIMO) cortado = true;
      }
    } else {
      const est = estadoBusqueda(f, app.esquema?.busquedas.find((b) => b.id === f.busqueda), query, cx.fuente, (x) => evaluarValor(x, valores));
      if (est.buscar) {
        const fijas = Object.fromEntries(
          Object.entries(f.variables)
            .map(([k, v]) => [k, evaluarValor(v, valores)] as const)
            .filter((e): e is readonly [string, string | number | boolean] => e[1] !== undefined && e[1] !== null),
        );
        for (let offset = 0; offset < MAXIMO; offset += BLOQUE) {
          const p = await velneo.busquedas.ejecutar(f.busqueda, { ...est.enviar, ...fijas }, { limite: BLOQUE, offset });
          filas.push(...p.registros);
          if (!p.hayMas) break;
          if (offset + BLOQUE >= MAXIMO) cortado = true;
        }
      }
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
