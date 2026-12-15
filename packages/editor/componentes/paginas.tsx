"use client";
/**
 * Páginas y carpetas (pestaña Estructura, parte de arriba). Como en vDevelop:
 *   · carpetas creadas por el desarrollador, anidables; solo organizan (no cambian rutas ni menú);
 *   · dentro de cada carpeta, primero las subcarpetas y después las páginas, por nombre;
 *   · arrastrar páginas y carpetas para moverlas; doble clic en una carpeta para renombrarla.
 * Todo cambio es una operación de edición: se deshace con Ctrl+Z.
 */
import {
  arbolCarpetas,
  ErrorCarpeta,
  operacionesBorrarCarpeta,
  operacionesCambiarRutaCarpeta,
  operacionesCrearCarpeta,
  operacionesMoverPagina,
  padreDe,
  esFormulario,
  idLibre,
  rutaFormulario,
  usosDeFormularios,
  type NodoCarpeta,
  type Operacion,
  type Pagina,
} from "@velneo-builder/modelo";
import { ChevronDown, ChevronRight, FilePlus2, Folder, FolderOpen, FolderPlus, Home, Pencil, Trash2, WandSparkles } from "lucide-react";
import { Asistente, type OrigenAsistente } from "./asistente";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { useEditor } from "./estado";
import { Icono } from "./iconos";
import { NuevaPagina } from "./nueva-pagina";

type Arrastre = { tipo: "pagina"; id: string } | { tipo: "carpeta"; ruta: string };
const TIPO_ARRASTRE = "application/x-vframe";

function leerArrastre(e: DragEvent): Arrastre | null {
  try {
    return JSON.parse(e.dataTransfer.getData(TIPO_ARRASTRE)) as Arrastre;
  } catch {
    return null;
  }
}

export function PaginasYCarpetas() {
  const { app, hacer, avisar, seleccion, seleccionar } = useEditor();
  const [cerradas, setCerradas] = useState<Set<string>>(new Set());
  const [creando, setCreando] = useState<string | null>(null); // carpeta padre donde se escribe el nombre de una nueva
  const [renombrando, setRenombrando] = useState<string | null>(null);
  const [nuevaPagina, setNuevaPagina] = useState<{ carpeta: string } | null>(null);
  const [asistente, setAsistente] = useState<OrigenAsistente | null>(null);
  const [sobre, setSobre] = useState<string | null>(null); // carpeta bajo el ratón al arrastrar ("" = raíz)
  // Los formularios reutilizables van aparte (no tienen ruta ni salen en el menú).
  const raiz = arbolCarpetas({ ...app, paginas: app.paginas.filter((p) => !esFormulario(p)) });

  // Carpeta «activa»: la de la página abierta (para crear dentro de ella por defecto).
  const paginaAbierta = seleccion.tipo === "app" ? null : app.paginas.find((p) => p.id === seleccion.pagina);
  const carpetaActiva = paginaAbierta?.carpeta ?? "";

  const intentar = (f: () => Operacion[], etiqueta: string) => {
    try {
      const ops = f();
      if (ops.length) hacer(ops, etiqueta);
      return true;
    } catch (e) {
      if (e instanceof ErrorCarpeta) {
        avisar({ tipo: "error", texto: e.message });
        return false;
      }
      throw e;
    }
  };

  const soltar = (destino: string, e: DragEvent) => {
    e.preventDefault();
    setSobre(null);
    const a = leerArrastre(e);
    if (!a) return;
    if (a.tipo === "pagina") intentar(() => operacionesMoverPagina(app, a.id, destino), `Mover página a ${destino || "la raíz"}`);
    else {
      const nombre = a.ruta.slice(a.ruta.lastIndexOf("/") + 1);
      intentar(() => operacionesCambiarRutaCarpeta(app, a.ruta, destino ? `${destino}/${nombre}` : nombre), `Mover carpeta ${nombre}`);
    }
  };
  const zona = (ruta: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(TIPO_ARRASTRE)) return;
      e.preventDefault();
      e.stopPropagation();
      setSobre(ruta);
    },
    onDragLeave: () => setSobre((s) => (s === ruta ? null : s)),
    onDrop: (e: DragEvent) => {
      e.stopPropagation();
      soltar(ruta, e);
    },
  });

  const alternar = (ruta: string) =>
    setCerradas((c) => {
      const n = new Set(c);
      if (n.has(ruta)) n.delete(ruta);
      else n.add(ruta);
      return n;
    });

  const crear = (padre: string) => {
    setCerradas((c) => {
      const n = new Set(c);
      n.delete(padre);
      return n;
    });
    setCreando(padre);
  };

  const pintarCarpeta = (c: NodoCarpeta, nivel: number) => {
    const abierta = !cerradas.has(c.ruta);
    const total = contar(c);
    return (
      <div key={c.ruta}>
        <div
          className={`arbol-fila nivel-0 fila-carpeta ${sobre === c.ruta ? "soltar-aqui" : ""}`}
          style={{ paddingLeft: 6 + nivel * 14 }}
          draggable={renombrando !== c.ruta}
          onDragStart={(e) => {
            e.dataTransfer.setData(TIPO_ARRASTRE, JSON.stringify({ tipo: "carpeta", ruta: c.ruta } satisfies Arrastre));
            e.dataTransfer.effectAllowed = "move";
          }}
          {...zona(c.ruta)}
        >
          <button type="button" className="arbol-flecha" onClick={() => alternar(c.ruta)} aria-label={abierta ? "Plegar" : "Desplegar"}>
            {abierta ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          {renombrando === c.ruta ? (
            <EntradaNombre
              inicial={c.nombre}
              alAceptar={(nombre) => {
                const padre = padreDe(c.ruta);
                if (intentar(() => operacionesCambiarRutaCarpeta(app, c.ruta, padre ? `${padre}/${nombre}` : nombre), `Renombrar carpeta ${c.nombre}`)) setRenombrando(null);
              }}
              alCancelar={() => setRenombrando(null)}
            />
          ) : (
            <button type="button" className="arbol-principal" onClick={() => alternar(c.ruta)} onDoubleClick={() => setRenombrando(c.ruta)} title="Doble clic para renombrar · arrastra para mover">
              {abierta ? <FolderOpen size={15} className="icono icono-carpeta" /> : <Folder size={15} className="icono icono-carpeta" />}
              <span className="arbol-nombre">{c.nombre}</span>
              <span className="arbol-detalle">{total || ""}</span>
            </button>
          )}
          {renombrando !== c.ruta && (
            <span className="arbol-acciones">
              <button type="button" className="boton-icono" title="Nueva página aquí" onClick={() => setNuevaPagina({ carpeta: c.ruta })}>
                <FilePlus2 size={13} />
              </button>
              <button type="button" className="boton-icono" title="Nueva subcarpeta" onClick={() => crear(c.ruta)}>
                <FolderPlus size={13} />
              </button>
              <button type="button" className="boton-icono" title="Renombrar" onClick={() => setRenombrando(c.ruta)}>
                <Pencil size={13} />
              </button>
              <button
                type="button"
                className="boton-icono peligro"
                title="Borrar carpeta (su contenido sube a la carpeta de arriba)"
                onClick={() => {
                  if (total && !confirm(`¿Borrar la carpeta «${c.nombre}»? Sus ${total} páginas y subcarpetas pasan a la carpeta de arriba; no se borra ninguna página.`)) return;
                  intentar(() => operacionesBorrarCarpeta(app, c.ruta), `Borrar carpeta ${c.nombre}`);
                }}
              >
                <Trash2 size={13} />
              </button>
            </span>
          )}
        </div>
        {abierta && contenido(c, nivel + 1)}
      </div>
    );
  };

  const contenido = (c: NodoCarpeta, nivel: number) => (
    <>
      {creando === c.ruta && (
        <div className="arbol-fila nivel-0" style={{ paddingLeft: 6 + nivel * 14 }}>
          <span className="arbol-flecha" />
          <EntradaNombre
            inicial=""
            placeholder="Nombre de la carpeta"
            alAceptar={(nombre) => {
              if (intentar(() => operacionesCrearCarpeta(app, c.ruta, nombre).ops, `Nueva carpeta ${nombre}`)) setCreando(null);
            }}
            alCancelar={() => setCreando(null)}
          />
        </div>
      )}
      {c.carpetas.map((h) => pintarCarpeta(h, nivel))}
      {c.paginas.map((p) => (
        <FilaPagina key={p.id} pagina={p} nivel={nivel} abierta={paginaAbierta?.id === p.id} seleccionada={seleccion.tipo === "pagina" && seleccion.pagina === p.id} alAbrir={() => seleccionar({ tipo: "pagina", pagina: p.id })} />
      ))}
    </>
  );

  return (
    <div className="paginas-carpetas" {...zona("")}>
      <div className={`arbol-titulo ${sobre === "" ? "soltar-aqui" : ""}`}>
        <span>Páginas</span>
        <span className="arbol-titulo-acciones">
          <button type="button" className="boton-icono" title="Nueva carpeta" onClick={() => crear(carpetaActiva)}>
            <FolderPlus size={14} />
          </button>
          <button type="button" className="boton-icono" title="Nueva página" onClick={() => setNuevaPagina({ carpeta: carpetaActiva })}>
            <FilePlus2 size={14} />
          </button>
          <button type="button" className="boton-icono" title="Asistente: página con una ficha a medida (grupos, pestañas, por pasos…)" onClick={() => setAsistente({ tipo: "paginas", carpeta: carpetaActiva })}>
            <WandSparkles size={14} />
          </button>
        </span>
      </div>
      <button type="button" className={`arbol-fila nivel-0 ${seleccion.tipo === "app" ? "sel" : ""}`} onClick={() => seleccionar({ tipo: "app" })} title="Ajustes de la app: nombre, página de inicio, roles…">
        <span className="arbol-flecha" />
        <Icono nombre="app" />
        <span className="arbol-nombre">{app.app.nombre}</span>
        <span className="arbol-detalle">ajustes</span>
      </button>
      {contenido(raiz, 0)}
      {app.paginas.length > 0 && raiz.carpetas.length === 0 && <div className="arbol-pista">Organiza las páginas en carpetas con el botón de la carpeta. Solo te ordenan el trabajo: no cambian direcciones ni menú.</div>}
      {nuevaPagina && <NuevaPagina carpeta={nuevaPagina.carpeta} alCerrar={() => setNuevaPagina(null)} />}
      {asistente && <Asistente origen={asistente} alCerrar={() => setAsistente(null)} />}
      <Formularios />
    </div>
  );
}

/**
 * Formularios reutilizables (como los objetos formulario de vDevelop): se diseñan como una página y se usan dentro
 * de otras (subvista, pestaña, elemento de pila, sección de acordeón).
 */
function Formularios() {
  const { app, esquema, hacer, seleccion, seleccionar } = useEditor();
  const [nuevo, setNuevo] = useState(false);
  const [asistente, setAsistente] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [tabla, setTabla] = useState("");
  const formularios = app.paginas.filter(esFormulario);
  const usos = usosDeFormularios(app.paginas);
  const crear = () => {
    const t = titulo.trim() || "Formulario";
    const id = idLibre(t, app.paginas.map((p) => p.id));
    const pagina: Pagina = {
      id,
      tipo: "formulario",
      ruta: rutaFormulario(id, !!tabla),
      titulo: t,
      ...(tabla ? { tabla } : {}),
      fuentes: {},
      variables: {},
      manejadores: {},
      conexiones: [],
      raiz: { id: `${id}Raiz`, tipo: "layout", props: { tipo: "vertical" }, hijos: [] },
    };
    hacer({ op: "crearPagina", pagina }, `Nuevo formulario ${id}`, { tipo: "pagina", pagina: id });
    setNuevo(false);
    setTitulo("");
    setTabla("");
  };
  return (
    <div className="formularios-reutilizables">
      <div className="arbol-titulo">
        <span>Formularios reutilizables</span>
        <span className="arbol-titulo-acciones">
          <button type="button" className="boton-icono" title="Nuevo formulario reutilizable" onClick={() => setNuevo((x) => !x)} aria-expanded={nuevo}>
            <FilePlus2 size={14} />
          </button>
          <button type="button" className="boton-icono" title="Asistente: formulario desde una tabla (campos, grupos, pestañas, por pasos…)" onClick={() => setAsistente(true)}>
            <WandSparkles size={14} />
          </button>
        </span>
      </div>
      {asistente && <Asistente origen={{ tipo: "formularios" }} alCerrar={() => setAsistente(false)} />}
      {nuevo && (
        <form
          className="nuevo-formulario"
          onSubmit={(e) => {
            e.preventDefault();
            crear();
          }}
        >
          <input className="entrada" autoFocus placeholder="Nombre (p. ej. Datos fiscales)" value={titulo} onChange={(e) => setTitulo(e.target.value)} aria-label="Nombre del formulario" />
          <select className="entrada" value={tabla} onChange={(e) => setTabla(e.target.value)} aria-label="Tabla asociada">
            <option value="">Sin tabla (variables, filtros, asistentes)</option>
            {(esquema?.tablas ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.id} · {t.nombre}
              </option>
            ))}
          </select>
          <div className="nuevo-formulario-botones">
            <button type="submit" className="boton-primario">
              Crear
            </button>
            <button type="button" className="boton-secundario" onClick={() => setNuevo(false)}>
              Cancelar
            </button>
          </div>
        </form>
      )}
      {formularios.map((f) => {
        const n = usos.get(f.id)?.length ?? 0;
        const sel = seleccion.tipo !== "app" && seleccion.pagina === f.id;
        return (
          <div key={f.id} className={`arbol-fila nivel-0 fila-pagina ${sel ? "sel" : ""}`} style={{ paddingLeft: 6 }}>
            <span className="arbol-flecha" />
            <button type="button" className="arbol-principal" onClick={() => seleccionar({ tipo: "pagina", pagina: f.id })} title={f.descripcion ?? (f.tabla ? `Tabla ${f.tabla}` : "Sin tabla")}>
              <Icono nombre="formularioReutilizable" />
              <span className="arbol-nombre">{f.titulo ?? f.id}</span>
              <span className="arbol-detalle">{[f.tabla, n ? `${n} uso${n === 1 ? "" : "s"}` : "sin usar"].filter(Boolean).join(" · ")}</span>
            </button>
            <span className="arbol-acciones">
              <button
                type="button"
                className="boton-icono peligro"
                title="Borrar formulario"
                onClick={() => {
                  const donde = (usos.get(f.id) ?? []).map((u) => `${u.pagina} › ${u.nodo}`).join(", ");
                  if (confirm(n ? `«${f.titulo ?? f.id}» se usa en ${donde}. Esos sitios se quedarán vacíos (y el validador lo marcará). ¿Borrarlo?` : `¿Borrar el formulario «${f.titulo ?? f.id}»? Se puede deshacer con Ctrl+Z.`)) hacer({ op: "borrarPagina", pagina: f.id }, `Borrar formulario ${f.id}`, { tipo: "app" });
                }}
              >
                <Trash2 size={13} />
              </button>
            </span>
          </div>
        );
      })}
      {formularios.length === 0 && !nuevo && <div className="arbol-pista">Un formulario reutilizable se diseña una vez y se pone en varias páginas (subvista, pestaña, pila o acordeón). Al cambiarlo, cambia en todas.</div>}
    </div>
  );
}

function contar(c: NodoCarpeta): number {
  return c.paginas.length + c.carpetas.reduce((s, h) => s + contar(h), 0);
}

function FilaPagina(p: { pagina: Pagina; nivel: number; abierta: boolean; seleccionada: boolean; alAbrir: () => void }) {
  const { app, problemas, hacer } = useEditor();
  let e = 0;
  let a = 0;
  for (const x of problemas) if (x.pagina === p.pagina.id) x.nivel === "error" ? e++ : a++;
  const inicio = app.app.inicio === p.pagina.id;
  return (
    <div
      className={`arbol-fila nivel-0 fila-pagina ${p.seleccionada ? "sel" : p.abierta ? "abierta" : ""}`}
      style={{ paddingLeft: 6 + p.nivel * 14 }}
      draggable
      onDragStart={(ev) => {
        ev.dataTransfer.setData(TIPO_ARRASTRE, JSON.stringify({ tipo: "pagina", id: p.pagina.id } satisfies Arrastre));
        ev.dataTransfer.effectAllowed = "move";
      }}
    >
      <span className="arbol-flecha" />
      <button type="button" className="arbol-principal" onClick={p.alAbrir} title={`${p.pagina.ruta} · arrastra para moverla a una carpeta`}>
        {inicio ? <Home size={15} className="icono icono-inicio" aria-label="Página de inicio" /> : <Icono nombre="pagina" />}
        <span className="arbol-nombre">{p.pagina.titulo ?? p.pagina.id}</span>
        <span className="arbol-detalle">{p.pagina.ruta}</span>
      </button>
      <span className="marcas">
        {e > 0 && <span className="marca marca-error" title={`${e} errores`}>{e}</span>}
        {a > 0 && <span className="marca marca-aviso" title={`${a} avisos`}>{a}</span>}
      </span>
      {app.paginas.length > 1 && (
        <span className="arbol-acciones">
          <button
            type="button"
            className="boton-icono peligro"
            title={inicio ? "Es la página de inicio: elige otra en los ajustes de la app antes de borrarla" : "Borrar página"}
            disabled={inicio}
            onClick={() => {
              if (confirm(`¿Borrar la página «${p.pagina.titulo ?? p.pagina.id}»? Se puede deshacer con Ctrl+Z.`)) hacer({ op: "borrarPagina", pagina: p.pagina.id }, `Borrar página ${p.pagina.id}`, { tipo: "app" });
            }}
          >
            <Trash2 size={13} />
          </button>
        </span>
      )}
    </div>
  );
}

function EntradaNombre(p: { inicial: string; placeholder?: string; alAceptar: (nombre: string) => void; alCancelar: () => void }) {
  const [valor, setValor] = useState(p.inicial);
  const ref = useRef<HTMLInputElement>(null);
  // Intro y la pérdida de foco no deben aceptar dos veces.
  const hecho = useRef(false);
  const una = (f: () => void) => {
    if (hecho.current) return;
    hecho.current = true;
    f();
    // Si no se aceptó (p. ej. nombre repetido) la entrada sigue ahí y se puede corregir.
    setTimeout(() => (hecho.current = false), 0);
  };
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      className="entrada entrada-arbol"
      value={valor}
      placeholder={p.placeholder}
      onChange={(e) => setValor(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          una(() => (valor.trim() ? p.alAceptar(valor) : p.alCancelar()));
        }
        if (e.key === "Escape") {
          e.stopPropagation();
          una(p.alCancelar);
        }
      }}
      onBlur={() => una(() => (valor.trim() && valor !== p.inicial ? p.alAceptar(valor) : p.alCancelar()))}
    />
  );
}
