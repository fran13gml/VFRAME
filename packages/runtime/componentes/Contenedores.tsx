"use client";
/**
 * Pila y acordeón en el navegador (COMPONENTES-LOTE-V1.md §2 septies). Mismas reglas que las pestañas:
 *   · lo abierto va en la URL (`?<id>.t=`): el elemento de la pila o las secciones del acordeón (`a,b`; `-` = ninguna);
 *   · con carga diferida, abrir lo que no está pintado pide la página al servidor (solo trae sus datos);
 *   · sin ella (o dentro de una ficha) todo está pintado y el cambio es instantáneo;
 *   · lo ya visto se queda pintado (oculto): lo escrito en una ficha no se pierde;
 *   · «Interfaz: activar subcontrol» desde un manejador (`vframe:abrir-pestana`).
 * Pila dentro de una ficha con «Mostrar según» de sus campos: se vuelve a decidir al escribir (mismo registro).
 */
import { evaluarValor, type ContextoValores } from "@velneo-builder/modelo";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { guardarPreferenciaAcordeon } from "@/app/preferencias";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

const igual = (a: unknown, b: unknown) => a === b || (a !== null && b !== null && a !== undefined && b !== undefined && String(a) === String(b));

function useParam(id: string) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [pidiendo, iniciar] = useTransition();
  const ir = useCallback(
    (valor: string | null, servidor: boolean) => {
      const q = new URLSearchParams(sp.toString());
      if (valor === null) q.delete(`${id}.t`);
      else q.set(`${id}.t`, valor);
      const url = `${ruta}${q.size ? `?${q.toString()}` : ""}`;
      if (servidor) iniciar(() => router.push(url, { scroll: false }));
      else window.history.replaceState(null, "", url);
    },
    [sp, ruta, id, router],
  );
  return { ir, pidiendo };
}

/** Escucha «Interfaz: activar subcontrol» para este contenedor. */
function useActivar(id: string, f: (hijo: string) => void) {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ control: string; pestana: string }>).detail;
      if (d.control === id) ref.current(d.pestana);
    };
    window.addEventListener("vframe:abrir-pestana", h);
    return () => window.removeEventListener("vframe:abrir-pestana", h);
  }, [id]);
}

// ---------------------------------------------------------------- pila

export interface ElementoPilaCliente {
  id: string;
  /** Valor ya calculado con el que se ve (si no depende de la ficha). */
  valor: unknown;
  /** Fórmula del valor (para recalcular en la ficha). */
  formula: string | null;
  porDefecto: boolean;
}

export function PilaCliente(p: {
  id: string;
  activa: string;
  elementos: ElementoPilaCliente[];
  paneles: Record<string, ReactNode>;
  /** Todo pintado: cambio al momento (ficha, sin carga diferida, lienzo). */
  local: boolean;
  /** «Mostrar según» para recalcular con lo que se escribe en la ficha. */
  segun: string | null;
  valores: ContextoValores | null;
  className: string;
  diseno: boolean;
}) {
  const ev = useEventos();
  const ficha = useFicha();
  const raiz = useRef<HTMLDivElement>(null);
  const [activa, setActiva] = useState(p.activa);
  const { ir, pidiendo } = useParam(p.id);
  const vistos = useRef<Record<string, ReactNode>>({});
  vistos.current = { ...vistos.current, ...p.paneles };
  useEffect(() => setActiva(p.activa), [p.activa]);

  const cambiar = useCallback(
    (id: string, url: boolean) => {
      if (id === activa) return;
      setActiva(id);
      if (url && !p.diseno) ir(id, !p.local && !(id in vistos.current));
      const s = { control: p.id, senal: "alCambiar" };
      if (ev?.tiene(s)) void ev.disparar(s, null);
    },
    [activa, ir, p.local, p.id, p.diseno, ev],
  );
  useActivar(p.id, (hijo) => p.elementos.some((e) => e.id === hijo) && cambiar(hijo, true));

  // Dentro de una ficha: «Mostrar según #TIPO» cambia al escribir en el campo (mismo registro).
  useEffect(() => {
    if (!p.segun || !ficha || !p.valores || !p.local) return;
    const el = raiz.current?.closest("form") ?? document;
    const recalcular = () => {
      const fila = ficha.leer() ?? {};
      const ctx = { ...p.valores!, fila } as ContextoValores;
      let v: unknown;
      try {
        v = evaluarValor(p.segun!, ctx);
      } catch {
        return;
      }
      const valorDe = (e: ElementoPilaCliente) => {
        if (!e.formula) return e.valor;
        try {
          return evaluarValor(e.formula, ctx);
        } catch {
          return e.valor;
        }
      };
      const e = p.elementos.find((x) => igual(valorDe(x), v)) ?? p.elementos.find((x) => x.porDefecto);
      cambiar(e?.id ?? "", false);
    };
    el.addEventListener("input", recalcular);
    el.addEventListener("change", recalcular);
    return () => {
      el.removeEventListener("input", recalcular);
      el.removeEventListener("change", recalcular);
    };
  }, [p.segun, p.valores, p.local, p.elementos, ficha, cambiar]);

  return (
    <div ref={raiz} className={`${p.className} ${pidiendo ? "cargando" : ""}`} aria-busy={pidiendo || undefined}>
      {p.elementos.map((e) => {
        const contenido = p.paneles[e.id] ?? vistos.current[e.id];
        const sel = e.id === activa;
        if (!contenido && !sel) return null;
        return (
          <div key={e.id} className="vf-pila-elemento" data-panel-de={p.id} hidden={!sel}>
            {contenido ?? <div className="vf-pestana-cargando" aria-live="polite">Cargando…</div>}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- acordeón

export interface SeccionCliente {
  id: string;
  titulo: string;
  icono: ReactNode;
  contador: string | null;
  aviso: boolean;
  activo: boolean;
  oculto?: boolean;
}

export function AcordeonCliente(p: {
  pagina: string;
  id: string;
  abiertas: string[];
  secciones: SeccionCliente[];
  paneles: Record<string, ReactNode>;
  local: boolean;
  soloUna: boolean;
  recordar: boolean;
  estilo: string;
  className: string;
  diseno: boolean;
}) {
  const ev = useEventos();
  const raiz = useRef<HTMLDivElement>(null);
  const base = useId();
  const [abiertas, setAbiertas] = useState<string[]>(p.abiertas);
  const [errores, setErrores] = useState<Set<string>>(new Set());
  const { ir, pidiendo } = useParam(p.id);
  const vistos = useRef<Record<string, ReactNode>>({});
  vistos.current = { ...vistos.current, ...p.paneles };
  useEffect(() => setAbiertas(p.abiertas), [p.abiertas]);

  const poner = useCallback(
    (nuevas: string[]) => {
      setAbiertas(nuevas);
      if (p.diseno) return;
      const faltan = nuevas.some((x) => !(x in vistos.current));
      ir(nuevas.length ? nuevas.join(",") : "-", !p.local && faltan);
      if (p.recordar) void guardarPreferenciaAcordeon({ pagina: p.pagina, nodo: p.id, abiertas: nuevas }).catch(() => {});
      const s = { control: p.id, senal: "alCambiar" };
      if (ev?.tiene(s)) void ev.disparar(s, null);
    },
    [ir, p.local, p.diseno, p.recordar, p.pagina, p.id, ev],
  );
  const alternar = (id: string, abrir?: boolean) => {
    const esta = abiertas.includes(id);
    const quiere = abrir ?? !esta;
    if (quiere === esta) return;
    poner(quiere ? (p.soloUna ? [id] : [...abiertas, id]) : abiertas.filter((x) => x !== id));
  };
  useActivar(p.id, (hijo) => p.secciones.some((s) => s.id === hijo) && alternar(hijo, true));

  // Errores de campos dentro de una sección (ficha): punto en la cabecera y, si el navegador rechaza el envío por
  // un campo de una sección cerrada, se abre.
  const alternarRef = useRef(alternar);
  alternarRef.current = alternar;
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const revisar = () => {
      const n = new Set<string>();
      for (const panel of el.querySelectorAll<HTMLElement>(`[data-panel-de="${p.id}"]`)) if (panel.querySelector('[aria-invalid="true"]')) n.add(panel.dataset.seccion!);
      setErrores((v) => (v.size === n.size && [...n].every((x) => v.has(x)) ? v : n));
    };
    const invalido = (e: Event) => {
      const panel = (e.target as HTMLElement).closest<HTMLElement>(`[data-panel-de="${p.id}"]`);
      if (panel?.hidden) alternarRef.current(panel.dataset.seccion!, true);
    };
    const mo = new MutationObserver(revisar);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-invalid"] });
    el.addEventListener("invalid", invalido, true);
    revisar();
    return () => {
      mo.disconnect();
      el.removeEventListener("invalid", invalido, true);
    };
  }, [p.id]);

  return (
    <div ref={raiz} className={`${p.className} vf-acordeon-${p.estilo} ${pidiendo ? "cargando" : ""}`}>
      {p.secciones.map((s) => {
        const abierta = abiertas.includes(s.id);
        const contenido = p.paneles[s.id] ?? vistos.current[s.id];
        const idc = `${base}-${s.id}`;
        return (
          <section key={s.id} className={`vf-acordeon-seccion ${abierta ? "abierta" : ""} ${s.oculto ? "vf-oculto-diseno" : ""}`} data-seccion-cabecera={s.id}>
            <h3 className="vf-acordeon-titulo">
              <button type="button" id={`${idc}-b`} aria-expanded={abierta} aria-controls={`${idc}-p`} aria-disabled={!s.activo || undefined} onClick={() => s.activo && alternar(s.id)} data-seccion={s.id}>
                <span className="vf-acordeon-flecha" aria-hidden="true">
                  ›
                </span>
                {s.icono}
                <span className="vf-acordeon-texto">{s.titulo}</span>
                {s.contador !== null && <span className={`vf-pestana-contador ${s.contador === "0" ? "cero" : ""}`}>{s.contador}</span>}
                {(s.aviso || errores.has(s.id)) && <span className="vf-pestana-aviso" role="img" aria-label={errores.has(s.id) ? "Hay campos con errores" : "Aviso"} />}
              </button>
            </h3>
            <div id={`${idc}-p`} role="region" aria-labelledby={`${idc}-b`} className="vf-acordeon-panel" data-panel-de={p.id} data-seccion={s.id} hidden={!abierta}>
              {contenido ?? (abierta ? <div className="vf-pestana-cargando" aria-live="polite">Cargando…</div> : null)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- pasos

export interface PasoCliente {
  id: string;
  titulo: string;
  descripcion: string | null;
  icono: ReactNode;
  /** «Incluir si» (fórmula de la ficha): se recalcula al escribir. null = siempre. */
  incluirSi: string | null;
  /** Lo que dio «Incluir si» con el registro cargado. */
  incluido: boolean;
  resumen: boolean;
  activo: boolean;
  oculto?: boolean;
}

/** Lo escrito en un campo de la ficha, como se lee (para el resumen). */
function valorVisible(c: HTMLElement): string {
  const fecha = (v: string, t: string) => {
    if (!v) return "";
    const d = new Date(t === "time" ? `1970-01-01T${v}` : v);
    if (Number.isNaN(d.getTime())) return v;
    return t === "date" ? d.toLocaleDateString("es-ES") : t === "time" ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
  };
  const radios = [...c.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  if (radios.length) {
    const r = radios.find((x) => x.checked);
    return r ? (r.closest("label")?.textContent ?? r.value).trim() : "";
  }
  const sel = c.querySelector("select");
  if (sel) return sel.selectedOptions[0]?.value ? (sel.selectedOptions[0].textContent ?? "").trim() : "";
  const casilla = c.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (casilla) return casilla.checked ? "Sí" : "No";
  const combo = c.querySelector<HTMLInputElement>('input[role="combobox"]');
  if (combo) return combo.value.trim();
  const e = c.querySelector<HTMLInputElement | HTMLTextAreaElement>('input:not([type="hidden"]), textarea');
  if (e) return ["date", "time", "datetime-local"].includes(e.type) ? fecha(e.value, e.type) : e.value.trim();
  return (c.querySelector("output")?.textContent ?? "").trim();
}

function camposDe(panel: HTMLElement): { etiqueta: string; valor: string }[] {
  return [...panel.querySelectorAll<HTMLElement>(".campo")].map((c) => ({
    etiqueta: (c.querySelector("label, .campo-etiqueta")?.textContent ?? "").replace(/\s*\*\s*$/, "").trim(),
    valor: valorVisible(c),
  }));
}

const CAMPOS_FORM = "input:not([type=hidden]), select, textarea";

/**
 * Formulario por pasos (ASISTENTE-FORMULARIOS.md §3). Todos los pasos están pintados (lo escrito no se pierde) y se
 * ve uno. Dentro de una ficha: «Siguiente» valida los campos del paso y «Finalizar» envía la ficha (un solo
 * guardado, al final). El paso va en la URL con historial: «atrás» vuelve al anterior. Con validación, una URL a un
 * paso posterior lleva al primer paso con errores.
 */
export function PasosCliente(p: {
  id: string;
  activa: string;
  pasos: PasoCliente[];
  paneles: Record<string, ReactNode>;
  enFicha: boolean;
  valores: ContextoValores | null;
  indicador: string;
  validar: boolean;
  permitirSaltar: boolean;
  textos: { anterior: string; siguiente: string; finalizar: string };
  className: string;
  diseno: boolean;
}) {
  const ev = useEventos();
  const ficha = useFicha();
  const ruta = usePathname();
  const sp = useSearchParams();
  const raiz = useRef<HTMLDivElement>(null);
  const base = useId();
  const param = `${p.id}.t`;
  const [local, setLocal] = useState(p.activa);
  const [incluidos, setIncluidos] = useState<Record<string, boolean>>(() => Object.fromEntries(p.pasos.map((x) => [x.id, x.incluido])));
  const [hechos, setHechos] = useState<Set<string>>(new Set());
  const [resumen, setResumen] = useState<{ paso: string; titulo: string; campos: { etiqueta: string; valor: string }[] }[]>([]);
  const [anuncio, setAnuncio] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => setLocal(p.activa), [p.activa]);

  // El paso de la URL manda («atrás» y «adelante» del navegador); ir() lo pone en los dos sitios.
  const desdeUrl = sp.get(param);
  useEffect(() => {
    if (!p.diseno && desdeUrl) setLocal(desdeUrl);
  }, [desdeUrl, p.diseno]);
  const lista = p.pasos.filter((x) => incluidos[x.id] !== false);
  const pedido = local;
  const actual = lista.find((x) => x.id === pedido)?.id ?? lista[0]?.id ?? "";
  const indice = lista.findIndex((x) => x.id === actual);
  const ultimo = indice === lista.length - 1;

  const panel = (id: string) => raiz.current?.querySelector<HTMLElement>(`[data-panel-de="${p.id}"][data-paso="${id}"]`) ?? null;
  const valido = (id: string, avisar: boolean) => {
    if (!p.validar) return true;
    const campos = [...(panel(id)?.querySelectorAll<HTMLInputElement>(CAMPOS_FORM) ?? [])];
    const malo = campos.find((c) => !c.disabled && !c.checkValidity());
    if (malo && avisar) {
      malo.reportValidity();
      malo.focus();
    }
    return !malo;
  };

  const ir = useCallback(
    (id: string, como: "push" | "replace" = "push") => {
      setLocal(id);
      if (p.diseno) return;
      const q = new URLSearchParams(window.location.search);
      q.set(param, id);
      const url = `${ruta}?${q.toString()}`;
      if (como === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [p.diseno, param, ruta],
  );

  // Cambio de paso: anunciarlo, llevar el foco al título, la señal y, si es el resumen, leer lo escrito.
  const previo = useRef(actual);
  useEffect(() => {
    if (previo.current === actual) return;
    previo.current = actual;
    const paso = lista[indice];
    if (!paso) return;
    setAnuncio(`Paso ${indice + 1} de ${lista.length}: ${paso.titulo}`);
    if (!p.diseno) panel(actual)?.querySelector<HTMLElement>(".vf-paso-titulo")?.focus();
    const s = { control: p.id, senal: "alCambiar" };
    if (!p.diseno && ev?.tiene(s)) void ev.disparar(s, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual]);

  // El resumen se calcula al verse (con lo escrito en los pasos incluidos anteriores).
  useEffect(() => {
    const paso = lista[indice];
    if (!paso?.resumen) return;
    setResumen(
      lista
        .slice(0, indice)
        .filter((x) => !x.resumen)
        .map((x) => ({ paso: x.id, titulo: x.titulo, campos: panel(x.id) ? camposDe(panel(x.id)!) : [] }))
        .filter((x) => x.campos.length),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual, incluidos]);

  // Con validación no se llega por la URL a un paso posterior: al primero con errores.
  useEffect(() => {
    if (p.diseno || !p.validar) return;
    for (const x of lista.slice(0, indice)) if (!valido(x.id, false)) return ir(x.id, "replace");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual]);

  // «Incluir si» con lo que se escribe en la ficha (mismo registro): pasos que aparecen y desaparecen.
  useEffect(() => {
    const conCondicion = p.pasos.filter((x) => x.incluirSi);
    if (!conCondicion.length || !ficha || !p.valores) return;
    const el = raiz.current?.closest("form") ?? raiz.current;
    if (!el) return;
    const recalcular = () => {
      const ctx = { ...p.valores!, fila: ficha.leer() ?? {} } as ContextoValores;
      const n: Record<string, boolean> = {};
      for (const x of conCondicion) {
        try {
          const v = evaluarValor(x.incluirSi!, ctx);
          n[x.id] = v !== null && v !== false && v !== 0 && v !== "" && v !== "0";
        } catch {
          n[x.id] = true;
        }
      }
      setIncluidos((a) => (Object.entries(n).every(([k, v]) => a[k] === v) ? a : { ...a, ...n }));
    };
    el.addEventListener("input", recalcular);
    el.addEventListener("change", recalcular);
    return () => {
      el.removeEventListener("input", recalcular);
      el.removeEventListener("change", recalcular);
    };
  }, [p.pasos, p.valores, ficha]);

  const siguiente = async () => {
    if (p.diseno || ultimo) return;
    if (!valido(actual, true)) return;
    const s = { control: p.id, senal: "antesDeAvanzar" };
    if (ev?.tiene(s)) {
      const r = await ev.disparar(s, ficha?.leer() ?? null);
      if (!r || r.cancelado || r.error) return;
    }
    setHechos((h) => new Set(h).add(actual));
    ir(lista[indice + 1]!.id);
  };
  const anterior = () => !p.diseno && indice > 0 && ir(lista[indice - 1]!.id);
  const saltar = (destino: number) => {
    if (p.diseno || destino === indice) return;
    if (destino > indice) {
      // Hacia delante, solo a pasos ya alcanzados y pasando por los de en medio (validados).
      for (let i = indice; i < destino; i++) if (!valido(lista[i]!.id, i === indice)) return i === indice ? undefined : ir(lista[i]!.id);
    }
    ir(lista[destino]!.id);
  };
  const alcanzable = (i: number) => p.permitirSaltar && (i < indice || lista.slice(0, i).every((x) => hechos.has(x.id)));
  useActivar(p.id, (hijo) => lista.some((x) => x.id === hijo) && ir(hijo));

  // Si el navegador rechaza el envío por un campo de otro paso, se va a ese paso.
  const irRef = useRef(ir);
  irRef.current = ir;
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const invalido = (e: Event) => {
      const pn = (e.target as HTMLElement).closest<HTMLElement>(`[data-panel-de="${p.id}"]`);
      if (pn?.hidden) irRef.current(pn.dataset.paso!);
    };
    el.addEventListener("invalid", invalido, true);
    return () => el.removeEventListener("invalid", invalido, true);
  }, [p.id]);

  const finalizar = async () => {
    if (p.diseno || enviando) return;
    if (!valido(actual, true)) return;
    if (p.enFicha) return raiz.current?.closest("form")?.requestSubmit();
    const s = { control: p.id, senal: "alFinalizar" };
    if (!ev?.tiene(s)) return;
    setEnviando(true);
    try {
      await ev.disparar(s, null);
    } finally {
      setEnviando(false);
    }
  };

  const ocupado = enviando || !!ficha?.ocupado;
  return (
    <div
      ref={raiz}
      className={`${p.className} vf-pasos-${p.indicador}`}
      onKeyDown={(e) => {
        // Intro en un campo avanza (no envía la ficha hasta el último paso).
        if (e.key !== "Enter" || e.defaultPrevented || ultimo) return;
        const t = e.target as HTMLElement;
        if (t.tagName !== "INPUT" || ["button", "submit", "checkbox", "radio"].includes((t as HTMLInputElement).type)) return;
        e.preventDefault();
        void siguiente();
      }}
    >
      <div className="sr-only" aria-live="polite">
        {anuncio}
      </div>
      {p.indicador === "barra" ? (
        <div className="vf-pasos-barra">
          <div className="vf-pasos-barra-texto">
            Paso {indice + 1} de {lista.length}
            {lista[indice] ? ` · ${lista[indice]!.titulo}` : ""}
          </div>
          <div className="vf-pasos-progreso" role="progressbar" aria-valuemin={1} aria-valuemax={lista.length} aria-valuenow={indice + 1} aria-label="Progreso">
            <span style={{ width: `${lista.length ? ((indice + 1) / lista.length) * 100 : 0}%` }} />
          </div>
        </div>
      ) : (
        <ol className="vf-pasos-indicador" aria-label="Pasos">
          {lista.map((x, i) => {
            const estado = i === indice ? "actual" : i < indice || hechos.has(x.id) ? "hecho" : "pendiente";
            const contenido = (
              <>
                <span className="vf-pasos-numero" aria-hidden="true">
                  {estado === "hecho" ? "✓" : i + 1}
                </span>
                <span className="vf-pasos-nombre">
                  {x.icono}
                  {x.titulo}
                </span>
              </>
            );
            return (
              <li key={x.id} className={`vf-pasos-item ${estado} ${x.oculto ? "vf-oculto-diseno" : ""}`} aria-current={i === indice ? "step" : undefined}>
                {alcanzable(i) && i !== indice && !p.diseno ? (
                  <button type="button" onClick={() => saltar(i)} aria-label={`Ir al paso ${i + 1}: ${x.titulo}`}>
                    {contenido}
                  </button>
                ) : (
                  <span className="vf-pasos-fijo">{contenido}</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="vf-pasos-cuerpo">
        {p.pasos.map((x) => {
          const sel = x.id === actual;
          const incluido = incluidos[x.id] !== false;
          return (
            <fieldset key={x.id} className="vf-paso-panel" data-panel-de={p.id} data-paso={x.id} hidden={!sel} disabled={!incluido || undefined} aria-labelledby={`${base}-${x.id}`}>
              <div className="vf-paso-cabecera">
                <h3 className="vf-paso-titulo" id={`${base}-${x.id}`} tabIndex={-1}>
                  {x.titulo}
                </h3>
                {x.descripcion && <p className="vf-paso-descripcion">{x.descripcion}</p>}
              </div>
              {x.resumen && (
                <div className="vf-paso-resumen">
                  {p.diseno ? (
                    <p className="nota">Aquí sale lo escrito en los pasos anteriores, con «Cambiar» para volver a cada uno.</p>
                  ) : resumen.length === 0 ? (
                    <p className="nota">No hay datos que revisar.</p>
                  ) : (
                    resumen.map((r) => (
                      <section key={r.paso} className="vf-resumen-bloque">
                        <div className="vf-resumen-cabecera">
                          <h4>{r.titulo}</h4>
                          <button type="button" className="enlace" onClick={() => ir(r.paso)}>
                            Cambiar<span className="sr-only"> {r.titulo}</span>
                          </button>
                        </div>
                        <dl>
                          {r.campos.map((c, i) => (
                            <div key={i}>
                              <dt>{c.etiqueta}</dt>
                              <dd>{c.valor || "—"}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    ))
                  )}
                </div>
              )}
              {p.paneles[x.id]}
            </fieldset>
          );
        })}
        <div className="vf-pasos-botones">
          {indice > 0 && (
            <button type="button" className="boton boton-secundario" onClick={anterior} disabled={ocupado}>
              {p.textos.anterior}
            </button>
          )}
          {!ultimo ? (
            <button type="button" className="boton" onClick={() => void siguiente()} disabled={ocupado}>
              {p.textos.siguiente}
            </button>
          ) : (
            <button type="button" className="boton" onClick={() => void finalizar()} disabled={ocupado || (!p.enFicha && !ev?.tiene({ control: p.id, senal: "alFinalizar" }))}>
              {ocupado ? "Guardando…" : p.textos.finalizar}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
