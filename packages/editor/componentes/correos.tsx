"use client";
/**
 * «Correos» (COMUNICACIONES-APPS.md): las plantillas de los correos de la app, con vista previa con datos de
 * muestra. Velneo (un trigger con FWK_CORREO) o la web («Enviar correo») escriben en la bandeja de salida; el
 * cartero del servidor del cliente las envía por SU servidor de correo (el del .env). Aquí solo hay estructura.
 */
import { useEffect, useMemo, useState } from "react";
import { Mail, Plus, Trash2 } from "lucide-react";
import { componerCorreo, datosDePlantilla, muestraCorreo, PlantillaCorreo, TABLA_COLA_CORREO, validarCorreos, type CorreosApp } from "@velneo-builder/modelo";
import { useEditor } from "./estado";

/** Texto que guarda al salir del campo (un cambio entero para Ctrl+Z). */
function Campo(p: { etiqueta: string; valor: string; filas?: number; placeholder?: string; ayuda?: string; alCambiar: (t: string) => void }) {
  const [v, setV] = useState(p.valor);
  useEffect(() => setV(p.valor), [p.valor]);
  const comun = { className: "entrada", value: v, placeholder: p.placeholder, "aria-label": p.etiqueta, onChange: (e: { target: { value: string } }) => setV(e.target.value), onBlur: () => v !== p.valor && p.alCambiar(v) };
  return (
    <label className="correo-campo">
      <span>{p.etiqueta}</span>
      {p.filas ? <textarea rows={p.filas} {...comun} /> : <input {...comun} />}
      {p.ayuda && <small className="prop-ayuda">{p.ayuda}</small>}
    </label>
  );
}

const idDe = (nombre: string, usados: Set<string>) => {
  const base =
    nombre
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ""))
      .replace(/^[^a-z]+/, "") || "correo";
  let id = base;
  for (let n = 2; usados.has(id); n++) id = `${base}${n}`;
  return id;
};

export function VistaCorreos() {
  const ed = useEditor();
  const correos = ed.app.app.correos as CorreosApp | undefined;
  const plantillas = Object.entries(correos?.plantillas ?? {});
  const informes = (ed.app.app.informes ?? {}) as Record<string, { nombre?: string; parametros?: Record<string, unknown> }>;
  const tablas = ed.esquema?.tablas ?? [];
  const [abierta, setAbierta] = useState<string | null>(plantillas[0]?.[0] ?? null);
  const [nueva, setNueva] = useState("");
  const poner = (ruta: string[], valor: unknown, que: string) => ed.hacer({ op: "cambiarApp", ruta: ["correos", ...ruta], valor }, que);
  const problemas = useMemo(() => validarCorreos(correos, ed.esquema, ed.app.app.roles.map((r) => r.id), ed.app.app.informes as Record<string, unknown> | undefined), [correos, ed.esquema, ed.app.app.roles, ed.app.app.informes]);

  const crear = () => {
    const nombre = nueva.trim() || "Correo nuevo";
    const id = idDe(nombre, new Set(plantillas.map(([k]) => k)));
    const pl = { nombre, asunto: nombre, cuerpo: "Hola,\n\nEscribe aquí el correo. Usa {{ #CAMPO }} para los datos del registro y {{ datos.x }} para lo que mande Velneo." };
    if (!correos) ed.hacer({ op: "cambiarApp", ruta: ["correos"], valor: { plantillas: { [id]: pl } } }, `Plantilla de correo nueva (${id})`);
    else poner(["plantillas", id], pl, `Plantilla de correo nueva (${id})`);
    setNueva("");
    setAbierta(id);
  };

  return (
    <section className="vista-correos" aria-label="Correos">
      <div className="vista-documentacion-barra">
        <h2>
          <Mail size={15} /> Correos de la app
        </h2>
      </div>
      <div className="vista-correos-cuerpo">
        <p className="prop-ayuda">
          Velneo (un trigger o un proceso con <code>FWK_CORREO</code>) o la web («Enviar correo») ponen el correo en la bandeja de salida <code>{correos?.tabla ?? TABLA_COLA_CORREO}</code>. El servidor de la app lo envía por el servidor de correo del cliente (su <code>.env</code>: <code>CORREO_MODO</code>, <code>CORREO_SMTP_HOST</code>, <code>CORREO_DE</code>…), con reintentos. Nada pasa por Velella.
        </p>
        {correos && (
          <div className="correo-ajustes" role="group" aria-label="Ajustes de los correos">
            <label className="correo-campo">
              <span>Rol con el que trabaja el envío</span>
              <select className="entrada" aria-label="Rol con el que trabaja el envío" value={correos.rol ?? ""} onChange={(e) => poner(["rol"], e.target.value || undefined, "Rol de los correos")}>
                <option value="">{ed.app.app.roles[0]?.nombre ?? "El primero"} (el primero)</option>
                {ed.app.app.roles.slice(1).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
              <small className="prop-ayuda">Su clave lee la bandeja, los registros y hace los informes adjuntos.</small>
            </label>
            <Campo etiqueta="Nombre del remitente" valor={correos.remitente ?? ""} placeholder={ed.app.app.nombre} alCambiar={(t) => poner(["remitente"], t.trim() || undefined, "Remitente de los correos")} />
            <label className="correo-campo">
              <span>Como mucho, por minuto</span>
              <input className="entrada" type="number" min={1} max={600} aria-label="Correos por minuto" defaultValue={correos.porMinuto ?? 30} onBlur={(e) => Number(e.target.value) !== correos.porMinuto && poner(["porMinuto"], Math.max(1, Math.min(600, Number(e.target.value) || 30)), "Correos por minuto")} />
            </label>
          </div>
        )}
        {problemas.length > 0 && (
          <ul className="correo-problemas" aria-label="Problemas de los correos">
            {problemas.map((p, i) => (
              <li key={i} className={p.nivel === "error" ? "pub-error" : ""}>
                {p.donde.replace("app.json › correos › ", "").replace("app.json › correos", "ajustes")}: {p.mensaje}
              </li>
            ))}
          </ul>
        )}
        {plantillas.map(([id, pl]) => (
          <details key={id} className="guia correo-plantilla" data-plantilla={id} open={abierta === id} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && setAbierta(id)}>
            <summary>
              {pl.nombre} <code>{id}</code>
              {pl.tabla && <span className="proyecto-cuenta">{pl.tabla}</span>}
              {pl.adjunto && <span className="proyecto-cuenta">PDF</span>}
            </summary>
            {abierta === id && (
              <EditorPlantilla
                id={id}
                pl={pl}
                tablas={tablas.map((t) => ({ id: t.id, nombre: t.nombre ?? t.id }))}
                informes={informes}
                alCambiar={(x, que) => poner(["plantillas", id], x, `${que} (${id})`)}
              />
            )}
          </details>
        ))}
        <div className="ayuda-fila">
          <input className="entrada" aria-label="Nombre de la plantilla nueva" placeholder="Nombre: «Pedido recibido»" value={nueva} onChange={(e) => setNueva(e.target.value)} />
          <button type="button" className="boton" onClick={crear}>
            <Plus size={13} /> Plantilla nueva
          </button>
        </div>
      </div>
    </section>
  );
}

function EditorPlantilla(p: { id: string; pl: PlantillaCorreo; tablas: { id: string; nombre: string }[]; informes: Record<string, { nombre?: string; parametros?: Record<string, unknown> }>; alCambiar: (x: PlantillaCorreo | undefined, que: string) => void }) {
  const ed = useEditor();
  const { pl, id } = p;
  const cambiar = (c: Partial<PlantillaCorreo>, que: string) => {
    const n = { ...pl, ...c } as Record<string, unknown>;
    for (const k of Object.keys(n)) if (n[k] === undefined || n[k] === "") delete n[k];
    p.alCambiar(n as PlantillaCorreo, que);
  };
  const adj = pl.adjunto;
  const parametrosInforme = adj ? Object.keys(p.informes[adj.informe]?.parametros ?? {}) : [];
  // Vista previa: datos de muestra del esquema (nunca de Velneo); un error de la plantilla se enseña tal cual.
  const previa = useMemo(() => {
    const r = PlantillaCorreo.safeParse(pl);
    if (!r.success) return { error: r.error.issues[0]?.message ?? "Plantilla incompleta" };
    try {
      const m = muestraCorreo(r.data, ed.esquema);
      const c = componerCorreo(r.data, { ...m, zonaHoraria: ed.app.app.zonaHoraria }, { remitente: ed.app.app.correos?.remitente ?? ed.app.app.nombre });
      return { correo: c };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [pl, ed.esquema, ed.app.app]);
  const datos = datosDePlantilla(pl);
  return (
    <div className="correo-editor">
      <div className="correo-columna">
        <Campo etiqueta="Nombre" valor={pl.nombre} alCambiar={(t) => t.trim() && cambiar({ nombre: t.trim() }, "Nombre de la plantilla")} />
        <label className="correo-campo">
          <span>Tabla del registro</span>
          <select className="entrada" aria-label="Tabla del registro" value={pl.tabla ?? ""} onChange={(e) => cambiar({ tabla: e.target.value || undefined }, "Tabla de la plantilla")}>
            <option value="">(sin registro: solo datos.X)</option>
            {p.tablas.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre} ({t.id})
              </option>
            ))}
          </select>
          <small className="prop-ayuda">La de TABLA y CLAVE en la bandeja: de ella salen los {"{{ #CAMPO }}"} (también #CLT.NAME).</small>
        </label>
        <Campo etiqueta="Asunto" valor={pl.asunto} placeholder="Pedido {{ #NUM }} recibido" alCambiar={(t) => t.trim() && cambiar({ asunto: t }, "Asunto")} />
        <Campo
          etiqueta="Cuerpo"
          valor={pl.cuerpo}
          filas={10}
          ayuda="Párrafos; listas con «- »; títulos con «## »; **negrita**. Datos con {{ fórmula }} y formato al final: {{ #TOTAL | moneda }}, {{ #FEC | fecha }}, {{ #CANT | numero:2 }}."
          alCambiar={(t) => t.trim() && cambiar({ cuerpo: t }, "Cuerpo")}
        />
        <Campo etiqueta="Responder a" valor={pl.responderA ?? ""} placeholder="{{ #COMERCIAL.EMAIL }}" alCambiar={(t) => cambiar({ responderA: t.trim() || undefined }, "Responder a")} />
        <label className="correo-campo">
          <span>Informe adjunto (PDF)</span>
          <select
            className="entrada"
            aria-label="Informe adjunto"
            value={adj?.informe ?? ""}
            onChange={(e) => cambiar({ adjunto: e.target.value ? { informe: e.target.value, parametros: {}, siFalla: "error" } : undefined }, "Informe adjunto")}
          >
            <option value="">(ninguno)</option>
            {Object.entries(p.informes).map(([k, x]) => (
              <option key={k} value={k}>
                {x.nombre ?? k}
              </option>
            ))}
          </select>
          {adj && <small className="prop-ayuda">Lo hace el impresor del servidor con la clave del rol de los correos.</small>}
        </label>
        {adj && (
          <>
            {parametrosInforme.map((k) => (
              <Campo key={k} etiqueta={`Parámetro ${k}`} valor={adj.parametros[k] ?? ""} placeholder="#ID" alCambiar={(t) => cambiar({ adjunto: { ...adj, parametros: Object.fromEntries(Object.entries({ ...adj.parametros, [k]: t.trim() }).filter(([, v]) => v)) } }, `Parámetro ${k} del adjunto`)} />
            ))}
            <Campo etiqueta="Nombre del PDF" valor={adj.nombre ?? ""} placeholder="Pedido {{ #NUM }}" alCambiar={(t) => cambiar({ adjunto: { ...adj, nombre: t.trim() || undefined } as NonNullable<PlantillaCorreo["adjunto"]> }, "Nombre del adjunto")} />
            <label className="correo-campo correo-fila">
              <input type="checkbox" checked={adj.siFalla === "sinAdjunto"} onChange={(e) => cambiar({ adjunto: { ...adj, siFalla: e.target.checked ? "sinAdjunto" : "error" } }, "Si falla el informe")} />
              <span>Si el informe falla, enviarlo sin adjunto (si no, el correo queda en error)</span>
            </label>
          </>
        )}
        {datos.length > 0 && (
          <p className="prop-ayuda">
            Usa {datos.map((d) => <code key={d}>datos.{d} </code>)}: en Velneo van en DATOS como JSON (<code>{`{"${datos[0]}": …}`}</code>); en «Enviar correo», en «Datos».
          </p>
        )}
        <button type="button" className="boton-texto" onClick={() => p.alCambiar(undefined, "Quitar la plantilla")} aria-label={`Quitar la plantilla ${id}`}>
          <Trash2 size={12} /> Quitar la plantilla
        </button>
      </div>
      <div className="correo-previa" role="region" aria-label={`Vista previa de ${id}`}>
        <div className="correo-previa-cabecera">
          <span>Vista previa con datos de muestra</span>
        </div>
        {"error" in previa ? (
          <p className="aviso aviso-error" role="alert">
            {previa.error}
          </p>
        ) : (
          <>
            <p className="correo-asunto">
              <strong>Asunto:</strong> {previa.correo.asunto}
            </p>
            {previa.correo.adjunto && <p className="prop-ayuda">📎 {previa.correo.adjunto.nombre}</p>}
            <iframe title={`Correo ${id}`} className="correo-marco" sandbox="" srcDoc={previa.correo.html} />
          </>
        )}
      </div>
    </div>
  );
}
