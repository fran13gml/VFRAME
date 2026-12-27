"use client";
/**
 * Vista «Propios» (IA-APP-COMPLETA.md §6): los componentes y comandos propios de esta app (app.json › componentes y
 * comandos). Se ven, se editan en JSON con comprobación al momento, se prueban (los HTML, en el mismo marco aislado
 * que en la app) y se quitan. Los que hizo la IA llevan su petición en «origen».
 */
import { ComandoPropio, ComponentePropio, documentoHtml, type ComandoPropio as TComando, type ComponentePropio as TComponente } from "@velneo-builder/modelo";
import { Plus, Puzzle, Sparkles, Terminal, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useEditor } from "./estado";

const NUEVO_COMPUESTO: TComponente = {
  tipo: "compuesto",
  nombre: "Nuevo compuesto",
  descripcion: "",
  propiedades: { titulo: { tipo: "texto", etiqueta: "Título", requerida: false } },
  senales: [],
  contenido: { id: "caja", tipo: "grupo", props: { titulo: "{{titulo}}" }, hijos: [{ id: "texto", tipo: "texto", props: { texto: "Contenido" } }] },
  manejadores: {},
  conexiones: [],
  origen: { tipo: "manual" },
};
const NUEVO_HTML: TComponente = {
  tipo: "html",
  nombre: "Nuevo componente HTML",
  descripcion: "",
  propiedades: { texto: { tipo: "texto", etiqueta: "Texto", requerida: false, defecto: "Hola" } },
  senales: [{ id: "alPulsar", nombre: "Al pulsar", descripcion: "", variables: ["VALOR"] }],
  html: '<button id="b" type="button"></button>',
  css: "button{font:inherit;padding:6px 12px}",
  js: "vframe.alCambiar(function(s){document.getElementById('b').textContent=s.props.texto;});\ndocument.getElementById('b').onclick=function(){vframe.emitir('alPulsar',{VALOR:1});};",
  alto: 80,
  origen: { tipo: "manual" },
};
const NUEVO_COMANDO: TComando = { nombre: "Nuevo comando", descripcion: "", parametros: { ENTRADA: { tipo: "texto", requerido: false } }, salida: "SALIDA", variables: { SALIDA: { tipo: "texto" } }, instrucciones: [{ cmd: "set", variable: "SALIDA", valor: "ENTRADA" }], origen: { tipo: "manual" } };

type Sel = { tipo: "componente" | "comando"; id: string } | null;

export function VistaPropios() {
  const { app, hacer } = useEditor();
  const comps = app.app.componentes ?? {};
  const cmds = app.app.comandos ?? {};
  const [sel, setSel] = useState<Sel>(() => {
    const c = Object.keys(comps)[0];
    if (c) return { tipo: "componente", id: c };
    const k = Object.keys(cmds)[0];
    return k ? { tipo: "comando", id: k } : null;
  });
  const usos = useMemo(() => {
    const m = new Map<string, number>();
    const ver = (n: { tipo: string; props?: Record<string, unknown>; hijos?: unknown[] }) => {
      if (n.tipo === "propio") m.set(String(n.props?.componente), (m.get(String(n.props?.componente)) ?? 0) + 1);
      for (const h of (n.hijos ?? []) as (typeof n)[]) ver(h);
    };
    const instr = (l: unknown[]) => {
      for (const i of l as Record<string, unknown>[]) {
        if (i.cmd === "comandoPropio") m.set(`CMD:${String(i.comando)}`, (m.get(`CMD:${String(i.comando)}`) ?? 0) + 1);
        for (const v of Object.values(i)) if (Array.isArray(v) && v.length && typeof v[0] === "object") instr(v);
      }
    };
    for (const p of app.paginas) {
      ver(p.raiz);
      for (const h of Object.values(p.manejadores ?? {})) instr(h.instrucciones ?? []);
    }
    return m;
  }, [app.paginas]);

  const crear = (tipo: "compuesto" | "html" | "comando") => {
    if (tipo === "comando") {
      let id = "NUEVO";
      for (let i = 2; id in cmds; i++) id = `NUEVO_${i}`;
      hacer([{ op: "cambiarApp", ruta: ["comandos", id], valor: NUEVO_COMANDO }], "Nuevo comando propio");
      setSel({ tipo: "comando", id });
      return;
    }
    let id = tipo === "html" ? "nuevoHtml" : "nuevoCompuesto";
    for (let i = 2; id in comps; i++) id = `${tipo === "html" ? "nuevoHtml" : "nuevoCompuesto"}${i}`;
    hacer([{ op: "cambiarApp", ruta: ["componentes", id], valor: tipo === "html" ? NUEVO_HTML : NUEVO_COMPUESTO }], "Nuevo componente propio");
    setSel({ tipo: "componente", id });
  };

  const actual = sel ? (sel.tipo === "componente" ? comps[sel.id] : cmds[sel.id]) : undefined;
  return (
    <section className="propios" aria-label="Componentes y comandos propios">
      <aside className="propios-lista">
        <div className="propios-cabecera">
          <strong>Componentes</strong>
          <button type="button" className="boton-icono" title="Nuevo compuesto (con componentes de serie)" aria-label="Nuevo compuesto" onClick={() => crear("compuesto")}>
            <Plus size={14} />
          </button>
          <button type="button" className="boton-icono" title="Nuevo componente HTML aislado" aria-label="Nuevo componente HTML" onClick={() => crear("html")}>
            <Puzzle size={14} />
          </button>
        </div>
        {Object.entries(comps).map(([k, d]) => (
          <button key={k} type="button" className={`propios-item ${sel?.tipo === "componente" && sel.id === k ? "activo" : ""}`} onClick={() => setSel({ tipo: "componente", id: k })}>
            {d.origen?.tipo === "ia" ? <Sparkles size={13} aria-label="Hecho por la IA" /> : <Puzzle size={13} aria-hidden />}
            <span>{d.nombre}</span>
            <small>
              {d.tipo === "html" ? "HTML" : "compuesto"} · {usos.get(k) ?? 0} usos
            </small>
          </button>
        ))}
        {!Object.keys(comps).length && <p className="prop-ayuda">Sin componentes propios. La IA los propone cuando falta algo en el catálogo.</p>}
        <div className="propios-cabecera">
          <strong>Comandos</strong>
          <button type="button" className="boton-icono" title="Nuevo comando propio" aria-label="Nuevo comando" onClick={() => crear("comando")}>
            <Plus size={14} />
          </button>
        </div>
        {Object.entries(cmds).map(([k, c]) => (
          <button key={k} type="button" className={`propios-item ${sel?.tipo === "comando" && sel.id === k ? "activo" : ""}`} onClick={() => setSel({ tipo: "comando", id: k })}>
            {c.origen?.tipo === "ia" ? <Sparkles size={13} aria-label="Hecho por la IA" /> : <Terminal size={13} aria-hidden />}
            <span>{k}</span>
            <small>
              {c.nombre} · {usos.get(`CMD:${k}`) ?? 0} usos
            </small>
          </button>
        ))}
      </aside>
      <div className="propios-detalle">
        {sel && actual ? (
          <EditorDefinicion key={`${sel.tipo}:${sel.id}`} sel={sel} valor={actual} usos={usos.get(sel.tipo === "comando" ? `CMD:${sel.id}` : sel.id) ?? 0} alQuitar={() => setSel(null)} />
        ) : (
          <p className="prop-ayuda">Elige uno a la izquierda o crea uno nuevo.</p>
        )}
      </div>
    </section>
  );
}

function EditorDefinicion({ sel, valor, usos, alQuitar }: { sel: NonNullable<Sel>; valor: TComponente | TComando; usos: number; alQuitar: () => void }) {
  const { hacer } = useEditor();
  const [texto, setTexto] = useState(() => JSON.stringify(valor, null, 2));
  const ruta = sel.tipo === "componente" ? ["componentes", sel.id] : ["comandos", sel.id];
  const analizado = useMemo(() => {
    try {
      const crudo = JSON.parse(texto) as unknown;
      const r = (sel.tipo === "componente" ? ComponentePropio : ComandoPropio).safeParse(crudo);
      return r.success ? { ok: true as const, valor: crudo, dato: r.data } : { ok: false as const, errores: r.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`) };
    } catch (e) {
      return { ok: false as const, errores: [`JSON: ${e instanceof Error ? e.message : String(e)}`] };
    }
  }, [texto, sel.tipo]);
  const cambiado = texto !== JSON.stringify(valor, null, 2);
  const html = analizado.ok && sel.tipo === "componente" && (analizado.dato as TComponente).tipo === "html" ? (analizado.dato as Extract<TComponente, { tipo: "html" }>) : null;
  const origen = (valor as { origen?: { tipo: string; peticion?: string } }).origen;
  return (
    <div className="propios-editor">
      <header className="propios-editor-cabecera">
        <h3>
          {sel.tipo === "comando" ? `Comando ${sel.id}` : sel.id} <small>{usos} usos</small>
        </h3>
        <button type="button" className="boton" disabled={!analizado.ok || !cambiado} onClick={() => hacer([{ op: "cambiarApp", ruta, valor: analizado.ok ? analizado.valor : valor }], `Cambiar ${sel.id}`)}>
          Guardar
        </button>
        <button
          type="button"
          className="boton boton-secundario"
          title={usos ? "Está en uso: quitarlo deja esos usos con error" : "Quitar"}
          onClick={() => {
            hacer([{ op: "cambiarApp", ruta, valor: undefined }], `Quitar ${sel.id}`);
            alQuitar();
          }}
        >
          <Trash2 size={14} /> Quitar
        </button>
      </header>
      {origen?.tipo === "ia" && origen.peticion && <p className="prop-ayuda">Lo propuso la IA para: «{origen.peticion}»</p>}
      <textarea className="entrada entrada-mono propios-json" spellCheck={false} aria-label={`Definición de ${sel.id} (JSON)`} value={texto} onChange={(e) => setTexto(e.target.value)} rows={24} />
      {!analizado.ok && (
        <ul className="plan-avisos" role="alert">
          {analizado.errores.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {html && (
        <div className="propios-prueba">
          <div className="plan-etiqueta">Prueba (marco aislado, con los valores por defecto y sin datos)</div>
          <iframe
            title={`Prueba de ${html.nombre}`}
            sandbox="allow-scripts"
            style={{ height: html.alto }}
            srcDoc={documentoHtml(html, "prueba").replace(
              "</body>",
              `<script>window.postMessage({canal:"prueba",tipo:"estado",props:${JSON.stringify(Object.fromEntries(Object.entries(html.propiedades).map(([k, p]) => [k, p.defecto ?? null]))).replace(/</g, "\\u003c")},datos:[]},"*")</script></body>`,
            )}
          />
        </div>
      )}
    </div>
  );
}
