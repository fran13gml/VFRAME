"use client";
/**
 * Partes de cliente del marco: buscador universal (Ctrl+K o «/»), estrella de favorito, plegar el menú (y cajón en
 * el móvil) y cambiar de empresa. Las páginas y acciones ya vienen filtradas por rol del servidor; los registros se
 * piden a `buscarRegistros`, que vuelve a comprobarlo todo.
 */
import { BookOpen, Building2, Clock, Database, FileText, Menu, Monitor, Moon, Search, Star, Sun, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { puntuar } from "@velneo-builder/modelo";
import { alternarFavorito, buscarRegistros, type ResultadoBusqueda } from "@/app/navegacion";

interface Enlace {
  texto: string;
  href: string;
}

// ------------------------------------------------------------------ plegar el menú

export function BotonMenu({ app }: { app: string }) {
  const clave = `vframe:menu:${app}`;
  useEffect(() => {
    try {
      if (localStorage.getItem(clave) === "plegado") document.documentElement.dataset.menu = "plegado";
    } catch {
      /* sin almacenamiento */
    }
  }, [clave]);
  const alternar = () => {
    const raiz = document.documentElement;
    // En el móvil el botón abre y cierra el cajón; en pantalla grande, pliega el menú (y se recuerda).
    if (window.matchMedia("(max-width: 800px)").matches) {
      raiz.dataset.cajon = raiz.dataset.cajon === "abierto" ? "" : "abierto";
      return;
    }
    const plegado = raiz.dataset.menu !== "plegado";
    raiz.dataset.menu = plegado ? "plegado" : "";
    try {
      localStorage.setItem(clave, plegado ? "plegado" : "");
    } catch {
      /* sin almacenamiento */
    }
  };
  useEffect(() => {
    // Cerrar el cajón al tocar fuera o al navegar.
    const cerrar = (e: MouseEvent) => {
      const r = document.documentElement;
      if (r.dataset.cajon === "abierto" && !(e.target as Element).closest(".vf-lateral, .vf-boton-menu")) r.dataset.cajon = "";
    };
    document.addEventListener("click", cerrar);
    return () => document.removeEventListener("click", cerrar);
  }, []);
  return (
    <button type="button" className="vf-boton-menu" onClick={alternar} aria-label="Menú" title="Mostrar u ocultar el menú">
      <Menu size={20} aria-hidden />
    </button>
  );
}

// ------------------------------------------------------------------ claro / oscuro / automático

const ASPECTOS = [
  { id: "claro", texto: "Claro", Icono: Sun },
  { id: "oscuro", texto: "Oscuro", Icono: Moon },
  { id: "automatico", texto: "Automático (como el sistema)", Icono: Monitor },
] as const;

/** Cambia el aspecto al momento y lo recuerda (cookie: el servidor pinta ya el correcto la próxima vez). */
export function BotonAspecto() {
  const [actual, setActual] = useState<string>("claro");
  useEffect(() => setActual(document.documentElement.dataset.aspecto ?? "claro"), []);
  const i = Math.max(0, ASPECTOS.findIndex((a) => a.id === actual));
  const siguiente = ASPECTOS[(i + 1) % ASPECTOS.length]!;
  const A = ASPECTOS[i]!;
  const cambiar = () => {
    document.documentElement.dataset.aspecto = siguiente.id;
    document.cookie = `vframe_aspecto=${siguiente.id}; path=/; max-age=31536000; SameSite=Lax`;
    setActual(siguiente.id);
  };
  return (
    <button type="button" className="vf-boton-menu" onClick={cambiar} title={`Aspecto: ${A.texto}. Pulsa para ${siguiente.texto.toLowerCase()}`} aria-label={`Aspecto: ${A.texto}`}>
      <A.Icono size={18} aria-hidden />
    </button>
  );
}

// ------------------------------------------------------------------ favorito

export function BotonFavorito({ href, inicial }: { href: string; inicial: boolean }) {
  const [puesto, setPuesto] = useState(inicial);
  const [enCurso, empezar] = useTransition();
  const alternar = () =>
    empezar(async () => {
      const r = await alternarFavorito(href);
      if (r.ok) {
        setPuesto(!!r.puesto);
        // El menú lateral se pinta en el servidor: se refresca para que aparezca (o desaparezca).
        window.location.reload();
      }
    });
  return (
    <button type="button" className={`vf-favorito${puesto ? " puesto" : ""}`} onClick={alternar} disabled={enCurso} aria-pressed={puesto} title={puesto ? "Quitar de favoritos" : "Añadir a favoritos"}>
      <Star size={18} aria-hidden fill={puesto ? "currentColor" : "none"} />
    </button>
  );
}

// ------------------------------------------------------------------ empresa

export function SelectorEmpresa({ empresas, actual, accion }: { empresas: { id: string; nombre: string }[]; actual?: string; accion: (d: FormData) => Promise<void> }) {
  const ref = useRef<HTMLFormElement>(null);
  const [enCurso, setEnCurso] = useState(false);
  return (
    <form ref={ref} action={accion} className="vf-empresa" onSubmit={() => setEnCurso(true)}>
      <Building2 size={16} aria-hidden />
      <select
        name="empresa"
        defaultValue={actual}
        aria-label="Empresa"
        disabled={enCurso}
        onChange={() => {
          setEnCurso(true);
          ref.current?.requestSubmit();
        }}
      >
        {empresas.map((e) => (
          <option key={e.id} value={e.id}>
            {e.nombre}
          </option>
        ))}
      </select>
    </form>
  );
}

// ------------------------------------------------------------------ buscador universal

type Opcion = { clave: string; tipo: "accion" | "pagina" | "reciente" | "favorito" | "registro"; texto: string; detalle?: string; href: string; grupo: string };

const ICONOS = { accion: Zap, pagina: FileText, reciente: Clock, favorito: Star, registro: Database };

export function Buscador({ paginas, acciones, tablas, recientes, favoritos }: { paginas: (Enlace & { id: string })[]; acciones: (Enlace & { id: string; palabras: string[] })[]; tablas: { id: string; texto: string; minimo: number }[]; recientes: Enlace[]; favoritos: Enlace[] }) {
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [registros, setRegistros] = useState<ResultadoBusqueda[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const turno = useRef(0);

  const abrir = useCallback(() => {
    setAbierto(true);
    setQ("");
    setSel(0);
    setRegistros([]);
    setError(null);
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const escribiendo = (e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable=true]");
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        abrir();
      } else if (e.key === "/" && !escribiendo && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        abrir();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abrir]);

  useEffect(() => {
    if (abierto) entrada.current?.focus();
  }, [abierto]);

  // Registros de Velneo: con pausa (no una consulta por tecla) y descartando respuestas viejas.
  const minimo = tablas.length ? Math.min(...tablas.map((t) => t.minimo)) : Infinity;
  useEffect(() => {
    const t = q.trim();
    const mio = ++turno.current;
    if (!abierto || t.length < minimo) {
      setRegistros([]);
      setBuscando(false);
      return;
    }
    setBuscando(true);
    const temporizador = setTimeout(async () => {
      try {
        const r = await buscarRegistros(t);
        if (mio !== turno.current) return;
        if (r.ok) {
          setRegistros(r.grupos);
          setError(null);
        } else setError(r.mensaje);
      } catch {
        if (mio === turno.current) setError("No se pudo buscar");
      } finally {
        if (mio === turno.current) setBuscando(false);
      }
    }, 250);
    return () => clearTimeout(temporizador);
  }, [q, abierto, minimo]);

  const opciones = useMemo<Opcion[]>(() => {
    const t = q.trim();
    const out: Opcion[] = [];
    if (!t) {
      favoritos.forEach((f, i) => out.push({ clave: `f${i}`, tipo: "favorito", texto: f.texto, href: f.href, grupo: "Favoritos" }));
      recientes.forEach((f, i) => out.push({ clave: `r${i}`, tipo: "reciente", texto: f.texto, href: f.href, grupo: "Recientes" }));
      acciones.slice(0, 6).forEach((a) => out.push({ clave: `a${a.id}`, tipo: "accion", texto: a.texto, href: a.href, grupo: "Acciones" }));
      return out;
    }
    const acc = acciones
      .map((a) => ({ a, p: puntuar(t, a.texto, ...a.palabras) }))
      .filter((x) => x.p > 0)
      .sort((x, y) => y.p - x.p)
      .slice(0, 6);
    acc.forEach(({ a }) => out.push({ clave: `a${a.id}`, tipo: "accion", texto: a.texto, href: a.href, grupo: "Acciones" }));
    const pag = paginas
      .map((p) => ({ p, s: puntuar(t, p.texto, p.id) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s - x.s)
      .slice(0, 8);
    pag.forEach(({ p }) => out.push({ clave: `p${p.id}`, tipo: "pagina", texto: p.texto, href: p.href, grupo: "Páginas" }));
    for (const g of registros)
      g.resultados.forEach((r, i) => out.push({ clave: `g${g.tabla}${i}`, tipo: "registro", texto: r.titulo, ...(r.detalle ? { detalle: r.detalle } : {}), href: r.href, grupo: g.texto }));
    return out;
  }, [q, acciones, paginas, registros, recientes, favoritos]);

  useEffect(() => setSel((s) => Math.min(s, Math.max(0, opciones.length - 1))), [opciones.length]);

  const ir = (o: Opcion | undefined) => {
    if (!o) return;
    setAbierto(false);
    window.location.assign(o.href);
  };

  const teclas = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setAbierto(false);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(opciones.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      ir(opciones[sel]);
    }
  };

  const errores = registros.filter((g) => g.error);
  let grupoPrevio = "";
  return (
    <>
      <button type="button" className="vf-buscar" onClick={abrir} aria-keyshortcuts="Control+K" aria-label="Buscar (Ctrl+K)">
        <Search size={16} aria-hidden />
        <span>Buscar…</span>
        <kbd>Ctrl K</kbd>
      </button>
      {abierto && (
        <div className="vf-paleta-fondo" onMouseDown={(e) => e.target === e.currentTarget && setAbierto(false)}>
          <div className="vf-paleta" role="dialog" aria-modal="true" aria-label="Buscar">
            <div className="vf-paleta-entrada">
              <Search size={18} aria-hidden />
              <input
                ref={entrada}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={teclas}
                placeholder={tablas.length ? `Páginas, acciones o ${tablas.map((t) => t.texto.toLowerCase()).join(", ")}` : "Páginas y acciones"}
                aria-label="Buscar"
                aria-controls="vf-paleta-lista"
                aria-activedescendant={opciones[sel] ? `vf-op-${opciones[sel]!.clave}` : undefined}
                role="combobox"
                aria-expanded="true"
                maxLength={100}
              />
              {buscando && <span className="vf-paleta-buscando">Buscando…</span>}
            </div>
            <ul id="vf-paleta-lista" className="vf-paleta-lista" role="listbox">
              {opciones.map((o, i) => {
                const I = ICONOS[o.tipo];
                const cabecera = o.grupo !== grupoPrevio ? o.grupo : null;
                grupoPrevio = o.grupo;
                return (
                  <li key={o.clave} role="presentation">
                    {cabecera && <div className="vf-paleta-grupo">{cabecera}</div>}
                    <div id={`vf-op-${o.clave}`} role="option" aria-selected={i === sel} className={`vf-paleta-op${i === sel ? " sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => ir(o)}>
                      <I size={16} aria-hidden />
                      <span className="vf-paleta-texto">{o.texto}</span>
                      {o.detalle && <span className="vf-paleta-detalle">{o.detalle}</span>}
                    </div>
                  </li>
                );
              })}
              {opciones.length === 0 && !buscando && (
                <li className="vf-paleta-vacio">
                  <BookOpen size={16} aria-hidden /> {q.trim() ? `Nada con «${q.trim()}»` : "Escribe para buscar"}
                </li>
              )}
            </ul>
            {(error || errores.length > 0) && <div className="vf-paleta-aviso">{error ?? `No se pudo buscar en: ${errores.map((g) => g.texto).join(", ")}`}</div>}
            <div className="vf-paleta-pie">
              <span>↑↓ moverse</span> <span>↵ abrir</span> <span>Esc cerrar</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
