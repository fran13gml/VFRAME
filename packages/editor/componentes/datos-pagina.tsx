"use client";
/**
 * «Datos de la página» (AUDITORIA-PROPUESTAS §8): lo que la página pide a Velneo, para el rol elegido. Sale del mismo
 * cálculo que usa el runtime para pedir (modelo › planDeDatos), así que lo que se ve es lo que se pide.
 */
import { planDeDatos, type LlamadaPlan } from "@velneo-builder/modelo";
import { AlertTriangle, Database, Info, Lock, Search, Sigma, SquareStack } from "lucide-react";
import { useMemo, useState } from "react";
import { useEditor } from "./estado";

const TIPOS: Record<LlamadaPlan["tipo"], { texto: string; icono: typeof Database }> = {
  lista: { texto: "Lista", icono: Database },
  busqueda: { texto: "Búsqueda", icono: Search },
  registro: { texto: "Registro", icono: SquareStack },
  completa: { texto: "Entera", icono: Sigma },
};

const valorTexto = (v: unknown) => (v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v));

export function DatosPagina() {
  const { app, pagina, esquema, seleccionar } = useEditor();
  const roles = app.app.roles;
  const [rol, setRol] = useState(roles[0]?.id ?? "");
  const plan = useMemo(() => (pagina && rol ? planDeDatos(app.app, pagina, esquema, rol) : null), [app.app, pagina, esquema, rol]);
  if (!pagina || !plan) return <section className="dp-pagina vacio">Elige una página para ver qué pide a Velneo.</section>;

  const alAbrir = plan.llamadas.filter((l) => l.tipo !== "completa" && l.estado !== "noSePide");
  const aparte = plan.llamadas.filter((l) => l.tipo === "completa" && l.estado !== "noSePide");
  const no = plan.llamadas.filter((l) => l.estado === "noSePide");
  const avisos = plan.avisos.filter((a) => a.nivel === "aviso");
  const infos = plan.avisos.filter((a) => a.nivel === "info");

  const ir = (id: string) => id !== "(manejadores)" && seleccionar({ tipo: "nodo", pagina: pagina.id, nodo: id });
  const tabla = (filas: LlamadaPlan[]) => (
    <table className="dp-tabla">
      <thead>
        <tr>
          <th>Fuente</th>
          <th>Tabla</th>
          <th>Campos</th>
          <th>Filtros</th>
          <th>Orden</th>
          <th>Filas</th>
          <th>La usan</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((l, i) => {
          const T = TIPOS[l.tipo];
          return (
            <tr key={`${l.fuente}-${l.tipo}-${i}`} data-fuente={l.fuente} data-tipo={l.tipo} className={`dp-${l.estado}`}>
              <td>
                <span className="dp-fuente">
                  <T.icono size={13} aria-hidden /> {l.fuente}
                </span>
                <span className="chip-mini">{T.texto}</span>
                {l.motivo && <div className="prop-ayuda">{l.motivo}</div>}
              </td>
              <td>
                <code>{l.tabla ?? "—"}</code>
                {l.busqueda && <div className="prop-ayuda">búsqueda {l.busqueda}</div>}
              </td>
              <td className="dp-campos">
                {l.campos.length ? l.campos.map((c) => <code key={c}>{c}</code>) : <span className="prop-ayuda">todos</span>}
                {l.camposAMano && <div className="prop-ayuda">elegidos a mano</div>}
              </td>
              <td className="dp-filtros">
                {l.filtros.map((f, k) => (
                  <span key={k} className={`dp-filtro filtro-${f.origen}`} title={f.origen === "regla" ? "Obligatorio: regla de datos de la app (no se puede quitar)" : f.origen === "clave" ? "El registro que se lee" : "Filtro de la fuente"}>
                    {f.origen === "regla" && <Lock size={11} aria-label="Regla de datos" />}
                    {f.campo} {f.op} {valorTexto(f.valor)}
                  </span>
                ))}
                {!l.filtros.length && <span className="prop-ayuda">sin filtros</span>}
              </td>
              <td>{l.orden.length ? l.orden.join(", ") : <span className="prop-ayuda">índice</span>}</td>
              <td>{l.tamano === null ? "1" : l.tipo === "completa" ? `hasta ${l.tamano.toLocaleString("es-ES")}` : l.tamano}</td>
              <td className="dp-usos">
                {l.usadaPor.map((id) => (
                  <button key={id} type="button" className="enlace-mini" onClick={() => ir(id)} disabled={id === "(manejadores)"}>
                    {id}
                  </button>
                ))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <section className="dp-pagina" aria-label="Datos de la página">
      <div className="vista-barra dp-barra">
        <label className="dp-rol">
          Rol
          <select value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Rol">
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </label>
        <span className="dp-resumen">
          {alAbrir.length} {alAbrir.length === 1 ? "llamada" : "llamadas"} a Velneo al abrir (a la vez)
          {aparte.length > 0 && ` · ${aparte.length} ${aparte.length === 1 ? "lectura entera" : "lecturas enteras"} aparte`}
          {no.length > 0 && ` · ${no.length} sin pedir`}
        </span>
      </div>
      <div className="dp-cuerpo">
        {(avisos.length > 0 || infos.length > 0) && (
          <ul className="dp-avisos">
            {avisos.map((a, i) => (
              <li key={`a${i}`} className="aviso-aviso">
                <AlertTriangle size={13} /> {a.texto}
              </li>
            ))}
            {infos.map((a, i) => (
              <li key={`i${i}`} className="aviso-info">
                <Info size={13} /> {a.texto}
              </li>
            ))}
          </ul>
        )}
        {alAbrir.length > 0 && (
          <>
            <h3 className="arbol-subtitulo">Al abrir la página</h3>
            {tabla(alAbrir)}
          </>
        )}
        {aparte.length > 0 && (
          <>
            <h3 className="arbol-subtitulo">Llegan aparte: indicadores y gráficos (una lectura por fuente, la página no los espera)</h3>
            {tabla(aparte)}
          </>
        )}
        {no.length > 0 && (
          <>
            <h3 className="arbol-subtitulo">No se piden para este rol (o hasta abrirlas)</h3>
            {tabla(no)}
          </>
        )}
        {!plan.llamadas.length && <div className="prop-ayuda">Esta página no pide nada a Velneo.</div>}
        <p className="prop-ayuda dp-nota">
          Los combos, las líneas y las imágenes piden lo suyo al pintarse; los filtros del usuario y de los paneles se suman a estos. Las lecturas iguales se hacen una sola vez por petición.
        </p>
      </div>
    </section>
  );
}
