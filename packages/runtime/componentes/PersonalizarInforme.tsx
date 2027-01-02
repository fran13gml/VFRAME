"use client";
/**
 * «Personalizar» del visor de informes (I5a): columnas, filtros, orden, textos y logo, solo en lo que el desarrollador
 * abrió. Guardar deja la versión del usuario (el servidor la limpia) y vuelve a cargar; «Restablecer» la borra.
 * Quien tenga permiso la comparte con unos roles o con todos.
 */
import { useState, useTransition } from "react";
import type { PreferenciasInforme } from "@velneo-builder/modelo";
import type { PanelPersonalizar } from "@/lib/informes-personalizar";
import { compartirPersonalizacionInforme, guardarPersonalizacionInforme } from "@/app/vf-informe/acciones";

const OPS = [
  ["eq", "es"],
  ["ne", "no es"],
  ["contains", "contiene"],
  ["gt", "mayor que"],
  ["gte", "desde"],
  ["lt", "menor que"],
  ["lte", "hasta"],
] as const;

export function PersonalizarInforme(p: { panel: PanelPersonalizar }) {
  const { panel } = p;
  const pr = panel.preferencias;
  const [abierto, setAbierto] = useState(false);
  const [ocultas, setOcultas] = useState<string[]>(pr?.ocultas ?? []);
  const [orden, setOrden] = useState<string[]>(() => {
    const pos = new Map((pr?.orden ?? []).map((v, i) => [v, i]));
    return panel.columnas.map((c) => c.valor).sort((a, b) => (pos.get(a) ?? 1e6) - (pos.get(b) ?? 1e6));
  });
  const [filtros, setFiltros] = useState<NonNullable<PreferenciasInforme["filtros"]>>(pr?.filtros ?? []);
  const [ordenarPor, setOrdenarPor] = useState(pr?.ordenarPor ?? null);
  const [textos, setTextos] = useState<Record<string, string>>(pr?.textos ?? {});
  const [sinLogo, setSinLogo] = useState(!!pr?.sinLogo);
  const [roles, setRoles] = useState<string[]>(panel.compartida?.roles ?? []);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  const titulo = (v: string) => panel.columnas.find((c) => c.valor === v)?.titulo ?? v;

  const recargar = () => window.location.reload();
  const hacer = (f: () => Promise<{ ok: boolean; mensaje?: string }>, luego: () => void = recargar) =>
    empezar(async () => {
      const r = await f();
      if (r.ok) luego();
      else setMensaje(r.mensaje ?? "No se pudo guardar");
    });
  const preferencias = (): PreferenciasInforme => ({
    version: 1,
    ...(ocultas.length ? { ocultas } : {}),
    ...(panel.columnas.length ? { orden } : {}),
    ...(filtros.length ? { filtros } : {}),
    ...(ordenarPor ? { ordenarPor } : {}),
    ...(Object.keys(textos).length ? { textos } : {}),
    ...(sinLogo ? { sinLogo } : {}),
  });
  const mover = (i: number, d: -1 | 1) => setOrden((o) => {
    const n = [...o];
    const j = i + d;
    if (j < 0 || j >= n.length) return o;
    [n[i], n[j]] = [n[j]!, n[i]!];
    return n;
  });

  const estado = panel.origen === "propia" ? "Estás viendo tu versión de este informe." : panel.origen === "compartida" ? `Versión compartida por ${panel.compartida?.autor ?? "otra persona"}.` : "Versión original del informe.";
  return (
    <>
      <button type="button" className="boton" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>
        Personalizar
      </button>
      {abierto && (
        <section className="vf-personalizar" aria-label="Personalizar el informe">
          <p className="vf-personalizar-estado">{estado} Tus cambios solo los ves tú; el informe original no cambia.</p>
          {panel.columnas.length > 0 && (
            <fieldset>
              <legend>Columnas</legend>
              <ol className="vf-personalizar-columnas">
                {orden.map((v, i) => (
                  <li key={v}>
                    <label>
                      <input type="checkbox" checked={!ocultas.includes(v)} disabled={!ocultas.includes(v) && ocultas.length >= orden.length - 1} onChange={(e) => setOcultas((o) => (e.target.checked ? o.filter((x) => x !== v) : [...o, v]))} /> Ver {titulo(v)}
                    </label>
                    <button type="button" className="boton-texto" aria-label={`Subir ${titulo(v)}`} disabled={i === 0} onClick={() => mover(i, -1)}>
                      ↑
                    </button>
                    <button type="button" className="boton-texto" aria-label={`Bajar ${titulo(v)}`} disabled={i === orden.length - 1} onClick={() => mover(i, 1)}>
                      ↓
                    </button>
                  </li>
                ))}
              </ol>
            </fieldset>
          )}
          {panel.filtros.length > 0 && (
            <fieldset>
              <legend>Filtros</legend>
              {filtros.map((f, i) => (
                <div key={i} className="vf-personalizar-filtro">
                  <select className="entrada" aria-label={`Campo del filtro ${i + 1}`} value={f.campo} onChange={(e) => setFiltros((fs) => fs.map((x, j) => (j === i ? { ...x, campo: e.target.value } : x)))}>
                    {panel.filtros.map((c) => (
                      <option key={c.campo} value={c.campo}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                  <select className="entrada" aria-label={`Condición del filtro ${i + 1}`} value={f.op} onChange={(e) => setFiltros((fs) => fs.map((x, j) => (j === i ? { ...x, op: e.target.value as typeof f.op } : x)))}>
                    {OPS.map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input className="entrada" aria-label={`Valor del filtro ${i + 1}`} type={panel.filtros.find((c) => c.campo === f.campo)?.tipo === "fecha" ? "date" : "text"} value={f.valor} onChange={(e) => setFiltros((fs) => fs.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))} />
                  <button type="button" className="boton-texto" onClick={() => setFiltros((fs) => fs.filter((_, j) => j !== i))}>
                    Quitar el filtro {i + 1}
                  </button>
                </div>
              ))}
              {filtros.length < 10 && (
                <button type="button" className="boton" onClick={() => setFiltros((fs) => [...fs, { campo: panel.filtros[0]!.campo, op: "eq", valor: "" }])}>
                  Añadir filtro
                </button>
              )}
            </fieldset>
          )}
          {panel.orden.length > 0 && (
            <fieldset>
              <legend>Orden</legend>
              <select className="entrada" aria-label="Ordenar por" value={ordenarPor?.campo ?? ""} onChange={(e) => setOrdenarPor(e.target.value ? { campo: e.target.value, desc: ordenarPor?.desc ?? false } : null)}>
                <option value="">Como está</option>
                {panel.orden.map((c) => (
                  <option key={c.campo} value={c.campo}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {ordenarPor && (
                <label>
                  <input type="checkbox" checked={ordenarPor.desc} onChange={(e) => setOrdenarPor({ ...ordenarPor, desc: e.target.checked })} /> De mayor a menor
                </label>
              )}
            </fieldset>
          )}
          {(panel.textos.length > 0 || panel.logo) && (
            <fieldset>
              <legend>Textos y logo</legend>
              {panel.textos.map((t) => (
                <label key={t.id} className="vf-personalizar-texto">
                  Texto «{t.texto}»
                  <input className="entrada" value={textos[t.id] ?? ""} placeholder={t.texto} onChange={(e) => setTextos((x) => (e.target.value ? { ...x, [t.id]: e.target.value } : Object.fromEntries(Object.entries(x).filter(([k]) => k !== t.id))))} />
                </label>
              ))}
              {panel.logo && (
                <label>
                  <input type="checkbox" checked={sinLogo} onChange={(e) => setSinLogo(e.target.checked)} /> Quitar el logo
                </label>
              )}
            </fieldset>
          )}
          <div className="vf-personalizar-botones">
            <button type="button" className="boton boton-primario" disabled={pendiente} onClick={() => hacer(() => guardarPersonalizacionInforme(panel.id, preferencias()))}>
              Guardar y ver
            </button>
            {panel.origen === "propia" && (
              <button type="button" className="boton" disabled={pendiente} onClick={() => hacer(() => guardarPersonalizacionInforme(panel.id, null))}>
                Restablecer
              </button>
            )}
          </div>
          {panel.puedeCompartir && (
            <fieldset>
              <legend>Compartir tu versión</legend>
              <label>
                <input type="checkbox" checked={roles.includes("*")} onChange={(e) => setRoles(e.target.checked ? ["*"] : [])} /> Con todos (toda la empresa)
              </label>
              {!roles.includes("*") &&
                panel.roles.map((r) => (
                  <label key={r.id}>
                    <input type="checkbox" checked={roles.includes(r.id)} onChange={(e) => setRoles((x) => (e.target.checked ? [...x, r.id] : x.filter((y) => y !== r.id)))} /> Con el rol {r.nombre}
                  </label>
                ))}
              <div className="vf-personalizar-botones">
                <button type="button" className="boton" disabled={pendiente || !roles.length || panel.origen !== "propia"} onClick={() => hacer(() => compartirPersonalizacionInforme(panel.id, roles), () => setMensaje("Compartida: la verán los roles elegidos que no tengan su propia versión."))}>
                  Compartir
                </button>
                <button type="button" className="boton-texto" disabled={pendiente} onClick={() => hacer(() => compartirPersonalizacionInforme(panel.id, []), () => setMensaje("Ya no la compartes."))}>
                  Dejar de compartir
                </button>
              </div>
              {panel.origen !== "propia" && <p className="vf-personalizar-estado">Guarda primero tu versión: es la que se comparte.</p>}
            </fieldset>
          )}
          {mensaje && (
            <p role="status" className="vf-personalizar-estado">
              {mensaje}
            </p>
          )}
        </section>
      )}
    </>
  );
}
