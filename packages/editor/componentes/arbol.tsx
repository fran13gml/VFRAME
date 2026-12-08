"use client";
/** Barra izquierda: la app, sus páginas y el árbol de componentes; debajo, los objetos de Velneo (esquema). */
import { declaracion, duplicarNodo, idLibre, type Nodo, type Pagina } from "@velneo-builder/modelo";
import { ChevronDown, ChevronRight, Copy, Database, FilePlus2, Search, Trash2, Workflow } from "lucide-react";
import { useMemo, useState } from "react";
import { resumenNodo } from "@/lib/contexto";
import { useEditor } from "./estado";
import { Icono } from "./iconos";

export function Arbol() {
  const { app, seleccion, seleccionar } = useEditor();
  return (
    <nav className="arbol" aria-label="Estructura de la app">
      <div className="arbol-seccion">
        <div className="arbol-titulo">
          <span>Páginas</span>
          <NuevaPagina />
        </div>
        <button type="button" className={`arbol-fila nivel-0 ${seleccion.tipo === "app" ? "sel" : ""}`} onClick={() => seleccionar({ tipo: "app" })}>
          <span className="arbol-flecha" />
          <Icono nombre="app" />
          <span className="arbol-nombre">{app.app.nombre}</span>
        </button>
        {app.paginas.map((p) => (
          <FilaPagina key={p.id} pagina={p} />
        ))}
      </div>
      <Velneo />
    </nav>
  );
}

function contarProblemas(problemas: ReturnType<typeof useEditor>["problemas"], pagina: string, ids: Set<string> | null) {
  let e = 0;
  let a = 0;
  for (const p of problemas) {
    if (p.pagina !== pagina) continue;
    if (ids && (!p.nodo || !ids.has(p.nodo))) continue;
    if (p.nivel === "error") e++;
    else a++;
  }
  return { e, a };
}

function Marcas(p: { e: number; a: number }) {
  return (
    <span className="marcas">
      {p.e > 0 && <span className="marca marca-error" title={`${p.e} errores`}>{p.e}</span>}
      {p.a > 0 && <span className="marca marca-aviso" title={`${p.a} avisos`}>{p.a}</span>}
    </span>
  );
}

function FilaPagina(p: { pagina: Pagina }) {
  const { seleccion, seleccionar, problemas, app, hacer } = useEditor();
  const [abierta, setAbierta] = useState(true);
  const sel = seleccion.tipo === "pagina" && seleccion.pagina === p.pagina.id;
  const m = contarProblemas(problemas, p.pagina.id, null);
  return (
    <>
      <div className={`arbol-fila nivel-0 ${sel ? "sel" : ""}`}>
        <button type="button" className="arbol-flecha" onClick={() => setAbierta(!abierta)} aria-label={abierta ? "Plegar" : "Desplegar"}>
          {abierta ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        <button type="button" className="arbol-principal" onClick={() => seleccionar({ tipo: "pagina", pagina: p.pagina.id })}>
          <Icono nombre="pagina" />
          <span className="arbol-nombre">{p.pagina.titulo ?? p.pagina.id}</span>
          <span className="arbol-detalle">{p.pagina.ruta}</span>
        </button>
        <Marcas {...m} />
        {app.paginas.length > 1 && (
          <span className="arbol-acciones">
            <button
              type="button"
              className="boton-icono peligro"
              title="Borrar página"
              onClick={() => {
                if (confirm(`¿Borrar la página «${p.pagina.titulo ?? p.pagina.id}»? Se puede deshacer.`)) hacer({ op: "borrarPagina", pagina: p.pagina.id }, `Borrar página ${p.pagina.id}`, { tipo: "app" });
              }}
            >
              <Trash2 size={13} />
            </button>
          </span>
        )}
      </div>
      {abierta && <FilaNodo pagina={p.pagina} nodo={p.pagina.raiz} nivel={1} />}
    </>
  );
}

function FilaNodo(p: { pagina: Pagina; nodo: Nodo; nivel: number }) {
  const { seleccion, seleccionar, problemas, app, hacer } = useEditor();
  const [abierto, setAbierto] = useState(true);
  const n = p.nodo;
  const decl = declaracion(n.tipo);
  const sel = seleccion.tipo === "nodo" && seleccion.pagina === p.pagina.id && seleccion.nodo === n.id;
  const hijos = n.hijos ?? [];
  const esRaiz = n.id === p.pagina.raiz.id;
  const m = contarProblemas(problemas, p.pagina.id, new Set([n.id]));
  const resumen = resumenNodo(n);
  return (
    <>
      <div className={`arbol-fila nivel-${Math.min(p.nivel, 8)} ${sel ? "sel" : ""}`} style={{ paddingLeft: 8 + p.nivel * 14 }}>
        {hijos.length ? (
          <button type="button" className="arbol-flecha" onClick={() => setAbierto(!abierto)} aria-label={abierto ? "Plegar" : "Desplegar"}>
            {abierto ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
        ) : (
          <span className="arbol-flecha" />
        )}
        <button type="button" className="arbol-principal" onClick={() => seleccionar({ tipo: "nodo", pagina: p.pagina.id, nodo: n.id })} title={`${decl?.nombre ?? n.tipo} · ${n.id}`}>
          <Icono nombre={decl?.icono ?? n.tipo} />
          <span className="arbol-nombre">{decl?.nombre ?? n.tipo}</span>
          {resumen && <span className="arbol-detalle">{resumen}</span>}
          {(n.roles || n.visibleSi) && <span className="arbol-insignia" title="Tiene roles o condiciones">◆</span>}
        </button>
        <Marcas {...m} />
        {!esRaiz && (
          <span className="arbol-acciones">
            <button
              type="button"
              className="boton-icono"
              title="Duplicar"
              onClick={() => {
                const op = duplicarNodo(app, p.pagina.id, n.id);
                hacer(op, `Duplicar ${n.id}`, op.op === "insertarNodo" ? { tipo: "nodo", pagina: p.pagina.id, nodo: op.nodo.id } : undefined);
              }}
            >
              <Copy size={13} />
            </button>
            <button type="button" className="boton-icono peligro" title="Borrar (Supr)" onClick={() => hacer({ op: "borrarNodo", pagina: p.pagina.id, nodo: n.id }, `Borrar ${n.id}`, { tipo: "pagina", pagina: p.pagina.id })}>
              <Trash2 size={13} />
            </button>
          </span>
        )}
      </div>
      {abierto && hijos.map((h) => <FilaNodo key={h.id} pagina={p.pagina} nodo={h} nivel={p.nivel + 1} />)}
    </>
  );
}

function NuevaPagina() {
  const { app, hacer } = useEditor();
  return (
    <button
      type="button"
      className="boton-icono"
      title="Nueva página"
      onClick={() => {
        const titulo = prompt("Título de la nueva página", "Nueva página");
        if (!titulo) return;
        const base = titulo
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "");
        const id = idLibre(base || "pagina", app.paginas.map((p) => p.id));
        const ruta = `/${id.replace(/_/g, "-")}`;
        hacer(
          { op: "crearPagina", pagina: { id, ruta, titulo, fuentes: {}, raiz: { id: "principal", tipo: "seccion", props: { titulo } } } },
          `Nueva página ${id}`,
          { tipo: "pagina", pagina: id },
        );
      }}
    >
      <FilePlus2 size={14} />
    </button>
  );
}

function Velneo() {
  const { esquema } = useEditor();
  const [filtro, setFiltro] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const tablas = useMemo(
    () => (esquema?.tablas ?? []).filter((t) => !filtro || `${t.id} ${t.nombre}`.toLowerCase().includes(filtro.toLowerCase())),
    [esquema, filtro],
  );
  if (!esquema) return <div className="arbol-seccion prop-ayuda">Sin esquema de Velneo (genera esquema.lock.json).</div>;
  return (
    <div className="arbol-seccion arbol-velneo">
      <div className="arbol-titulo">
        <span>Velneo</span>
        <span className="arbol-detalle">{esquema.origen.titulo ?? esquema.origen.url}</span>
      </div>
      <label className="buscador">
        <Search size={13} />
        <input placeholder="Buscar tabla…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      </label>
      {tablas.map((t) => (
        <div key={t.id}>
          <button type="button" className="arbol-fila nivel-0" onClick={() => setAbierta(abierta === t.id ? null : t.id)}>
            <span className="arbol-flecha">{abierta === t.id ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</span>
            <Database size={14} className="icono" />
            <span className="arbol-nombre">{t.id}</span>
            <span className="arbol-detalle">{t.nombre}</span>
          </button>
          {abierta === t.id &&
            t.campos.map((c) => (
              <div key={c.id} className="arbol-campo" title={c.nombre}>
                <code>{c.id}</code>
                <span className="arbol-detalle">{c.nombre}</span>
                <span className="tipo">{c.tipo}</span>
              </div>
            ))}
        </div>
      ))}
      {esquema.procesos.length > 0 && <div className="arbol-subtitulo">Procesos</div>}
      {esquema.procesos.map((p) => (
        <div key={p.id} className="arbol-campo" title={p.variables.map((v) => v.id).join(", ")}>
          <Workflow size={13} className="icono" />
          <code>{p.id}</code>
          <span className="arbol-detalle">{p.variables.length} variables</span>
        </div>
      ))}
    </div>
  );
}
