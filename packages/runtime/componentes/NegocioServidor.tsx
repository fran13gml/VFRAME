/**
 * Parte del servidor de los componentes de negocio: lee de Velneo lo justo (el calendario, solo las fechas de la
 * vista; el árbol, la tabla con tope) y lo que el usuario puede ver, y se lo pasa a su parte del navegador.
 */
import "server-only";
import { headers } from "next/headers";
import type { Filtro, Registro } from "@velneo-builder/conector";
import { campoPadreDe, construirRuta, datosParaHtml, documentoHtml, valoresInstancia, diasVista, esDia, evaluarValor, hoyEn, leerEstados, rangoFiltro, sumarDias, tramosEvento, type EstadoNodo, type Nodo, type ValorExpresion, type VistaCalendario } from "@velneo-builder/modelo";
import { leerTodos } from "@/lib/graficos/datos";
import { campoClave, tablaEsquema } from "@/lib/velneo";
import { destinoAuditoria } from "@/lib/auditoria";
import { mensajeError } from "@/lib/errores";
import type { ContextoRender } from "./Renderizador";
import { IconoVf } from "./IconoVf";
import { ActividadCliente, ArbolCliente, CalendarioCliente, FirmaCliente, HtmlPropioCliente, LineaEstadosCliente, type EntradaActividad, type EventoCalendario, type NodoArbol } from "./Negocio";

type Props = { nodo: Nodo; ctx: ContextoRender; estado: EstadoNodo };
const VARIANTES = new Set(["exito", "aviso", "error", "info", "neutro"]);
const VISTAS = new Set(["mes", "semana", "dia", "agenda"]);
const clases = (base: string, e: EstadoNodo) => [base, e.variante && `variante-${e.variante}`, !e.activo && "inactivo"].filter(Boolean).join(" ");
const props = (n: Nodo) => (n.props ?? {}) as Record<string, unknown>;
const tieneSenal = (ctx: ContextoRender, nodo: string, senal: string) => ctx.pagina.conexiones.some((c) => c.control === nodo && c.senal === senal);
const texto = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "number" ? v.toLocaleString("es-ES") : String(v));
/** Solo valores que viajan bien al navegador (los objetos binarios se quedan en el servidor). */
const limpio = (r: Registro): Record<string, unknown> => Object.fromEntries(Object.entries(r).filter(([, v]) => v === null || ["string", "number", "boolean"].includes(typeof v)));

function enlace(ctx: ContextoRender, p: Record<string, unknown>, fila: Registro): string | null {
  const destino = typeof p.enlacePagina === "string" ? ctx.app.paginas.find((x) => x.id === p.enlacePagina) : undefined;
  if (!destino) return null;
  try {
    return construirRuta(destino.ruta, Object.fromEntries(Object.entries((p.enlaceParametros as Record<string, ValorExpresion>) ?? {}).map(([k, e]) => [k, String(evaluarValor(e, { ...ctx.valores, fila }) ?? "")])));
  } catch {
    return null;
  }
}

function Fallo({ texto: t }: { texto: string }) {
  return <div className="aviso aviso-error">{t}</div>;
}

export async function Calendario({ nodo, ctx, estado }: Props) {
  const p = props(nodo);
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const f = ctx.pagina.fuentes[s("fuente")];
  if (!f || f.tipo !== "lista") return <Fallo texto={`El calendario necesita una lista: ${s("fuente") || "sin fuente"}`} />;
  const tabla = tablaEsquema(ctx.app, f.tabla);
  const campoIni = s("campoInicio");
  const campoFin = s("campoFin");
  const zona = ctx.app.app.zonaHoraria;
  const hoy = hoyEn(zona, new Date());
  const qv = ctx.query[`${nodo.id}.v`];
  const qd = ctx.query[`${nodo.id}.d`];
  const vista = (qv && VISTAS.has(qv) ? qv : s("vista") || "mes") as VistaCalendario;
  const fecha = esDia(qd) ? qd : hoy;
  const dias = diasVista(vista, fecha, p.finDeSemana !== false);
  const conHora = tabla?.campos.find((c) => c.id === campoIni)?.tipo === "fechaHora";
  // Con fin, los que empiezan hasta 31 días antes también pueden caer dentro.
  const [a, b] = rangoFiltro(campoFin ? [sumarDias(dias[0]!, -31), ...dias] : dias, conHora);
  const maximo = typeof p.maximoRegistros === "number" ? p.maximoRegistros : 500;
  let leidos: { registros: Registro[]; truncado: boolean };
  try {
    leidos = await leerTodos(ctx.app, ctx.pagina, s("fuente"), [], ctx.valores, ctx.query, maximo, [{ campo: campoIni, op: "between", valor: [a, b] } as Filtro]);
  } catch (e) {
    return <Fallo texto={mensajeError(e, "No se pudo leer el calendario")} />;
  }
  const clave = campoClave(tabla);
  const eventos: EventoCalendario[] = leidos.registros.flatMap((r, i) => {
    const tramos = tramosEvento(r[campoIni], campoFin ? r[campoFin] : null, dias);
    if (!tramos.length) return [];
    const fila = { ...ctx.valores, fila: r };
    const color = s("color") ? String(evaluarValor(s("color"), fila) ?? "") : "info";
    return [
      {
        clave: String(clave ? r[clave] : i),
        titulo: texto(evaluarValor(s("titulo") || "#NAME", fila)),
        detalle: s("detalle") ? texto(evaluarValor(s("detalle"), fila)) : "",
        color: VARIANTES.has(color) ? color : "info",
        inicio: String(r[campoIni]),
        fin: campoFin && typeof r[campoFin] === "string" ? (r[campoFin] as string) : null,
        href: enlace(ctx, p, r),
        registro: limpio(r),
        tramos,
      },
    ];
  });
  return (
    <section className={clases("vf-calendario", estado)} data-nodo={nodo.id} aria-label="Calendario">
      <CalendarioCliente
        nodo={nodo.id}
        vista={vista}
        vistaMovil={(s("vistaMovil") || "agenda") as VistaCalendario}
        vistaElegida={!!qv}
        fecha={fecha}
        hoy={hoy}
        dias={dias}
        eventos={eventos}
        horaInicio={typeof p.horaInicio === "number" ? p.horaInicio : 7}
        horaFin={typeof p.horaFin === "number" ? p.horaFin : 20}
        conMover={tieneSenal(ctx, nodo.id, "alMover")}
        conPulsarEvento={tieneSenal(ctx, nodo.id, "alPulsarEvento")}
        conPulsarDia={tieneSenal(ctx, nodo.id, "alPulsarDia")}
        truncado={leidos.truncado}
        activo={estado.activo && !ctx.diseno}
      />
    </section>
  );
}

export function LineaEstados({ nodo, ctx, estado }: Props) {
  const p = props(nodo);
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const reg = ctx.formulario?.registro ?? null;
  const def = s("campo") ? ctx.formulario?.tabla?.campos.find((c) => c.id === s("campo")) : undefined;
  const estatica = def?.enlace?.tipo === "estatica" ? ctx.app.esquema?.tablasEstaticas.find((t) => t.id === def.enlace!.tabla)?.items : undefined;
  const estados = leerEstados(s("estados"), estatica);
  const bruto = s("campo") ? (reg?.[s("campo")] ?? null) : s("valor") ? evaluarValor(s("valor"), { ...ctx.valores, fila: reg ?? {} }) : null;
  const actual = bruto === null || bruto === undefined || bruto === "" ? (reg ? "" : (estados[0]?.valor ?? "")) : String(bruto);
  const aparteIds = s("aparte").split(",").map((x) => x.trim()).filter(Boolean);
  const aparte = aparteIds.includes(actual) ? { valor: actual, texto: estatica?.find((e) => e.id === actual)?.nombre ?? actual } : null;
  return (
    <div className={clases("vf-linea-estados", estado)}>
      <LineaEstadosCliente
        nodo={nodo.id}
        estados={estados}
        actual={actual}
        aparte={aparte}
        pulsar={(s("pulsar") || "siguiente") as "siguiente" | "todos" | "ninguno"}
        confirmar={p.confirmar !== false}
        registro={reg ? limpio(reg) : null}
        conSenal={tieneSenal(ctx, nodo.id, "alElegirEstado")}
        activo={estado.activo && !ctx.diseno && !ctx.padre.soloLectura}
      />
    </div>
  );
}

export async function Arbol({ nodo, ctx, estado }: Props) {
  const p = props(nodo);
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const f = ctx.pagina.fuentes[s("fuente")];
  if (!f || f.tipo !== "lista") return <Fallo texto={`El árbol necesita una lista: ${s("fuente") || "sin fuente"}`} />;
  const tabla = tablaEsquema(ctx.app, f.tabla);
  const padre = s("campoPadre") || (tabla ? campoPadreDe(tabla) : null);
  const clave = campoClave(tabla);
  if (!padre || !clave) return <Fallo texto={`${f.tabla}: falta el campo del padre o la clave`} />;
  let leidos: { registros: Registro[]; truncado: boolean };
  try {
    leidos = await leerTodos(ctx.app, ctx.pagina, s("fuente"), [], ctx.valores, ctx.query, typeof p.maximoRegistros === "number" ? p.maximoRegistros : 2000);
  } catch (e) {
    return <Fallo texto={mensajeError(e, "No se pudo leer el árbol")} />;
  }
  const nodos: NodoArbol[] = leidos.registros.map((r) => {
    const fila = { ...ctx.valores, fila: r };
    const pa = r[padre];
    return {
      clave: String(r[clave]),
      padre: pa === null || pa === undefined || pa === "" || pa === 0 ? null : String(pa),
      titulo: texto(evaluarValor(s("titulo") || "#NAME", fila)),
      detalle: s("detalle") ? texto(evaluarValor(s("detalle"), fila)) : "",
      href: enlace(ctx, p, r),
      registro: limpio(r),
    };
  });
  return (
    <div className={clases("vf-arbol-caja", estado)} data-nodo={nodo.id}>
      <ArbolCliente nodo={nodo.id} nodos={nodos} abiertos={typeof p.abiertos === "number" ? p.abiertos : 1} buscador={p.buscador !== false} iconoHoja={s("icono") ? <IconoVf nombre={s("icono")} tamano={15} /> : undefined} conSenal={tieneSenal(ctx, nodo.id, "alElegir")} activo={estado.activo && !ctx.diseno} truncado={leidos.truncado} />
    </div>
  );
}

const NOMBRE_OP: Record<string, string> = { alta: "Dio de alta la ficha", modificacion: "Cambió", baja: "Eliminó la ficha", proceso: "Ejecutó el proceso", nota: "Apuntó" };

export async function Actividad({ nodo, ctx, estado }: Props) {
  const p = props(nodo);
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const tabla = ctx.formulario?.tabla;
  const reg = ctx.formulario?.registro ?? null;
  const clave = ctx.formulario?.clave;
  const entradas: EntradaActividad[] = [];
  // Cambios: la auditoría de Velella de esta ficha (solo nombres de campos, nunca valores).
  if (p.cambios !== false && tabla && clave !== null && clave !== undefined && !ctx.diseno) {
    const d = destinoAuditoria();
    const nombreCampo = (c: string) => tabla.campos.find((x) => x.id === c)?.nombre ?? c;
    const lista = d?.leer ? await d.leer({ app: ctx.app.app.id, objeto: tabla.id, clave, dias: typeof p.diasCambios === "number" ? p.diasCambios : 90, max: 100 }).catch(() => []) : [];
    lista.forEach((e, i) =>
      entradas.push({
        id: `a${i}`,
        tipo: e.op === "nota" ? "apunte" : e.op,
        fecha: e.fecha,
        autor: e.usuario || e.rol,
        texto: e.op === "modificacion" ? `Cambió ${(e.campos ?? []).map(nombreCampo).join(", ") || "la ficha"}` : `${NOMBRE_OP[e.op] ?? e.op}${e.op === "proceso" ? ` ${e.objeto}` : ""}${e.texto ? `: ${e.texto}` : ""}`,
        ok: e.ok,
      }),
    );
  }
  // Notas: la fuente de la página (ya leída con sus filtros).
  const notas = s("notas") ? ctx.datos[s("notas")] : undefined;
  if (notas?.error) return <Fallo texto={notas.error} />;
  for (const [i, r] of (notas?.pagina?.registros ?? []).entries()) {
    const t = s("campoTexto") ? r[s("campoTexto")] : null;
    if (t === null || t === undefined || t === "") continue;
    entradas.push({ id: `n${i}`, tipo: "nota", fecha: s("campoFecha") ? String(r[s("campoFecha")] ?? "") : "", autor: s("campoAutor") ? texto(r[s("campoAutor")]) : "", texto: String(t), ok: true });
  }
  // Lo más reciente arriba (texto ISO: ordena bien sin convertir).
  entradas.sort((x, y) => (y.fecha.slice(0, 19) > x.fecha.slice(0, 19) ? 1 : y.fecha.slice(0, 19) < x.fecha.slice(0, 19) ? -1 : 0));
  return (
    <section className={clases("vf-actividad-caja", estado)} data-nodo={nodo.id} aria-label="Actividad de la ficha">
      <ActividadCliente nodo={nodo.id} entradas={entradas.slice(0, 200)} escribir={p.escribir !== false} registro={reg ? limpio(reg) : null} conSenal={tieneSenal(ctx, nodo.id, "alEnviarNota")} activo={estado.activo && !ctx.diseno} zona={ctx.app.app.zonaHoraria} />
    </section>
  );
}

export function Firma({ nodo, ctx, estado }: Props) {
  const p = props(nodo);
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const t = ctx.formulario?.tabla;
  const reg = ctx.formulario?.registro ?? null;
  const clave = ctx.formulario?.clave;
  const ci = s("campoImagen");
  const guardada = ci && t && reg && reg[ci] && clave !== null && clave !== undefined ? `/api/objeto/${t.id}/${encodeURIComponent(String(clave))}/${ci}` : null;
  return (
    <div className={clases("vf-firma", estado)} data-nodo={nodo.id}>
      <FirmaCliente nodo={nodo.id} etiqueta={s("etiqueta") || "Firma"} pedirNombre={p.pedirNombre !== false} texto={s("texto")} guardada={guardada} registro={reg ? limpio(reg) : null} conSenal={tieneSenal(ctx, nodo.id, "alFirmar")} activo={estado.activo && !ctx.diseno && !ctx.padre.soloLectura} />
    </div>
  );
}

/** Componente propio HTML de la app (los compuestos ya llegan expandidos a componentes de serie). */
export async function Propio({ nodo, ctx, estado }: Props) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const id = String(nodo.props?.componente ?? "");
  const def = ctx.app.app.componentes?.[id];
  if (!def) return <Fallo texto={`El componente propio "${id}" no existe`} />;
  if (def.tipo !== "html") return <Fallo texto={`El compuesto "${id}" no se ha expandido`} />;
  const valores = valoresInstancia(def, nodo.props?.valores as Record<string, unknown> | undefined);
  // Las propiedades de tipo fuente llegan como sus registros (lo que ya puede ver el usuario).
  const propsMarco: Record<string, unknown> = {};
  let datos: unknown[] = [];
  for (const [k, pr] of Object.entries(def.propiedades)) {
    const v = valores[k];
    if (pr.tipo === "fuente" && typeof v === "string") {
      const regs = datosParaHtml(ctx.datos[v]?.pagina?.registros ?? (ctx.datos[v]?.registro ? [ctx.datos[v]!.registro!] : []));
      propsMarco[k] = regs;
      if (def.datos === k || !def.datos) datos = regs;
    } else if (pr.tipo === "formula" && typeof v === "string") propsMarco[k] = evaluarValor(v, { ...ctx.valores, fila: ctx.formulario?.registro ?? {} }) ?? null;
    else propsMarco[k] = v ?? null;
  }
  const canal = `vf-${nodo.id}`;
  return (
    <div className={clases("vf-propio", estado)} data-nodo={nodo.id}>
      <HtmlPropioCliente
        nodo={nodo.id}
        documento={documentoHtml(def, canal, nonce)}
        canal={canal}
        props={propsMarco}
        datos={datos}
        senales={def.senales.map((s) => ({ id: s.id, variables: s.variables }))}
        conectadas={ctx.pagina.conexiones.filter((c) => c.control === nodo.id).map((c) => c.senal)}
        alto={def.alto}
        activo={estado.activo && !ctx.diseno}
        titulo={def.nombre}
      />
    </div>
  );
}
