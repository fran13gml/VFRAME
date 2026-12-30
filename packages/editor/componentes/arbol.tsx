"use client";
/**
 * Barra izquierda con dos pestañas:
 *   · Estructura: carpetas y páginas; debajo, los componentes de la página abierta.
 *   · Velneo: los objetos de la instancia (tablas con sus campos, procesos, búsquedas). Es de consulta: los campos
 *     que se usan al editar aparecen en el panel de propiedades del componente seleccionado.
 */
import { declaracion, duplicarNodo, type Nodo, type Pagina } from "@velneo-builder/modelo";
import { ChevronDown, ChevronRight, Copy, Database, Search, Trash2, Workflow } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { resumenNodo } from "@/lib/contexto";
import { useEditor } from "./estado";
import { BotonProbarConexion } from "./conexion";
import { arrastrarCampos, finArrastre } from "./lienzo";
import { Icono } from "./iconos";
import { PaginasYCarpetas } from "./paginas";
import { GruposProyecto } from "./proyecto";

export function Arbol() {
  const { esquema } = useEditor();
  const [pestana, setPestana] = useState<"estructura" | "velneo">("estructura");
  // Desde el buscador (Ctrl+K): una tabla de Velneo abre esta pestaña.
  useEffect(() => {
    const ver = () => setPestana("velneo");
    window.addEventListener("vframe:ver-velneo", ver);
    return () => window.removeEventListener("vframe:ver-velneo", ver);
  }, []);
  return (
    <div className="lado-pestanas">
      <div className="pestanas pestanas-lado" role="tablist">
        <button type="button" role="tab" aria-selected={pestana === "estructura"} className={pestana === "estructura" ? "activa" : ""} onClick={() => setPestana("estructura")}>
          Estructura
        </button>
        <button type="button" role="tab" aria-selected={pestana === "velneo"} className={pestana === "velneo" ? "activa" : ""} onClick={() => setPestana("velneo")}>
          Velneo {esquema && <span className="contador">{esquema.tablas.length}</span>}
        </button>
      </div>
      <div className="lado-contenido">{pestana === "estructura" ? <Estructura alVerVelneo={() => setPestana("velneo")} nTablas={esquema?.tablas.length ?? 0} /> : <Velneo />}</div>
    </div>
  );
}

/**
 * Estructura: arriba las carpetas y páginas; abajo, los componentes de la página abierta (como en vDevelop,
 * donde se abre un objeto y se trabaja en él sin ver el interior de los demás).
 */
function Estructura(p: { alVerVelneo: () => void; nTablas: number }) {
  return (
    <div className="estructura">
      <nav className="estructura-paginas" aria-label="Páginas de la app">
        <PaginasYCarpetas />
      </nav>
      <GruposProyecto alVerVelneo={p.alVerVelneo} nTablas={p.nTablas} />
      <ArbolComponentes />
    </div>
  );
}

/** Árbol de componentes de la página abierta: en la barra izquierda y, en modo foco, en el inspector de la derecha. */
export function ArbolComponentes(p: { sinTitulo?: boolean } = {}) {
  const { pagina, seleccion, seleccionar } = useEditor();
  return (
    <nav className="estructura-componentes" aria-label="Componentes de la página">
      {!p.sinTitulo && (
        <div className="arbol-titulo">
          <span>{pagina ? `Capas · ${pagina.titulo ?? pagina.id}` : "Capas"}</span>
        </div>
      )}
      {pagina ? (
        <>
          <button type="button" className={`arbol-fila nivel-0 ${seleccion.tipo === "pagina" ? "sel" : ""}`} onClick={() => seleccionar({ tipo: "pagina", pagina: pagina.id })} title="Propiedades de la página: ruta, quién la ve, fuentes de datos">
            <span className="arbol-flecha" />
            <Icono nombre="pagina" />
            <span className="arbol-nombre">Página</span>
            <span className="arbol-detalle">ruta, roles, fuentes de datos</span>
          </button>
          <FilaNodo pagina={pagina} nodo={pagina.raiz} nivel={1} />
        </>
      ) : (
        <div className="arbol-pista">Abre una página (clic en ella) para ver y editar sus componentes.</div>
      )}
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
  const fila = useRef<HTMLDivElement>(null);
  // Lo elegido en el lienzo se ve en el árbol.
  useEffect(() => {
    if (sel) fila.current?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  return (
    <>
      <div
        ref={fila}
        className={`arbol-fila nivel-${Math.min(p.nivel, 8)} ${sel ? "sel" : ""}`}
        style={{ paddingLeft: 8 + p.nivel * 14 }}
        // Al pasar por el árbol, el lienzo lo resalta.
        onMouseEnter={() => window.dispatchEvent(new CustomEvent("vframe:resaltar", { detail: n.id }))}
        onMouseLeave={() => window.dispatchEvent(new CustomEvent("vframe:resaltar", { detail: null }))}
      >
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

function Velneo() {
  const { esquema, appId } = useEditor();
  const [filtro, setFiltro] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  // Campos marcados para arrastrarlos juntos (Ctrl/Cmd+clic suma o quita; Mayús+clic, un tramo). De una sola tabla.
  const [marcados, setMarcados] = useState<{ tabla: string; campos: string[]; ultimo?: string }>({ tabla: "", campos: [] });
  const f = filtro.toLowerCase();
  const pasa = (...t: string[]) => !f || t.some((x) => x.toLowerCase().includes(f));
  const tablas = useMemo(
    // Al buscar, una tabla aparece también si coincide alguno de sus campos.
    () => (esquema?.tablas ?? []).filter((t) => pasa(t.id, t.nombre, ...t.campos.flatMap((c) => [c.id, c.nombre]))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [esquema, f],
  );
  if (!esquema)
    return (
      <div className="arbol arbol-velneo">
        <div className="arbol-seccion prop-ayuda">Sin esquema de Velneo: falta esquema.lock.json en la carpeta de la app.</div>
        <BotonProbarConexion appId={appId} />
      </div>
    );
  const procesos = esquema.procesos.filter((p) => pasa(p.id, ...p.variables.map((v) => v.id)));
  const busquedas = esquema.busquedas.filter((b) => pasa(b.id));
  return (
    <div className="arbol arbol-velneo">
      <div className="velneo-origen" title={esquema.origen.url}>
        {esquema.origen.titulo ?? esquema.origen.url}
      </div>
      <BotonProbarConexion appId={appId} />
      <label className="buscador">
        <Search size={13} />
        <input placeholder="Buscar tabla, campo o proceso…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      </label>
      <div className="arbol-subtitulo">Tablas · {tablas.length}</div>
      {tablas.map((t) => {
        const abiertaAhora = abierta === t.id || (!!f && !pasa(t.id, t.nombre));
        return (
          <div key={t.id}>
            <button type="button" className="arbol-fila nivel-0" onClick={() => setAbierta(abierta === t.id ? null : t.id)}>
              <span className="arbol-flecha">{abiertaAhora ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</span>
              <Database size={14} className="icono" />
              <span className="arbol-nombre">{t.id}</span>
              <span className="arbol-detalle">{t.nombre}</span>
            </button>
            {abiertaAhora &&
              t.campos
                .filter((c) => abierta === t.id || pasa(c.id, c.nombre))
                .map((c, i, visibles) => (
                  <div
                    key={c.id}
                    className={`arbol-campo ${marcados.tabla === t.id && marcados.campos.includes(c.id) ? "marcado" : ""}`}
                    title={`${c.nombre}\nArrástralo en la pestaña «Diseño» a una ficha o a una rejilla (Ctrl o Mayús + clic para elegir varios)`}
                    aria-selected={marcados.tabla === t.id && marcados.campos.includes(c.id)}
                    draggable
                    onClick={(e) => {
                      const mismos = marcados.tabla === t.id ? marcados.campos : [];
                      if (e.shiftKey && marcados.tabla === t.id && marcados.ultimo) {
                        const a = visibles.findIndex((x) => x.id === marcados.ultimo);
                        const [d, h] = a < i ? [a, i] : [i, a];
                        const tramo = visibles.slice(d, h + 1).map((x) => x.id);
                        setMarcados({ tabla: t.id, campos: [...new Set([...mismos, ...tramo])], ultimo: c.id });
                      } else if (e.ctrlKey || e.metaKey) {
                        setMarcados({ tabla: t.id, campos: mismos.includes(c.id) ? mismos.filter((x) => x !== c.id) : [...mismos, c.id], ultimo: c.id });
                      } else setMarcados({ tabla: t.id, campos: [c.id], ultimo: c.id });
                    }}
                    onDragStart={(e) => {
                      // Si se arrastra uno marcado, van todos los marcados (en el orden de la tabla); si no, solo él.
                      const grupo = marcados.tabla === t.id && marcados.campos.includes(c.id) ? t.campos.filter((x) => marcados.campos.includes(x.id)).map((x) => x.id) : [c.id];
                      arrastrarCampos(e, t.id, grupo);
                    }}
                    onDragEnd={finArrastre}
                  >
                    <code>{c.id}</code>
                    <span className="arbol-detalle">{c.nombre}</span>
                    <span className="tipo">{c.calculado ? "calc." : c.tipo}</span>
                  </div>
                ))}
          </div>
        );
      })}
      {procesos.length > 0 && <div className="arbol-subtitulo">Procesos · {procesos.length}</div>}
      {procesos.map((p) => (
        <div key={p.id} className="arbol-campo" title={p.variables.map((v) => v.id).join(", ") || "Sin variables"}>
          <Workflow size={13} className="icono" />
          <code>{p.id}</code>
          <span className="arbol-detalle">{p.variables.length ? `${p.variables.length} variables` : ""}</span>
        </div>
      ))}
      {busquedas.length > 0 && <div className="arbol-subtitulo">Búsquedas · {busquedas.length}</div>}
      {busquedas.map((b) => (
        <div key={b.id} className="arbol-campo">
          <Search size={13} className="icono" />
          <code>{b.id}</code>
        </div>
      ))}
    </div>
  );
}
