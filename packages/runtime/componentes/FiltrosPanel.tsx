"use client";
/**
 * Panel de filtros (componente `filtros`, COMPONENTES-LOTE-V1.md §2 sexies). El estado vive en la URL
 * (`<panel>.<filtro>`, `.d`, `.h`): se puede compartir, «atrás» funciona y el servidor vuelve a pintar la página
 * con todas las fuentes afectadas ya filtradas. Al cambiar, esas fuentes vuelven a su página 1.
 *
 * Un filtro con valor por defecto se quita con «*» (todos): sin parámetro volvería el defecto.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useEventos } from "./eventos/Anfitrion";
import { ComboCliente, type OpcionCliente } from "./ControlesFicha";

export interface FiltroCliente {
  id: string;
  titulo: string;
  control: "texto" | "rango" | "fechas" | "sino" | "opciones";
  /** fecha | fechaHora | numero | hora: afina las entradas. */
  tipo: string;
  defecto: string | null;
  atajos: { valor: string; texto: string }[];
  /** Opciones fijas (estática o lista); null = de Velneo (se buscan escribiendo). */
  opciones: OpcionCliente[] | null;
  posicion: number;
}

export interface ChipCliente {
  texto: string;
  quitar: Record<string, string | null>;
}

const TODOS = "*";

export function FiltrosPanelCliente(p: {
  pagina: string;
  nodo: string;
  camino: string;
  titulo: string;
  disposicion: "barra" | "lateral";
  aplicar: "alMomento" | "boton";
  filtros: FiltroCliente[];
  activos: ChipCliente[];
  avisos: string[];
  periodo: string | null;
  /** Fuentes afectadas: al cambiar, vuelven a la página 1. */
  fuentes: string[];
  diseno: boolean;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const ev = useEventos();
  const [pendiente, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(p.disposicion === "barra");
  const [movilAbierto, setMovilAbierto] = useState(false);
  const idPanel = useId();
  const avisar = useRef(false);
  const k = (f: string, parte?: "d" | "h" | "t") => `${p.nodo}.${f}${parte ? `.${parte}` : ""}`;

  /** Lo que hay ahora en la URL de este panel. */
  const deUrl = () => {
    const b: Record<string, string> = {};
    sp.forEach((v, c) => {
      if (c.startsWith(`${p.nodo}.`)) b[c] = v;
    });
    return b;
  };
  const [borrador, setBorrador] = useState<Record<string, string>>(deUrl);
  const [sucio, setSucio] = useState(false);
  /** Filtros de fechas en «Entre fechas…» (aún sin fechas escritas). */
  const [personales, setPersonales] = useState<Set<string>>(new Set());
  useEffect(() => {
    setBorrador(deUrl());
    setSucio(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  // «Al cambiar los filtros»: cuando la página ya trae los datos nuevos.
  useEffect(() => {
    if (!pendiente && avisar.current) {
      avisar.current = false;
      const senal = { control: p.nodo, senal: "alCambiarFiltros" };
      if (ev?.tiene(senal)) void ev.disparar(senal, null);
    }
  }, [pendiente, ev, p.nodo]);

  const ir = (nuevo: Record<string, string>) => {
    if (p.diseno) return;
    const q = new URLSearchParams(sp.toString());
    for (const c of [...q.keys()]) if (c.startsWith(`${p.nodo}.`)) q.delete(c);
    for (const [c, v] of Object.entries(nuevo)) if (v !== "") q.set(c, v);
    for (const f of p.fuentes) q.delete(`${f}.p`);
    const s = q.toString();
    avisar.current = true;
    iniciar(() => router.push(s ? `${ruta}?${s}` : ruta, { scroll: false }));
  };

  /** Cambia parámetros del borrador (null = quitar) y, al momento, los aplica. */
  const cambiar = (cambios: Record<string, string | null>, inmediato = p.aplicar === "alMomento") => {
    const b = { ...borrador };
    for (const [c, v] of Object.entries(cambios)) {
      if (v === null || v === "") delete b[c];
      else b[c] = v;
    }
    setBorrador(b);
    if (inmediato) ir(b);
    else setSucio(true);
  };

  // Texto y números: se aplican al dejar de escribir.
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const escribir = (cambios: Record<string, string | null>) => {
    const b = { ...borrador };
    for (const [c, v] of Object.entries(cambios)) {
      if (v === null || v === "") delete b[c];
      else b[c] = v;
    }
    setBorrador(b);
    if (p.aplicar !== "alMomento") return setSucio(true);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => ir(b), 500);
  };

  /** Valor efectivo de un filtro: el de la URL o, si no hay nada, el defecto. */
  const valor = (f: FiltroCliente) => {
    const hay = borrador[k(f.id)] !== undefined || borrador[k(f.id, "d")] !== undefined || borrador[k(f.id, "h")] !== undefined;
    return hay ? (borrador[k(f.id)] ?? "") : (f.defecto ?? "");
  };
  /** Quitar un filtro: «*» si tiene defecto. */
  const sinFiltro = (f: FiltroCliente) => ({ [k(f.id)]: f.defecto ? TODOS : null, [k(f.id, "d")]: null, [k(f.id, "h")]: null, [k(f.id, "t")]: null });

  const limpiar = () => {
    let cambios: Record<string, string | null> = {};
    for (const f of p.filtros) cambios = { ...cambios, ...sinFiltro(f) };
    cambiar(cambios, true);
  };

  const control = (f: FiltroCliente) => {
    const v = valor(f);
    const idc = `${idPanel}-${f.id}`;
    switch (f.control) {
      case "fechas": {
        const personal = personales.has(f.id) || (!v && (borrador[k(f.id, "d")] !== undefined || borrador[k(f.id, "h")] !== undefined));
        const modo = personal ? "personal" : v === TODOS ? "" : v;
        const marcar = (si: boolean) =>
          setPersonales((s) => {
            const n = new Set(s);
            if (si) n.add(f.id);
            else n.delete(f.id);
            return n;
          });
        return (
          <div className="vf-filtro-fechas">
            <select
              id={idc}
              className="entrada-filtro"
              value={modo}
              onChange={(e) => {
                const x = e.target.value;
                marcar(x === "personal");
                if (x !== "personal") cambiar({ [k(f.id)]: x || (f.defecto ? TODOS : null), [k(f.id, "d")]: null, [k(f.id, "h")]: null });
              }}
            >
              <option value="">Todas</option>
              {f.atajos.map((a) => (
                <option key={a.valor} value={a.valor}>
                  {a.texto}
                </option>
              ))}
              <option value="personal">Entre fechas…</option>
            </select>
            {personal && (
              <span className="vf-filtro-rango">
                <input type="date" className="entrada-filtro" aria-label={`${f.titulo}: desde`} value={borrador[k(f.id, "d")] ?? ""} onChange={(e) => cambiar({ [k(f.id)]: null, [k(f.id, "d")]: e.target.value || "" })} />
                <span aria-hidden="true">–</span>
                <input type="date" className="entrada-filtro" aria-label={`${f.titulo}: hasta`} value={borrador[k(f.id, "h")] ?? ""} onChange={(e) => cambiar({ [k(f.id)]: null, [k(f.id, "h")]: e.target.value || "" })} />
              </span>
            )}
          </div>
        );
      }
      case "rango": {
        const tipo = f.tipo === "hora" ? "time" : "text";
        return (
          <span className="vf-filtro-rango" role="group" aria-labelledby={`${idc}-et`}>
            <input type={tipo} inputMode={tipo === "text" ? "decimal" : undefined} className="entrada-filtro corta" placeholder="Desde" aria-label={`${f.titulo}: desde`} value={borrador[k(f.id, "d")] ?? ""} onChange={(e) => escribir({ [k(f.id, "d")]: e.target.value })} />
            <span aria-hidden="true">–</span>
            <input type={tipo} inputMode={tipo === "text" ? "decimal" : undefined} className="entrada-filtro corta" placeholder="Hasta" aria-label={`${f.titulo}: hasta`} value={borrador[k(f.id, "h")] ?? ""} onChange={(e) => escribir({ [k(f.id, "h")]: e.target.value })} />
          </span>
        );
      }
      case "texto":
        return <input id={idc} type="search" className="entrada-filtro" placeholder="Contiene…" value={v === TODOS ? "" : v} onChange={(e) => escribir({ [k(f.id)]: e.target.value || (f.defecto ? TODOS : null) })} />;
      case "sino":
        return (
          <select id={idc} className="entrada-filtro" value={v === TODOS ? "" : v} onChange={(e) => cambiar({ [k(f.id)]: e.target.value || (f.defecto ? TODOS : null) })}>
            <option value="">Todos</option>
            <option value="si">Sí</option>
            <option value="no">No</option>
          </select>
        );
      case "opciones":
        if (f.opciones)
          return (
            <select id={idc} className="entrada-filtro" value={v === TODOS ? "" : v} onChange={(e) => cambiar({ [k(f.id)]: e.target.value || (f.defecto ? TODOS : null) })}>
              <option value="">Todos</option>
              {f.opciones.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.texto}
                </option>
              ))}
            </select>
          );
        return (
          <ComboCliente
            pagina={p.pagina}
            nodo={p.nodo}
            camino={p.camino}
            campo={f.id}
            dependencias={[]}
            id={idc}
            valor={v === TODOS ? "" : v}
            textoValor={borrador[k(f.id, "t")] ?? (v === TODOS ? "" : v)}
            opciones={[]}
            hayMas={true}
            deDatos={true}
            obligatorio={false}
            permitirVacio={true}
            marcador="Todos"
            columna={f.posicion}
            sinNombre
            alElegir={(x, t) => cambiar({ [k(f.id)]: x || (f.defecto ? TODOS : null), [k(f.id, "t")]: x ? t : null })}
          />
        );
    }
  };

  const n = p.activos.length;
  return (
    <section className={`vf-filtros ${p.disposicion} ${movilAbierto ? "movil-abierto" : ""}`} aria-label={p.titulo || "Filtros"} aria-busy={pendiente || undefined}>
      <div className="vf-filtros-cabecera">
        {p.disposicion === "lateral" ? (
          <button type="button" className="vf-filtros-plegar" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
            <span aria-hidden="true">{abierto ? "▾" : "▸"}</span> {p.titulo || "Filtros"}
            {n > 0 && <span className="vf-filtros-cuenta">{n}</span>}
          </button>
        ) : (
          p.titulo && <strong className="vf-filtros-titulo">{p.titulo}</strong>
        )}
        <button type="button" className="boton boton-secundario vf-filtros-movil" aria-expanded={movilAbierto} onClick={() => setMovilAbierto((x) => !x)}>
          Filtros{n > 0 ? ` (${n})` : ""}
        </button>
      </div>
      {(abierto || p.disposicion === "barra") && (
        <div className="vf-filtros-cuerpo">
          {p.filtros.map((f) => (
            <div className="vf-filtro" key={f.id}>
              <label className="vf-filtro-etiqueta" id={`${idPanel}-${f.id}-et`} htmlFor={f.control === "rango" ? undefined : `${idPanel}-${f.id}`}>
                {f.titulo}
              </label>
              {control(f)}
            </div>
          ))}
          {p.aplicar === "boton" && (
            <div className="vf-filtros-aplicar">
              <button type="button" className="boton" disabled={!sucio || pendiente} onClick={() => ir(borrador)}>
                Aplicar
              </button>
              {sucio && <small>Cambios sin aplicar</small>}
            </div>
          )}
        </div>
      )}
      {(n > 0 || p.avisos.length > 0 || p.periodo) && (
        <div className="chips-filtros vf-filtros-chips" aria-live="polite">
          {p.activos.map((a, i) => (
            <span className="chip" key={i}>
              {a.texto}
              <button type="button" aria-label={`Quitar ${a.texto}`} onClick={() => cambiar(a.quitar, true)}>
                ✕
              </button>
            </span>
          ))}
          {p.avisos.map((a, i) => (
            <span className="chip chip-aviso" key={`a${i}`}>
              {a}
            </span>
          ))}
          {n > 0 && (
            <button type="button" className="enlace" onClick={limpiar}>
              Limpiar
            </button>
          )}
          {p.periodo && <span className="vf-filtros-periodo">Comparando con {p.periodo}</span>}
        </div>
      )}
    </section>
  );
}
