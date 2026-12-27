"use client";
/**
 * Parte del navegador de los componentes de negocio (modelo › componentes-negocio): calendario, línea de estados,
 * árbol, actividad y firma. El servidor les pasa ya leído lo que pueden ver; aquí solo se navega, se arrastra, se
 * escribe o se firma, y se disparan sus señales (lo que pase lo decide el manejador conectado).
 */
import { diaSemana, fechasMovidas, moverPeriodo, sumarDias, type VistaCalendario } from "@velneo-builder/modelo";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as EventoPuntero } from "react";
import { useEventos } from "./eventos/Anfitrion";
import { Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, Cog, File, Folder, FolderOpen, MessageSquare, Pencil, Plus, Trash2, type LucideIcon } from "lucide-react";

type Registro = Record<string, unknown>;

// ---------------------------------------------------------------- calendario

export interface EventoCalendario {
  clave: string;
  titulo: string;
  detalle: string;
  color: string;
  inicio: string;
  fin: string | null;
  href: string | null;
  registro: Registro;
  tramos: { dia: string; desde: number | null; hasta: number | null }[];
}

const NOMBRE_DIA = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const fmtDia = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function CalendarioCliente(p: {
  nodo: string;
  vista: VistaCalendario;
  vistaMovil: VistaCalendario;
  vistaElegida: boolean;
  fecha: string;
  hoy: string;
  dias: string[];
  eventos: EventoCalendario[];
  horaInicio: number;
  horaFin: number;
  conMover: boolean;
  conPulsarEvento: boolean;
  conPulsarDia: boolean;
  truncado: boolean;
  activo: boolean;
}) {
  const ev = useEventos();
  const router = useRouter();
  const ruta = usePathname();
  const params = useSearchParams();
  const [aviso, setAviso] = useState("");
  const [arrastrando, setArrastrando] = useState<string | null>(null);

  const ir = (cambios: Record<string, string>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(cambios)) q.set(`${p.nodo}.${k}`, v);
    router.replace(`${ruta}?${q.toString()}`, { scroll: false });
  };
  // En el móvil, la vista del móvil (si el usuario no ha elegido otra).
  useEffect(() => {
    if (!p.vistaElegida && p.vistaMovil !== p.vista && window.matchMedia?.("(max-width: 640px)").matches) ir({ v: p.vistaMovil });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mover = async (e: EventoCalendario, dia: string, hora?: string | null) => {
    if (!p.conMover || !p.activo) return;
    if (dia === e.inicio.slice(0, 10) && (!hora || hora === e.inicio.slice(11, 16))) return;
    const n = fechasMovidas(e.inicio, e.fin, dia, hora);
    const r = await ev?.disparar({ control: p.nodo, senal: "alMover" }, { ...e.registro, FECHA_NUEVA: n.inicio, FIN_NUEVA: n.fin ?? "" });
    setAviso(r && (r as { cancelado?: boolean }).cancelado ? `No se ha movido «${e.titulo}»` : `«${e.titulo}» pasa al ${fmtDia(dia, { weekday: "long", day: "numeric", month: "long" })}${hora ? ` a las ${hora}` : ""}`);
    router.refresh();
  };
  const pulsarDia = (dia: string, hora?: string) => {
    if (p.conPulsarDia && p.activo) void ev?.disparar({ control: p.nodo, senal: "alPulsarDia" }, { FECHA: dia, HORA: hora ?? "" });
  };
  const teclaEvento = (e: EventoCalendario) => (k: KeyboardEvent) => {
    // Alternativa al arrastre (WCAG 2.2 · 2.5.7): Alt+flechas mueve un día (o una semana con arriba/abajo).
    if (!k.altKey || !p.conMover) return;
    const pasos: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const n = pasos[k.key];
    if (n === undefined) return;
    k.preventDefault();
    void mover(e, sumarDias(e.inicio.slice(0, 10), p.vista === "dia" || p.vista === "semana" ? Math.sign(n) * (Math.abs(n) === 7 ? 7 : 1) : n));
  };

  const porDia = useMemo(() => {
    const m = new Map<string, { e: EventoCalendario; t: EventoCalendario["tramos"][number] }[]>();
    for (const e of p.eventos) for (const t of e.tramos) m.set(t.dia, [...(m.get(t.dia) ?? []), { e, t }]);
    return m;
  }, [p.eventos]);

  const chip = (e: EventoCalendario, t?: EventoCalendario["tramos"][number], estilo?: React.CSSProperties) => {
    const hora = t && t.desde !== null && t.desde > 0 ? `${hhmm(t.desde)} ` : "";
    const contenido = (
      <>
        {hora && <span className="vf-cal-hora">{hora}</span>}
        <span className="vf-cal-titulo">{e.titulo || "—"}</span>
      </>
    );
    const comun = {
      className: `vf-cal-evento vf-cal-${e.color}`,
      style: estilo,
      title: [e.titulo, e.detalle].filter(Boolean).join(" · "),
      draggable: p.conMover && p.activo,
      onDragStart: (d: React.DragEvent) => {
        d.dataTransfer.setData("text/plain", e.clave);
        d.dataTransfer.effectAllowed = "move";
        setArrastrando(e.clave);
      },
      onDragEnd: () => setArrastrando(null),
      onKeyDown: teclaEvento(e),
      "aria-keyshortcuts": p.conMover ? "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown" : undefined,
      "data-evento": e.clave,
    };
    if (e.href && p.activo)
      return (
        <Link key={`${e.clave}-${t?.dia ?? ""}`} href={e.href} {...comun}>
          {contenido}
        </Link>
      );
    return (
      <button
        key={`${e.clave}-${t?.dia ?? ""}`}
        type="button"
        {...comun}
        disabled={!p.activo}
        onClick={(c) => {
          c.stopPropagation();
          if (p.conPulsarEvento) void ev?.disparar({ control: p.nodo, senal: "alPulsarEvento" }, e.registro);
        }}
      >
        {contenido}
      </button>
    );
  };

  const soltar = (dia: string, hora?: string) => ({
    onDragOver: (d: React.DragEvent) => {
      if (arrastrando) {
        d.preventDefault();
        d.dataTransfer.dropEffect = "move";
      }
    },
    onDrop: (d: React.DragEvent) => {
      d.preventDefault();
      const clave = d.dataTransfer.getData("text/plain") || arrastrando;
      setArrastrando(null);
      const e = p.eventos.find((x) => x.clave === clave);
      if (e) void mover(e, dia, hora);
    },
  });

  const titulo =
    p.vista === "mes"
      ? fmtDia(p.fecha, { month: "long", year: "numeric" })
      : p.vista === "dia"
        ? fmtDia(p.fecha, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : `${fmtDia(p.dias[0]!, { day: "numeric", month: "short" })} – ${fmtDia(p.dias.at(-1)!, { day: "numeric", month: "short", year: "numeric" })}`;

  let cuerpo: React.ReactNode;
  if (p.vista === "mes") {
    const columnas = [...new Set(p.dias.map(diaSemana))].sort();
    cuerpo = (
      <div className="vf-cal-mes" role="grid" aria-label={titulo} style={{ gridTemplateColumns: `repeat(${columnas.length}, minmax(0, 1fr))` }}>
        {columnas.map((c) => (
          <div key={c} role="columnheader" className="vf-cal-cabecera">
            {NOMBRE_DIA[c]}
          </div>
        ))}
        {p.dias.map((d) => {
          const lista = porDia.get(d) ?? [];
          const fuera = d.slice(0, 7) !== p.fecha.slice(0, 7);
          return (
            <div key={d} role="gridcell" className={`vf-cal-dia ${fuera ? "fuera" : ""} ${d === p.hoy ? "hoy" : ""}`} data-dia={d} {...soltar(d)} onClick={() => pulsarDia(d)}>
              <span className="vf-cal-num" aria-label={fmtDia(d, { weekday: "long", day: "numeric", month: "long" })}>
                {Number(d.slice(8))}
              </span>
              {lista.slice(0, 3).map(({ e, t }) => chip(e, t))}
              {lista.length > 3 && (
                <button
                  type="button"
                  className="vf-cal-mas"
                  onClick={(c) => {
                    c.stopPropagation();
                    ir({ v: "dia", d });
                  }}
                >
                  +{lista.length - 3} más
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  } else if (p.vista === "agenda") {
    const conAlgo = p.dias.filter((d) => porDia.get(d)?.length);
    cuerpo = conAlgo.length ? (
      <ol className="vf-cal-agenda">
        {conAlgo.map((d) => (
          <li key={d} data-dia={d} className={d === p.hoy ? "hoy" : ""}>
            <h4>{fmtDia(d, { weekday: "long", day: "numeric", month: "long" })}</h4>
            <ul>
              {porDia.get(d)!.map(({ e, t }) => (
                <li key={e.clave}>
                  {chip(e, t)}
                  {e.detalle && <span className="vf-cal-detalle">{e.detalle}</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    ) : (
      <div className="vf-cal-vacio">Nada en los próximos 30 días</div>
    );
  } else {
    // Las horas visibles se amplían para que ningún evento quede fuera.
    const conHora = p.eventos.flatMap((e) => e.tramos.filter((t) => t.desde !== null && p.dias.includes(t.dia)));
    const hIni = Math.min(p.horaInicio, ...conHora.map((t) => Math.floor(t.desde! / 60)));
    const hFin = Math.max(p.horaFin, ...conHora.map((t) => Math.min(24, Math.ceil(Math.max(t.hasta ?? 0, t.desde! + 30) / 60))));
    const horas = Array.from({ length: hFin - hIni }, (_, i) => hIni + i);
    const alto = 44;
    cuerpo = (
      <div className="vf-cal-semana" role="grid" aria-label={titulo} style={{ gridTemplateColumns: `3.5rem repeat(${p.dias.length}, minmax(0, 1fr))` }}>
        <div />
        {p.dias.map((d) => (
          <div key={d} role="columnheader" className={`vf-cal-cabecera ${d === p.hoy ? "hoy" : ""}`}>
            {fmtDia(d, { weekday: "short", day: "numeric" })}
          </div>
        ))}
        <div className="vf-cal-todo">Todo el día</div>
        {p.dias.map((d) => (
          <div key={d} className="vf-cal-todo-dia" {...soltar(d)}>
            {(porDia.get(d) ?? []).filter(({ t }) => t.desde === null).map(({ e, t }) => chip(e, t))}
          </div>
        ))}
        <div className="vf-cal-horas">
          {horas.map((h) => (
            <div key={h} style={{ height: alto }}>
              {hhmm(h * 60)}
            </div>
          ))}
        </div>
        {p.dias.map((d) => (
          <div key={d} className="vf-cal-columna" data-dia={d} style={{ height: alto * horas.length }}>
            {horas.map((h) => (
              <div key={h} className="vf-cal-hueco" style={{ height: alto }} {...soltar(d, hhmm(h * 60))} onClick={() => pulsarDia(d, hhmm(h * 60))} aria-label={`${fmtDia(d, { weekday: "long", day: "numeric" })}, ${hhmm(h * 60)}`} />
            ))}
            {(porDia.get(d) ?? [])
              .filter(({ t }) => t.desde !== null)
              .map(({ e, t }) => {
                const desde = Math.max(t.desde!, hIni * 60);
                const hasta = Math.min(Math.max(t.hasta ?? desde + 30, desde + 20), hFin * 60);
                return chip(e, t, { position: "absolute", top: ((desde - hIni * 60) / 60) * alto, height: ((hasta - desde) / 60) * alto - 2, left: 2, right: 2 });
              })}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="vf-cal-interior">
      <div className="vf-cal-barra">
        <div className="vf-cal-navegar">
          <button type="button" className="boton boton-secundario" onClick={() => ir({ d: moverPeriodo(p.vista, p.fecha, -1) })} aria-label="Periodo anterior">
            <ChevronLeft size={16} aria-hidden />
          </button>
          <button type="button" className="boton boton-secundario" onClick={() => ir({ d: p.hoy })}>
            Hoy
          </button>
          <button type="button" className="boton boton-secundario" onClick={() => ir({ d: moverPeriodo(p.vista, p.fecha, 1) })} aria-label="Periodo siguiente">
            <ChevronRight size={16} aria-hidden />
          </button>
          <h3 className="vf-cal-periodo">{titulo}</h3>
        </div>
        <div className="vf-cal-vistas" role="group" aria-label="Vista">
          {(["mes", "semana", "dia", "agenda"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={p.vista === v} className={p.vista === v ? "activa" : ""} onClick={() => ir({ v })}>
              {{ mes: "Mes", semana: "Semana", dia: "Día", agenda: "Agenda" }[v]}
            </button>
          ))}
        </div>
      </div>
      {p.truncado && <div className="aviso aviso-aviso">Hay más registros de los que se enseñan en esta vista: acota con filtros o sube el máximo.</div>}
      {cuerpo}
      <div className="sr-only" aria-live="polite">
        {aviso}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- línea de estados

export function LineaEstadosCliente(p: {
  nodo: string;
  estados: { valor: string; texto: string }[];
  actual: string;
  aparte: { valor: string; texto: string } | null;
  pulsar: "siguiente" | "todos" | "ninguno";
  confirmar: boolean;
  registro: Registro | null;
  conSenal: boolean;
  activo: boolean;
}) {
  const ev = useEventos();
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const i = p.estados.findIndex((e) => e.valor === p.actual);
  const puede = (k: number) => p.conSenal && p.activo && !!p.registro && !p.aparte && !ocupado && k !== i && (p.pulsar === "todos" || (p.pulsar === "siguiente" && k === i + 1));
  const elegir = async (k: number) => {
    const e = p.estados[k]!;
    if (p.confirmar && ev && !(await ev.preguntar(`¿Pasar a «${e.texto}»?`, "Sí, cambiar", "No"))) return;
    setOcupado(true);
    try {
      await ev?.disparar({ control: p.nodo, senal: "alElegirEstado" }, { ...(p.registro ?? {}), ESTADO_NUEVO: e.valor, ESTADO_ANTERIOR: p.actual });
      router.refresh();
    } finally {
      setOcupado(false);
    }
  };
  return (
    <nav className="vf-estados" aria-label="Estado del documento" data-nodo={p.nodo}>
      <ol>
        {p.estados.map((e, k) => {
          const clase = k < i ? "hecho" : k === i ? "actual" : "pendiente";
          const cont = (
            <>
              <span className="vf-estado-punto" aria-hidden="true">
                {k < i ? <Check size={12} aria-hidden /> : k + 1}
              </span>
              <span className="vf-estado-texto">{e.texto}</span>
            </>
          );
          return (
            <li key={e.valor} className={`vf-estado ${clase}`} aria-current={k === i ? "step" : undefined}>
              {puede(k) ? (
                <button type="button" onClick={() => void elegir(k)} title={`Pasar a «${e.texto}»`}>
                  {cont}
                </button>
              ) : (
                <span>{cont}</span>
              )}
            </li>
          );
        })}
      </ol>
      {i >= 0 && (
        <span className="vf-estados-movil" aria-hidden="true">
          Paso {i + 1} de {p.estados.length}: {p.estados[i]!.texto}
        </span>
      )}
      {p.aparte && <span className="vf-insignia vf-insignia-error">{p.aparte.texto}</span>}
    </nav>
  );
}

// ---------------------------------------------------------------- árbol

export interface NodoArbol {
  clave: string;
  padre: string | null;
  titulo: string;
  detalle: string;
  href: string | null;
  registro: Registro;
}

export function ArbolCliente(p: { nodo: string; nodos: NodoArbol[]; abiertos: number; buscador: boolean; iconoHoja?: React.ReactNode; conSenal: boolean; activo: boolean; truncado: boolean }) {
  const ev = useEventos();
  const router = useRouter();
  const hijos = useMemo(() => {
    const ids = new Set(p.nodos.map((n) => n.clave));
    const m = new Map<string | null, NodoArbol[]>();
    for (const n of p.nodos) {
      const padre = n.padre && ids.has(n.padre) && n.padre !== n.clave ? n.padre : null;
      m.set(padre, [...(m.get(padre) ?? []), n]);
    }
    return m;
  }, [p.nodos]);
  const [abiertos, setAbiertos] = useState<Set<string>>(() => {
    const s = new Set<string>();
    const abrir = (padre: string | null, nivel: number) => {
      if (nivel >= p.abiertos) return;
      for (const n of hijos.get(padre) ?? []) {
        s.add(n.clave);
        abrir(n.clave, nivel + 1);
      }
    };
    abrir(null, 0);
    return s;
  });
  const [busca, setBusca] = useState("");
  const [foco, setFoco] = useState<string | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const caja = useRef<HTMLUListElement>(null);

  // Con búsqueda: los que casan y sus antepasados, abiertos.
  const visibles = useMemo(() => {
    const t = busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!t) return null;
    const porClave = new Map(p.nodos.map((n) => [n.clave, n]));
    const s = new Set<string>();
    for (const n of p.nodos)
      if (`${n.titulo} ${n.detalle}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(t)) {
        for (let x: NodoArbol | undefined = n, i = 0; x && i < 50; x = x.padre ? porClave.get(x.padre) : undefined, i++) s.add(x.clave);
      }
    return s;
  }, [busca, p.nodos]);

  // Orden de lectura de lo que se ve (para el teclado).
  const lineal: { n: NodoArbol; nivel: number; tieneHijos: boolean; abierto: boolean }[] = [];
  const recorrer = (padre: string | null, nivel: number) => {
    for (const n of hijos.get(padre) ?? []) {
      if (visibles && !visibles.has(n.clave)) continue;
      const tieneHijos = !!hijos.get(n.clave)?.length;
      const abierto = tieneHijos && (visibles ? true : abiertos.has(n.clave));
      lineal.push({ n, nivel, tieneHijos, abierto });
      if (abierto && nivel < 30) recorrer(n.clave, nivel + 1);
    }
  };
  recorrer(null, 0);
  const actual = foco && lineal.some((x) => x.n.clave === foco) ? foco : (lineal[0]?.n.clave ?? null);

  const alternar = (c: string, abrir?: boolean) =>
    setAbiertos((s) => {
      const r = new Set(s);
      if (abrir ?? !r.has(c)) r.add(c);
      else r.delete(c);
      return r;
    });
  const elegir = (n: NodoArbol) => {
    if (!p.activo) return;
    setElegido(n.clave);
    if (n.href) router.push(n.href);
    else if (p.conSenal) void ev?.disparar({ control: p.nodo, senal: "alElegir" }, n.registro);
  };
  const enfocar = (c: string) => {
    setFoco(c);
    requestAnimationFrame(() => caja.current?.querySelector<HTMLElement>(`[data-clave="${CSS.escape(c)}"]`)?.focus());
  };
  const tecla = (k: KeyboardEvent<HTMLUListElement>) => {
    const i = lineal.findIndex((x) => x.n.clave === actual);
    const x = lineal[i];
    if (!x) return;
    const padre = (c: string) => p.nodos.find((n) => n.clave === c)?.padre ?? null;
    const acciones: Record<string, () => void> = {
      ArrowDown: () => lineal[i + 1] && enfocar(lineal[i + 1]!.n.clave),
      ArrowUp: () => lineal[i - 1] && enfocar(lineal[i - 1]!.n.clave),
      Home: () => lineal[0] && enfocar(lineal[0].n.clave),
      End: () => lineal.at(-1) && enfocar(lineal.at(-1)!.n.clave),
      ArrowRight: () => (x.tieneHijos && !x.abierto ? alternar(x.n.clave, true) : x.abierto && lineal[i + 1] ? enfocar(lineal[i + 1]!.n.clave) : undefined),
      ArrowLeft: () => {
        if (x.abierto) alternar(x.n.clave, false);
        else {
          const pa = padre(x.n.clave);
          if (pa && lineal.some((y) => y.n.clave === pa)) enfocar(pa);
        }
      },
      Enter: () => elegir(x.n),
      " ": () => elegir(x.n),
    };
    const f = acciones[k.key];
    if (f) {
      k.preventDefault();
      f();
    }
  };

  return (
    <div className="vf-arbol-interior">
      {p.buscador && <input className="vf-entrada vf-arbol-buscar" type="search" placeholder="Buscar…" aria-label="Buscar en el árbol" value={busca} onChange={(e) => setBusca(e.target.value)} />}
      {p.truncado && <div className="aviso aviso-aviso">Hay más registros de los que caben: sube el máximo o filtra la fuente.</div>}
      {lineal.length ? (
        <ul className="vf-arbol" role="tree" aria-label="Árbol" ref={caja} onKeyDown={tecla}>
          {lineal.map(({ n, nivel, tieneHijos, abierto }) => (
            <li
              key={n.clave}
              role="treeitem"
              aria-level={nivel + 1}
              aria-expanded={tieneHijos ? abierto : undefined}
              aria-selected={elegido === n.clave}
              tabIndex={n.clave === actual ? 0 : -1}
              data-clave={n.clave}
              className={`vf-arbol-nodo ${elegido === n.clave ? "elegido" : ""}`}
              style={{ paddingInlineStart: `${nivel * 1.1 + 0.25}rem` }}
              onFocus={() => setFoco(n.clave)}
              onClick={() => elegir(n)}
            >
              <span
                className="vf-arbol-flecha"
                aria-hidden="true"
                onClick={(c) => {
                  c.stopPropagation();
                  if (tieneHijos) alternar(n.clave);
                }}
              >
                {tieneHijos ? abierto ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden /> : null}
              </span>
              {tieneHijos ? abierto ? <FolderOpen size={15} aria-hidden /> : <Folder size={15} aria-hidden /> : (p.iconoHoja ?? <File size={15} aria-hidden />)}
              <span className="vf-arbol-titulo">{n.titulo || "—"}</span>
              {n.detalle && <span className="vf-arbol-detalle">{n.detalle}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <div className="vf-cal-vacio">{busca ? "Nada coincide con la búsqueda" : "No hay registros"}</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- actividad

export interface EntradaActividad {
  id: string;
  tipo: "nota" | "alta" | "modificacion" | "baja" | "proceso" | "apunte";
  fecha: string;
  autor: string;
  texto: string;
  ok: boolean;
}

const ICONO_ACTIVIDAD: Record<EntradaActividad["tipo"], LucideIcon> = { nota: MessageSquare, alta: Plus, modificacion: Pencil, baja: Trash2, proceso: Cog, apunte: Bookmark };

export function ActividadCliente(p: { nodo: string; entradas: EntradaActividad[]; escribir: boolean; registro: Registro | null; conSenal: boolean; activo: boolean; zona: string }) {
  const ev = useEventos();
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const enviar = async () => {
    const t = texto.trim();
    if (!t || !p.conSenal) return;
    setOcupado(true);
    try {
      const r = await ev?.disparar({ control: p.nodo, senal: "alEnviarNota" }, { ...(p.registro ?? {}), TEXTO: t });
      if (r !== null) setTexto("");
      router.refresh();
    } finally {
      setOcupado(false);
    }
  };
  const fmt = (f: string) => {
    const d = new Date(/Z|[+-]\d{2}:\d{2}$/.test(f) ? f : `${f.slice(0, 19)}`);
    return Number.isNaN(d.getTime()) ? f : d.toLocaleString("es-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", ...(/Z$/.test(f) ? { timeZone: p.zona } : {}) });
  };
  return (
    <div className="vf-actividad-interior">
      {p.escribir && p.conSenal && p.registro && (
        // Sin <form>: va dentro de la ficha, que ya es un formulario.
        <div className="vf-actividad-nueva" role="group" aria-label="Escribir una nota">
          <textarea
            className="vf-entrada"
            rows={2}
            placeholder="Escribe una nota… (Ctrl+Intro para añadirla)"
            aria-label="Nueva nota"
            value={texto}
            disabled={!p.activo || ocupado}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                void enviar();
              }
            }}
            maxLength={4000}
          />
          <button type="button" className="boton" disabled={!texto.trim() || ocupado || !p.activo} onClick={() => void enviar()}>
            Añadir nota
          </button>
        </div>
      )}
      {p.entradas.length ? (
        <ol className="vf-actividad" aria-label="Actividad">
          {p.entradas.map((e) => (
            <li key={e.id} className={`vf-actividad-${e.tipo} ${e.ok ? "" : "fallo"}`}>
              <span className="vf-actividad-icono" aria-hidden="true">
                {(() => { const I = ICONO_ACTIVIDAD[e.tipo]; return <I size={13} aria-hidden />; })()}
              </span>
              <div>
                <div className="vf-actividad-cabeza">
                  <strong>{e.autor || "—"}</strong> <time dateTime={e.fecha}>{fmt(e.fecha)}</time>
                </div>
                <div className="vf-actividad-texto">{e.texto}</div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="vf-cal-vacio">Sin actividad todavía</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- firma

export function FirmaCliente(p: { nodo: string; etiqueta: string; pedirNombre: boolean; texto: string; guardada: string | null; registro: Registro | null; conSenal: boolean; activo: boolean }) {
  const ev = useEventos();
  const router = useRouter();
  const lienzo = useRef<HTMLCanvasElement>(null);
  const trazo = useRef<{ x: number; y: number } | null>(null);
  const [vacia, setVacia] = useState(true);
  const [nombre, setNombre] = useState("");
  const [escrita, setEscrita] = useState(false);
  const [estado, setEstado] = useState<"" | "guardando" | "hecha">("");
  const [nueva, setNueva] = useState(!p.guardada);

  const ctx = () => {
    const c = lienzo.current;
    const g = c?.getContext("2d");
    if (!c || !g) return null;
    g.lineWidth = 2.4;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#111827";
    return { c, g };
  };
  // Lienzo nítido en pantallas de alta densidad.
  useEffect(() => {
    const c = lienzo.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * d);
    c.height = Math.round(r.height * d);
    c.getContext("2d")?.scale(d, d);
  }, [nueva]);
  const punto = (e: EventoPuntero<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const borrar = () => {
    const x = ctx();
    if (x) x.g.clearRect(0, 0, x.c.width, x.c.height);
    setVacia(true);
    setEscrita(false);
  };
  // Alternativa sin trazo (WCAG 2.2 · 2.5.1): firmar escribiendo el nombre.
  const escribirNombre = () => {
    const x = ctx();
    if (!x || !nombre.trim()) return;
    borrar();
    const r = x.c.getBoundingClientRect();
    x.g.font = `italic ${Math.min(42, r.height / 2.4)}px "Segoe Script", "Brush Script MT", cursive`;
    x.g.fillStyle = "#111827";
    x.g.textBaseline = "middle";
    x.g.fillText(nombre.trim(), 16, r.height / 2, r.width - 32);
    setVacia(false);
    setEscrita(true);
  };
  const aceptar = async () => {
    const c = lienzo.current;
    if (!c || vacia || (p.pedirNombre && !nombre.trim())) return;
    setEstado("guardando");
    try {
      const r = await ev?.disparar({ control: p.nodo, senal: "alFirmar" }, { ...(p.registro ?? {}), FIRMA: c.toDataURL("image/png"), FIRMANTE: nombre.trim(), FECHA_FIRMA: new Date().toISOString().slice(0, 19) });
      setEstado(r === null ? "" : "hecha");
      router.refresh();
    } catch {
      setEstado("");
    }
  };

  if (!nueva && p.guardada)
    return (
      <div className="vf-firma-interior">
        <span className="vf-firma-etiqueta">{p.etiqueta}</span>
        <img className="vf-firma-imagen" src={p.guardada} alt={`${p.etiqueta} (guardada)`} />
        {p.conSenal && p.activo && (
          <button type="button" className="boton boton-secundario" onClick={() => setNueva(true)}>
            Volver a firmar
          </button>
        )}
      </div>
    );
  const sinFicha = !p.registro;
  return (
    <div className="vf-firma-interior">
      <label className="vf-firma-etiqueta" htmlFor={`${p.nodo}-lienzo`}>
        {p.etiqueta}
      </label>
      {p.texto && <p className="vf-firma-legal">{p.texto}</p>}
      <canvas
        id={`${p.nodo}-lienzo`}
        ref={lienzo}
        className="vf-firma-lienzo"
        role="img"
        aria-label={vacia ? "Zona de firma vacía: firma con el dedo, el lápiz o el ratón, o escribe tu nombre abajo" : escrita ? `Firma escrita: ${nombre}` : "Firma dibujada"}
        onPointerDown={(e) => {
          if (!p.activo || sinFicha) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          trazo.current = punto(e);
          if (escrita) borrar();
        }}
        onPointerMove={(e) => {
          const x = ctx();
          if (!trazo.current || !x) return;
          const q = punto(e);
          x.g.beginPath();
          x.g.moveTo(trazo.current.x, trazo.current.y);
          x.g.lineTo(q.x, q.y);
          x.g.stroke();
          trazo.current = q;
          setVacia(false);
        }}
        onPointerUp={() => (trazo.current = null)}
        onPointerCancel={() => (trazo.current = null)}
      />
      {p.pedirNombre && (
        <input className="vf-entrada" placeholder="Nombre y apellidos de quien firma" aria-label="Nombre de quien firma" value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={!p.activo || sinFicha} autoComplete="name" />
      )}
      <div className="vf-firma-botones">
        <button type="button" className="boton boton-secundario" onClick={borrar} disabled={vacia}>
          Borrar
        </button>
        {p.pedirNombre && (
          <button type="button" className="boton boton-secundario" onClick={escribirNombre} disabled={!nombre.trim() || !p.activo || sinFicha}>
            Firmar escribiendo el nombre
          </button>
        )}
        <button type="button" className="boton" onClick={() => void aceptar()} disabled={vacia || (p.pedirNombre && !nombre.trim()) || !p.conSenal || !p.activo || estado === "guardando" || sinFicha}>
          {estado === "guardando" ? "Guardando…" : "Aceptar firma"}
        </button>
      </div>
      {sinFicha && <p className="vf-firma-legal">Guarda la ficha antes de firmar.</p>}
      <div className="sr-only" aria-live="polite">
        {estado === "hecha" ? "Firma guardada" : ""}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- componente propio HTML (marco aislado)

/**
 * Marco aislado: sandbox="allow-scripts" SIN allow-same-origin (origen nulo: ni cookies, ni almacenamiento, ni la
 * página de la app) y CSP sin red dentro del documento. Solo habla por postMessage con su canal; las señales que no
 * declara se ignoran y sus datos se reducen a valores sencillos antes de llegar al manejador.
 */
export function HtmlPropioCliente(p: { nodo: string; documento: string; canal: string; props: Record<string, unknown>; datos: unknown[]; senales: { id: string; variables: string[] }[]; conectadas: string[]; alto: number; activo: boolean; titulo: string }) {
  const ev = useEventos();
  const marco = useRef<HTMLIFrameElement>(null);
  const [alto, setAlto] = useState(p.alto);
  const estado = useMemo(() => ({ tipo: "estado", canal: p.canal, props: p.props, datos: p.datos }), [p.canal, p.props, p.datos]);
  useEffect(() => {
    const enviar = () => marco.current?.contentWindow?.postMessage(estado, "*");
    const f = (e: MessageEvent) => {
      if (e.source !== marco.current?.contentWindow) return;
      const m = e.data as { canal?: string; tipo?: string; senal?: string; datos?: Record<string, unknown>; alto?: number };
      if (!m || m.canal !== p.canal) return;
      if (m.tipo === "listo") enviar();
      else if (m.tipo === "alto" && typeof m.alto === "number" && Number.isFinite(m.alto)) setAlto(Math.max(40, Math.min(4000, Math.ceil(m.alto))));
      else if (m.tipo === "senal" && p.activo) {
        const s = p.senales.find((x) => x.id === m.senal);
        if (!s || !p.conectadas.includes(s.id)) return;
        // Solo las variables declaradas, y solo valores sencillos (texto, número, sí/no) de tamaño razonable.
        const datos: Record<string, unknown> = {};
        for (const v of s.variables) {
          const x = m.datos?.[v];
          if (typeof x === "number" || typeof x === "boolean") datos[v] = x;
          else if (typeof x === "string") datos[v] = x.slice(0, 100_000);
        }
        void ev?.disparar({ control: p.nodo, senal: s.id }, datos);
      }
    };
    window.addEventListener("message", f);
    enviar();
    return () => window.removeEventListener("message", f);
  }, [estado, p.canal, p.senales, p.conectadas, p.activo, p.nodo, ev]);
  return <iframe ref={marco} className="vf-propio-marco" title={p.titulo} sandbox="allow-scripts" srcDoc={p.documento} style={{ height: alto }} referrerPolicy="no-referrer" loading="lazy" />;
}
