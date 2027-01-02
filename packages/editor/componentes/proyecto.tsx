"use client";
/**
 * El proyecto en la columna izquierda (UX-EDITOR-Y-APP.md §1.1, paso U1): bajo las páginas, los objetos de la
 * app como grupos con su cuenta y un punto si hay algo que arreglar. Lo que se abre aquí ocupa el centro, sin
 * pestañas: solo una página tiene pestañas (vista previa, diseño, eventos).
 *
 * Y el buscador del proyecto (Ctrl+K): «ir a…» cualquier página, lista, contexto, regla, componente de la
 * página abierta o tabla de Velneo, más vistas y acciones.
 */
import {
  GitPullRequest, History,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Filter,
  Layers,
  ListChecks,
  Menu as MenuIcono,
  Network,
  Puzzle,
  Rows3,
  Scale,
  Search,
  Table2,
  Users,
  Zap,
  Printer,
  BookOpen,
  Mail,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { declaracion, type Nodo } from "@velneo-builder/modelo";
import { useEditor, type Centro } from "./estado";

/** Vistas de la app que ocupan el centro (todo lo que no es una página). */
export const VISTAS: {
  centro: Centro;
  nombre: string;
  icono: ReactNode;
  ayuda: string;
}[] = [
  {
    centro: "listas",
    nombre: "Listas",
    icono: <Rows3 size={14} />,
    ayuda:
      "Listas reutilizables: columnas, qué traen al abrirse, búsqueda, filtros y vistas",
  },
  {
    centro: "informes",
    nombre: "Informes",
    icono: <Printer size={14} />,
    ayuda:
      "Informes por bandas: listados, albaranes, etiquetas… con grupos, totales y «Página X de Y»",
  },
  {
    centro: "documentacion",
    nombre: "Documentación",
    icono: <BookOpen size={14} />,
    ayuda: "Documentación técnica de la app, siempre al día: páginas, roles, datos de Velneo, eventos, informes y versiones",
  },
  {
    centro: "correos",
    nombre: "Correos",
    icono: <Mail size={14} />,
    ayuda: "Plantillas de los correos que envía la app (por el servidor de correo del cliente), con vista previa",
  },
  {
    centro: "contextos",
    nombre: "Contextos",
    icono: <Filter size={14} />,
    ayuda:
      "Contextos de datos: partes de una tabla («Artículos de EPIS») con sus campos",
  },
  {
    centro: "logica",
    nombre: "Lógica de negocio",
    icono: <Scale size={14} />,
    ayuda:
      "Reglas que Velella tiene en cuenta al generar, y lo que hace Velneo solo",
  },
  {
    centro: "roles",
    nombre: "Roles",
    icono: <Users size={14} />,
    ayuda: "Qué ve cada rol, qué permite su clave en Velneo y qué falta",
  },
  {
    centro: "menu",
    nombre: "Menú",
    icono: <MenuIcono size={14} />,
    ayuda: "El menú de la app: grupos, orden, iconos y quién ve cada opción",
  },
  {
    centro: "propios",
    nombre: "Componentes propios",
    icono: <Puzzle size={14} />,
    ayuda: "Componentes y comandos propios de esta app",
  },
  {
    centro: "plan",
    nombre: "Plan",
    icono: <ListChecks size={14} />,
    ayuda: "El guion de la app: personas, módulos y páginas",
  },
  {
    centro: "mapa",
    nombre: "Mapa de la app",
    icono: <Network size={14} />,
    ayuda: "Páginas y navegación, como en Figma",
  },
  {
    centro: "datos",
    nombre: "Datos de la página",
    icono: <Database size={14} />,
    ayuda: "Qué pide la página abierta a Velneo, por rol",
  },
  {
    centro: "diario",
    nombre: "Diario del equipo",
    icono: <History size={14} />,
    ayuda: "Quién cambió qué y cuándo, sesiones de trabajo, tiempo y gasto de IA por persona",
  },
  {
    centro: "propuestas",
    nombre: "Propuestas de cambio",
    icono: <GitPullRequest size={14} />,
    ayuda: "Cambios en borrador que se revisan y se fusionan en la app",
  },
];

export const nombreVista = (c: Centro) =>
  VISTAS.find((v) => v.centro === c)?.nombre ?? "";
export const esVistaDePagina = (c: Centro) =>
  c === "vista" || c === "diseno" || c === "eventos";

function useCuentas() {
  const { app, problemas } = useEditor();
  return useMemo(() => {
    const a = app.app;
    const conContexto = problemas.some((p) => /contexto/i.test(p.mensaje));
    return {
      listas: { n: Object.keys(a.listas ?? {}).length },
      informes: {
        n: Object.keys(a.informes ?? {}).length,
        punto: problemas.some((p) => p.nivel === "error" && p.donde.startsWith("app.json › informes")),
      },
      contextos: {
        n: Object.keys(a.contextos ?? {}).length,
        punto: conContexto,
      },
      logica: { n: (a.logica ?? []).length },
      roles: {
        n: a.roles.length,
        punto: problemas.some((p) => p.donde.startsWith("app.json › roles")),
      },
      menu: { n: (a.navegacion?.menu ?? []).length },
      propios: {
        n:
          Object.keys(a.componentes ?? {}).length +
          Object.keys(a.comandos ?? {}).length,
      },
      plan: { n: a.plan ? 1 : 0, sinCuenta: true },
      mapa: { n: 0, sinCuenta: true },
      datos: { n: 0, sinCuenta: true },
      diario: { n: 0, sinCuenta: true },
      propuestas: { n: 0, sinCuenta: true },
      documentacion: { n: 0, sinCuenta: true },
      correos: { n: Object.keys((a.correos as { plantillas?: object } | undefined)?.plantillas ?? {}).length },
    } as Record<string, { n: number; punto?: boolean; sinCuenta?: boolean }>;
  }, [app, problemas]);
}

/** Los grupos del proyecto, bajo las páginas. «Velneo» cambia la columna a las tablas, procesos y búsquedas. */
export function GruposProyecto(p: {
  alVerVelneo: () => void;
  nTablas: number;
}) {
  const { centro, setCentro } = useEditor();
  const cuentas = useCuentas();
  const [plegado, setPlegado] = useState(false);
  useEffect(() => {
    try {
      setPlegado(localStorage.getItem("vframe:proyecto-plegado") === "1");
    } catch {
      /* sin almacenamiento */
    }
  }, []);
  const plegar = () =>
    setPlegado((v) => {
      try {
        localStorage.setItem("vframe:proyecto-plegado", v ? "0" : "1");
      } catch {
        /* nada */
      }
      return !v;
    });
  const fila = (v: (typeof VISTAS)[number]) => {
    const c = cuentas[v.centro]!;
    return (
      <button
        key={v.centro}
        type="button"
        className={`arbol-fila proyecto-fila ${centro === v.centro ? "sel" : ""}`}
        aria-current={centro === v.centro ? "page" : undefined}
        title={v.ayuda}
        onClick={() => setCentro(v.centro)}
      >
        <span className="proyecto-icono">{v.icono}</span>
        <span className="arbol-nombre">{v.nombre}</span>
        {c.punto && (
          <span
            className="proyecto-punto"
            role="img"
            aria-label="Hay algo que arreglar"
          />
        )}
        {!c.sinCuenta && <span className="proyecto-cuenta">{c.n}</span>}
      </button>
    );
  };
  return (
    <nav className="proyecto" aria-label="Proyecto">
      <div className="arbol-titulo">
        <button
          type="button"
          className="proyecto-plegar"
          aria-expanded={!plegado}
          onClick={plegar}
        >
          {plegado ? <ChevronRight size={12} /> : <ChevronDown size={12} />}{" "}
          Proyecto
        </button>
      </div>
      {!plegado && (
        <>
          {VISTAS.slice(0, 7).map(fila)}
          <button
            type="button"
            className="arbol-fila proyecto-fila"
            title="Tablas, procesos y búsquedas de la instancia de Velneo"
            onClick={p.alVerVelneo}
          >
            <span className="proyecto-icono">
              <Table2 size={14} />
            </span>
            <span className="arbol-nombre">Velneo: tablas y procesos</span>
            <span className="proyecto-cuenta">{p.nTablas}</span>
          </button>
          <div className="arbol-titulo proyecto-subtitulo">
            <span>Vistas de la app</span>
          </div>
          {VISTAS.slice(7).map(fila)}
        </>
      )}
    </nav>
  );
}

// ---------------------------------------------------------------- buscador (Ctrl+K)

interface Resultado {
  grupo: "Ir a" | "Componentes de la página" | "Velneo" | "Vistas" | "Acciones";
  tipo: string;
  texto: string;
  detalle?: string;
  icono: ReactNode;
  hacer: () => void;
}

export const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Puntúa una coincidencia: al principio del texto > al principio de una palabra > en medio > en el detalle. */
export function puntuar(q: string, texto: string, detalle = ""): number {
  if (!q) return 1;
  const t = normalizar(texto);
  const i = t.indexOf(q);
  if (i === 0) return 100;
  if (i > 0) return /[\s«(_./-]/.test(t[i - 1]!) ? 70 : 40;
  return normalizar(detalle).includes(q) ? 10 : 0;
}

function Resaltado(p: { texto: string; q: string }) {
  if (!p.q) return <>{p.texto}</>;
  const i = normalizar(p.texto).indexOf(p.q);
  if (i < 0) return <>{p.texto}</>;
  return (
    <>
      {p.texto.slice(0, i)}
      <b>{p.texto.slice(i, i + p.q.length)}</b>
      {p.texto.slice(i + p.q.length)}
    </>
  );
}

function nodosDe(n: Nodo, fuera: Nodo[] = []): Nodo[] {
  fuera.push(n);
  for (const h of n.hijos ?? []) nodosDe(h, fuera);
  return fuera;
}

export function Buscador() {
  const e = useEditor();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [activo, setActivo] = useState(0);
  const caja = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setAbierto((x) => !x);
      } else if (ev.key === "Escape") setAbierto(false);
    };
    const abrir = () => setAbierto(true);
    window.addEventListener("keydown", h);
    window.addEventListener("vframe:buscar", abrir);
    return () => {
      window.removeEventListener("keydown", h);
      window.removeEventListener("vframe:buscar", abrir);
    };
  }, []);
  useEffect(() => {
    if (abierto) {
      setQ("");
      setActivo(0);
      setTimeout(() => caja.current?.focus(), 0);
    }
  }, [abierto]);

  const todos = useMemo<Resultado[]>(() => {
    if (!abierto) return [];
    const r: Resultado[] = [];
    const irPagina = (id: string) => () => {
      e.seleccionar({ tipo: "pagina", pagina: id });
      if (!esVistaDePagina(e.centro)) e.setCentro("vista");
    };
    for (const p of e.app.paginas)
      r.push({
        grupo: "Ir a",
        tipo: "Página",
        texto: p.titulo ?? p.id,
        detalle: p.ruta,
        icono: <FileText size={15} />,
        hacer: irPagina(p.id),
      });
    for (const [id, l] of Object.entries(e.app.app.listas ?? {}))
      r.push({
        grupo: "Ir a",
        tipo: "Lista",
        texto: l.nombre ?? id,
        detalle: l.tabla,
        icono: <Rows3 size={15} />,
        hacer: () => e.abrirLista(id),
      });
    for (const [id, x] of Object.entries((e.app.app.informes ?? {}) as Record<string, { nombre?: string }>))
      r.push({
        grupo: "Ir a",
        tipo: "Informe",
        texto: x.nombre ?? id,
        detalle: id,
        icono: <Printer size={15} />,
        hacer: () => e.abrirInforme(id),
      });
    for (const [id, c] of Object.entries(e.app.app.contextos ?? {}))
      r.push({
        grupo: "Ir a",
        tipo: "Contexto",
        texto: c.nombre ?? id,
        detalle: c.tabla,
        icono: <Filter size={15} />,
        hacer: () => e.setCentro("contextos"),
      });
    for (const g of e.app.app.logica ?? [])
      r.push({
        grupo: "Ir a",
        tipo: "Regla",
        texto: `«${g.texto}»`,
        icono: <Scale size={15} />,
        hacer: () => e.setCentro("logica"),
      });
    if (e.pagina)
      for (const n of nodosDe(e.pagina.raiz).slice(1)) {
        const d = declaracion(n.tipo);
        const pagina = e.pagina.id;
        r.push({
          grupo: "Componentes de la página",
          tipo: d?.nombre ?? n.tipo,
          texto: n.id,
          detalle: d?.nombre ?? n.tipo,
          icono: <Layers size={15} />,
          hacer: () => {
            e.seleccionar({ tipo: "nodo", pagina, nodo: n.id });
            if (!esVistaDePagina(e.centro)) e.setCentro("diseno");
          },
        });
      }
    for (const t of e.esquema?.tablas ?? [])
      r.push({
        grupo: "Velneo",
        tipo: "Tabla",
        texto: t.id,
        detalle: t.nombre,
        icono: <Table2 size={15} />,
        hacer: () =>
          window.dispatchEvent(
            new CustomEvent("vframe:ver-velneo", { detail: t.id }),
          ),
      });
    for (const v of VISTAS)
      r.push({
        grupo: "Vistas",
        tipo: "Vista",
        texto: v.nombre,
        detalle: v.ayuda,
        icono: v.icono,
        hacer: () => e.setCentro(v.centro),
      });
    r.push({
      grupo: "Vistas",
      tipo: "Vista",
      texto: "Vista previa",
      icono: <Zap size={15} />,
      hacer: () => e.setCentro("vista"),
    });
    r.push({
      grupo: "Acciones",
      tipo: "Ctrl S",
      texto: "Guardar",
      icono: <Search size={15} />,
      hacer: () => window.dispatchEvent(new Event("vframe:guardar")),
    });
    if (e.historial.puedeDeshacer)
      r.push({
        grupo: "Acciones",
        tipo: "Ctrl Z",
        texto: "Deshacer",
        icono: <Search size={15} />,
        hacer: e.deshacer,
      });
    if (e.historial.puedeRehacer)
      r.push({
        grupo: "Acciones",
        tipo: "Ctrl Y",
        texto: "Rehacer",
        icono: <Search size={15} />,
        hacer: e.rehacer,
      });
    return r;
  }, [abierto, e]);

  const qn = normalizar(q.trim());
  const resultados = useMemo(() => {
    const conNota = todos
      .map((r) => ({ r, nota: puntuar(qn, r.texto, r.detalle) }))
      .filter((x) => x.nota > 0);
    if (qn) conNota.sort((a, b) => b.nota - a.nota);
    // Como mucho 8 por grupo, en el orden de los grupos.
    const orden = [
      "Ir a",
      "Componentes de la página",
      "Velneo",
      "Vistas",
      "Acciones",
    ];
    const fuera: Resultado[] = [];
    for (const g of orden)
      fuera.push(
        ...conNota
          .filter((x) => x.r.grupo === g)
          .slice(0, qn ? 8 : g === "Ir a" ? 8 : 4)
          .map((x) => x.r),
      );
    return fuera;
  }, [todos, qn]);

  useEffect(() => setActivo(0), [qn]);
  useEffect(() => {
    lista.current
      ?.querySelector(`[data-i="${activo}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activo]);

  if (!abierto) return null;
  const elegir = (r: Resultado | undefined) => {
    if (!r) return;
    setAbierto(false);
    r.hacer();
  };
  const tecla = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setActivo((a) => Math.min(resultados.length - 1, a + 1));
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setActivo((a) => Math.max(0, a - 1));
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      elegir(resultados[activo]);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      setAbierto(false);
    }
  };
  let grupo = "";
  return (
    <div
      className="ctrlk-fondo"
      onPointerDown={(ev) =>
        ev.target === ev.currentTarget && setAbierto(false)
      }
    >
      <section className="ctrlk" role="dialog" aria-label="Buscar o ir a">
        <label className="ctrlk-caja">
          <Search size={18} />
          <input
            ref={caja}
            value={q}
            onChange={(ev) => setQ(ev.target.value)}
            onKeyDown={tecla}
            placeholder="Busca una página, lista, componente, tabla o acción…"
            aria-label="Buscar en el proyecto"
            role="combobox"
            aria-expanded
            aria-controls="ctrlk-lista"
            aria-activedescendant={`ctrlk-${activo}`}
          />
          <kbd>Esc</kbd>
        </label>
        <ul
          className="ctrlk-lista"
          id="ctrlk-lista"
          role="listbox"
          ref={lista}
        >
          {resultados.length === 0 && (
            <li className="ctrlk-vacio">Nada con «{q}».</li>
          )}
          {resultados.map((r, i) => {
            const cabecera = r.grupo !== grupo ? (grupo = r.grupo) : null;
            return (
              <li key={i} role="presentation">
                {cabecera && <div className="ctrlk-grupo">{cabecera}</div>}
                <div
                  id={`ctrlk-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === activo}
                  className={`ctrlk-opcion ${i === activo ? "activa" : ""}`}
                  onPointerMove={() => setActivo(i)}
                  onClick={() => elegir(r)}
                >
                  <span className="ctrlk-icono">{r.icono}</span>
                  <span className="ctrlk-texto">
                    <span className="ctrlk-nombre">
                      <Resaltado texto={r.texto} q={qn} />
                    </span>
                    {r.detalle && <small>{r.detalle}</small>}
                  </span>
                  <span className="ctrlk-tipo">{r.tipo}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <footer className="ctrlk-pie">
          <span>↑↓ moverse</span>
          <span>Intro abrir</span>
          <span>Esc cerrar</span>
        </footer>
      </section>
    </div>
  );
}

/** Botón de la barra que abre el buscador. */
export function BotonBuscar() {
  return (
    <button
      type="button"
      className="boton-buscar"
      aria-label="Buscar o ir a… (Ctrl+K)"
      onClick={() => window.dispatchEvent(new Event("vframe:buscar"))}
      title="Buscar o ir a… (Ctrl+K)"
    >
      <Search size={14} /> <span>Buscar o ir a…</span> <kbd>Ctrl K</kbd>
    </button>
  );
}
