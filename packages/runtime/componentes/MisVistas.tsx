"use client";
/**
 * «Mis vistas» de una rejilla (PERSONALIZACION-REJILLA §3, tanda B): guardar columnas + filtros + orden con un
 * nombre, aplicarlas, marcar la de por defecto, renombrar, eliminar y compartir con roles (si hay permiso).
 * Todo pasa por el servidor, que limpia columnas y consulta contra lo que puede ver cada rol.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { gestionarVistaRejilla, type AccionVista } from "@/app/preferencias";

interface VistaMenu {
  id: string;
  nombre: string;
}
export function MisVistas(p: {
  pagina: string;
  nodo: string;
  mias: VistaMenu[];
  compartidas: (VistaMenu & { autor: string; roles: string[]; mia: boolean })[];
  porDefecto: string | null;
  puedeCompartir: boolean;
  roles: { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [abierto, setAbierto] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const [nombre, setNombre] = useState("");
  const [renombrando, setRenombrando] = useState<string | null>(null);
  const [compartiendo, setCompartiendo] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const activa = sp.get(`${p.nodo}.mv`);
  const actual = p.mias.find((v) => v.id === activa) ?? p.compartidas.find((v) => v.id === activa) ?? null;
  const esMia = !!actual && p.mias.some((v) => v.id === actual.id);
  const compartidaMia = actual ? p.compartidas.find((v) => v.id === actual.id && v.mia) : undefined;

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  const hacer = async (a: AccionVista, navegar = false) => {
    setError(null);
    const r = await gestionarVistaRejilla({ pagina: p.pagina, nodo: p.nodo, query: Object.fromEntries(sp.entries()), ...a });
    if (!r.ok) {
      setError(r.mensaje ?? "No se ha podido");
      return false;
    }
    iniciar(() => {
      if (navegar && r.consulta) {
        // La consulta de la vista sustituye a la de la rejilla; lo demás de la URL se queda.
        const q = new URLSearchParams(sp.toString());
        // Todo lo de la rejilla (sus fuentes y su vista) se sustituye por lo de la vista.
        for (const k of [...q.keys()]) if (k === `${p.nodo}.mv` || (r.fuentes ?? []).some((f) => k.startsWith(`${f}.`))) q.delete(k);
        for (const [k, v] of Object.entries(r.consulta!)) q.set(k, v);
        router.push(`${ruta}?${q.toString()}`, { scroll: false });
      } else router.refresh();
    });
    return true;
  };

  const elemento = (v: VistaMenu, extra?: string) => (
    <li key={v.id}>
      <button type="button" className={v.id === activa ? "activa" : undefined} onClick={() => void hacer({ accion: "aplicar", id: v.id }, true).then(() => setAbierto(false))}>
        {v.id === p.porDefecto && <span title="Por defecto">★ </span>}
        {v.nombre}
        {extra && <small> · {extra}</small>}
      </button>
    </li>
  );

  return (
    <div className="mis-vistas" ref={caja}>
      <button type="button" className={`boton boton-secundario ${abierto ? "activo" : ""}`} aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
        {actual ? actual.nombre : "Vista: original"}
        {pendiente ? "…" : " ▾"}
      </button>
      {abierto && (
        <div className="panel-vistas" role="dialog" aria-label="Mis vistas">
          <ul>
            <li>
              <button type="button" className={!actual ? "activa" : undefined} onClick={() => void hacer({ accion: "aplicar", id: null }, true).then(() => setAbierto(false))}>
                Original <small>· la del desarrollador</small>
              </button>
            </li>
            {p.mias.length > 0 && <li className="separador">Mis vistas</li>}
            {p.mias.map((v) => elemento(v))}
            {p.compartidas.some((v) => !v.mia) && <li className="separador">Compartidas conmigo</li>}
            {p.compartidas.filter((v) => !v.mia).map((v) => elemento(v, `de ${v.autor || "otro usuario"}`))}
          </ul>

          {actual && (
            <div className="acciones-vista">
              <strong>{actual.nombre}</strong>
              {esMia && (
                <button type="button" className="enlace" onClick={() => void hacer({ accion: "actualizar", id: actual.id })}>
                  Actualizar con lo que veo ahora
                </button>
              )}
              <button type="button" className="enlace" onClick={() => void hacer({ accion: "porDefecto", id: p.porDefecto === actual.id ? null : actual.id }).then(() => setAbierto(false))}>
                {p.porDefecto === actual.id ? "Quitar «por defecto»" : "☆ Usar por defecto"}
              </button>
              {esMia && renombrando === null && (
                <button type="button" className="enlace" onClick={() => setRenombrando(actual.nombre)}>
                  Renombrar
                </button>
              )}
              {esMia && renombrando !== null && (
                <form
                  className="fila-vista"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void hacer({ accion: "renombrar", id: actual.id, nombre: renombrando }).then((ok) => ok && setRenombrando(null));
                  }}
                >
                  <input className="entrada-filtro" aria-label="Nuevo nombre" value={renombrando} autoFocus onChange={(e) => setRenombrando(e.target.value)} />
                  <button type="submit" className="boton boton-secundario">
                    Guardar
                  </button>
                </form>
              )}
              {esMia && p.puedeCompartir && compartiendo === null && (
                <button type="button" className="enlace" onClick={() => setCompartiendo(compartidaMia?.roles ?? [])}>
                  {compartidaMia ? `Compartida con ${compartidaMia.roles.length} rol(es)…` : "Compartir…"}
                </button>
              )}
              {esMia && compartiendo !== null && (
                <div className="compartir-vista">
                  {p.roles.map((r) => (
                    <label key={r.id}>
                      <input type="checkbox" checked={compartiendo.includes(r.id)} onChange={(e) => setCompartiendo((c) => (e.target.checked ? [...(c ?? []), r.id] : (c ?? []).filter((x) => x !== r.id)))} />
                      {r.nombre}
                    </label>
                  ))}
                  <div className="fila-vista">
                    <button type="button" className="boton boton-primario" onClick={() => void hacer({ accion: "compartir", id: actual.id, roles: compartiendo }).then((ok) => ok && setCompartiendo(null))}>
                      Compartir
                    </button>
                    {compartidaMia && (
                      <button type="button" className="boton boton-secundario" onClick={() => void hacer({ accion: "dejarDeCompartir", id: actual.id }).then((ok) => ok && setCompartiendo(null))}>
                        Dejar de compartir
                      </button>
                    )}
                  </div>
                </div>
              )}
              {esMia && (
                <button
                  type="button"
                  className="enlace peligro"
                  onClick={() => {
                    if (window.confirm(`¿Eliminar la vista «${actual.nombre}»?`)) void hacer({ accion: "eliminar", id: actual.id }).then(() => hacer({ accion: "aplicar", id: null }, true));
                  }}
                >
                  Eliminar
                </button>
              )}
            </div>
          )}

          <form
            className="fila-vista nueva-vista"
            onSubmit={(e) => {
              e.preventDefault();
              void hacer({ accion: "guardarNueva", nombre }, true).then((ok) => {
                if (ok) {
                  setNombre("");
                  setAbierto(false);
                }
              });
            }}
          >
            <input className="entrada-filtro" aria-label="Nombre de la nueva vista" placeholder="Guardar lo que veo como…" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <button type="submit" className="boton boton-primario" disabled={!nombre.trim()}>
              Guardar
            </button>
          </form>
          {error && <div className="chip chip-aviso">{error}</div>}
        </div>
      )}
    </div>
  );
}
