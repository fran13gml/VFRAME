"use client";
/**
 * Pestaña «Lógica de negocio» (CONTEXTOS-DATOS.md §10).
 * - «Lo que hace Velneo»: triggers y actualizaciones de cada tabla (inspector), de solo lectura.
 * - «Lo que tiene que saber Velella»: reglas del desarrollador en frases, con su ámbito y, si se entiende, su efecto
 *   (lo aplica Velella al generar y lo comprueba la revisión). Lo que hay que hacer cumplir va a Velneo, no a la web.
 * Todo es app.json › logica (cambiarApp): se deshace con Ctrl+Z.
 */
import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { cumplimientoRegla, proponerEfecto, resumenLogica, ReglaLogica, type EfectoLogica } from "@velneo-builder/modelo";
import { useEditor } from "./estado";

const TIPOS: Record<EfectoLogica["tipo"], string> = {
  camposImportan: "Estos campos importan",
  camposSobran: "Estos campos sobran",
  campoObligatorio: "Campo obligatorio",
  valorInicial: "Valor inicial",
  cargaInicial: "Carga inicial de las listas",
  componente: "Lleva un componente",
  accionPrincipal: "Acción principal",
  requiereVelneo: "Se hace cumplir en Velneo",
};

export function VistaLogica() {
  const ed = useEditor();
  const { app, esquema, hacer } = ed;
  const reglas = useMemo(
    () =>
      ((app.app.logica ?? []) as unknown[]).map((v) => {
        const r = ReglaLogica.safeParse(v);
        return r.success ? r.data : (v as ReglaLogica);
      }),
    [app.app.logica],
  );
  const cambiar = (l: ReglaLogica[], que: string) => hacer({ op: "cambiarApp", ruta: ["logica"], valor: l }, `Lógica: ${que}`);
  const [texto, setTexto] = useState("");
  const [ambito, setAmbito] = useState("");
  const tablas = esquema?.tablas ?? [];
  const contextos = Object.entries(app.app.contextos ?? {});
  const tablaDe = (a: string) => (a.startsWith("t:") ? a.slice(2) : a.startsWith("c:") ? app.app.contextos?.[a.slice(2)]?.tabla : undefined);
  const propuesta = texto.trim() ? proponerEfecto(texto, tablas.find((t) => t.id === tablaDe(ambito))) : undefined;

  const anadir = () => {
    const base = texto
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^[^a-z]+/, "")
      .slice(0, 30)
      .replace(/_+$/, "") || "regla";
    let id = base;
    for (let i = 2; reglas.some((r) => r.id === id); i++) id = `${base}_${i}`;
    const r: ReglaLogica = {
      id,
      texto: texto.trim(),
      ambito: ambito.startsWith("t:") ? { tabla: ambito.slice(2) } : ambito.startsWith("c:") ? { contexto: ambito.slice(2) } : {},
      ...(propuesta ? { efecto: propuesta } : {}),
      activa: true,
      origen: { tipo: "manual" },
    };
    cambiar([...reglas, r], `nueva regla`);
    setTexto("");
  };

  const conLogica = tablas.filter((t) => resumenLogica(esquema, t));
  return (
    <section className="vista-logica" aria-label="Lógica de negocio">
      <div className="logica-columna">
        <h3>Lo que tiene que saber Velella</h3>
        <p className="prop-ayuda">Cómo funciona tu negocio, en frases. Velella las tiene en cuenta cada vez que genera o revisa una página (y la IA también). Lo que hay que hacer cumplir de verdad se hace en Velneo: Velella te deja la tarea.</p>
        <div className="logica-nueva">
          <input className="entrada" aria-label="Nueva regla" placeholder="p. ej. Toda entrega de EPI lleva la firma del empleado" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === "Enter" && texto.trim() && anadir()} />
          <select className="entrada" aria-label="Ámbito de la nueva regla" value={ambito} onChange={(e) => setAmbito(e.target.value)}>
            <option value="">Toda la app</option>
            <optgroup label="Contextos">
              {contextos.map(([id, c]) => (
                <option key={id} value={`c:${id}`}>
                  {c.nombre}
                </option>
              ))}
            </optgroup>
            <optgroup label="Tablas">
              {tablas.map((t) => (
                <option key={t.id} value={`t:${t.id}`}>
                  {t.nombre ? `${t.nombre} (${t.id})` : t.id}
                </option>
              ))}
            </optgroup>
          </select>
          <button type="button" className="boton" disabled={!texto.trim()} onClick={anadir}>
            <Plus size={13} /> Añadir
          </button>
        </div>
        {texto.trim() && <p className="prop-ayuda">{propuesta ? `Velella entiende: ${TIPOS[propuesta.tipo]}${describir(propuesta)}` : "Velella no le saca un efecto: quedará como texto (lo lee la IA)."}</p>}
        <ul className="logica-reglas">
          {reglas.map((r, i) => {
            const cumple = cumplimientoRegla(r, app.app, app.paginas);
            const problemas = ed.problemas.filter((x) => x.donde === `app.json › logica › ${r.id}`);
            const amb = r.ambito.contexto ? (app.app.contextos?.[r.ambito.contexto]?.nombre ?? r.ambito.contexto) : (r.ambito.tabla ?? "Toda la app");
            return (
              <li key={r.id} className={`logica-regla ${r.activa === false ? "inactiva" : ""}`} data-regla={r.id}>
                <div className="lista-fila">
                  <input type="checkbox" aria-label={`Regla activa: ${r.texto}`} checked={r.activa !== false} onChange={(e) => cambiar(reglas.map((x, j) => (j === i ? { ...x, activa: e.target.checked } : x)), "activar")} />
                  <input className="entrada" aria-label={`Texto de la regla ${r.id}`} defaultValue={r.texto} onBlur={(e) => e.target.value.trim() && e.target.value !== r.texto && cambiar(reglas.map((x, j) => (j === i ? { ...x, texto: e.target.value.trim() } : x)), "texto")} />
                  <span className="chip">{amb}</span>
                  <button type="button" className="boton-icono" aria-label={`Borrar la regla ${r.id}`} onClick={() => cambiar(reglas.filter((_, j) => j !== i), "borrar")}>
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="lista-fila">
                  <select
                    className="entrada"
                    aria-label={`Efecto de la regla ${r.id}`}
                    value={r.efecto?.tipo ?? ""}
                    onChange={(e) => {
                      const t = tablas.find((x) => x.id === (r.ambito.tabla ?? app.app.contextos?.[r.ambito.contexto ?? ""]?.tabla));
                      const v = e.target.value as EfectoLogica["tipo"] | "";
                      const propio = proponerEfecto(r.texto, t);
                      const efecto: EfectoLogica | undefined = !v ? undefined : propio?.tipo === v ? propio : efectoVacio(v, r.texto);
                      cambiar(reglas.map((x, j) => (j === i ? (efecto ? { ...x, efecto } : (({ efecto: _e, ...resto }) => resto)(x)) : x)) as ReglaLogica[], "efecto");
                    }}
                  >
                    <option value="">Solo texto (lo lee la IA)</option>
                    {Object.entries(TIPOS).map(([k, n]) => (
                      <option key={k} value={k}>
                        {n}
                      </option>
                    ))}
                  </select>
                  {r.efecto && "campos" in r.efecto && (
                    <input
                      className="entrada"
                      aria-label={`Campos de la regla ${r.id}`}
                      defaultValue={r.efecto.campos.join(", ")}
                      key={r.efecto.campos.join(",")}
                      onBlur={(e) => {
                        const campos = e.target.value.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
                        if (campos.length) cambiar(reglas.map((x, j) => (j === i ? { ...x, efecto: { ...(x.efecto as EfectoLogica & { campos: string[] }), campos } } : x)) as ReglaLogica[], "campos");
                      }}
                    />
                  )}
                  {r.efecto && "campo" in r.efecto && (
                    <input className="entrada" aria-label={`Campo de la regla ${r.id}`} defaultValue={r.efecto.campo} key={r.efecto.campo} onBlur={(e) => e.target.value.trim() && cambiar(reglas.map((x, j) => (j === i ? { ...x, efecto: { ...(x.efecto as EfectoLogica & { campo: string }), campo: e.target.value.trim().toUpperCase() } } : x)) as ReglaLogica[], "campo")} />
                  )}
                </div>
                {problemas.map((x, k) => (
                  <p key={k} className={`prop-ayuda ${x.nivel}`}>
                    {x.mensaje}
                  </p>
                ))}
                {cumple.length > 0 && (
                  <ul className="logica-cumple">
                    {cumple.map((x, k) => (
                      <li key={k} className={x.cumple ? "ok" : "no"}>
                        {x.cumple ? "✓" : "✗"} {app.paginas.find((p) => p.id === x.pagina)?.titulo ?? x.pagina}: {x.detalle}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
          {!reglas.length && <li className="prop-ayuda">Aún no hay reglas. Escribe la primera arriba.</li>}
        </ul>
      </div>
      <div className="logica-columna">
        <h3>Lo que hace Velneo</h3>
        <p className="prop-ayuda">Triggers y actualizaciones de la solución (inspector): Velneo lo hace solo al grabar. Los campos que escribe se ven en la web pero no se editan.</p>
        {conLogica.length ? (
          conLogica.map((t) => (
            <details key={t.id} className="logica-velneo">
              <summary>
                {t.nombre || t.id} <code>{t.id}</code>
              </summary>
              <pre>{resumenLogica(esquema, t)}</pre>
            </details>
          ))
        ) : (
          <p className="prop-ayuda">El esquema no trae triggers ni actualizaciones (hace falta el inspector 1.1 o posterior).</p>
        )}
      </div>
    </section>
  );
}

function describir(e: EfectoLogica): string {
  if ("campos" in e && Array.isArray(e.campos)) return `: ${e.campos.join(", ")}`;
  if ("campo" in e) return `: ${e.campo}`;
  if (e.tipo === "componente") return `: ${e.componente}`;
  return "";
}

function efectoVacio(tipo: EfectoLogica["tipo"], texto: string): EfectoLogica | undefined {
  switch (tipo) {
    case "camposImportan":
    case "camposSobran":
      return { tipo, campos: ["ID"] };
    case "campoObligatorio":
      return { tipo, campo: "ID" };
    case "valorInicial":
      return { tipo, campo: "ID", valor: "" };
    case "componente":
      return { tipo, componente: "firma", obligatorio: false };
    case "accionPrincipal":
      return { tipo, texto };
    case "requiereVelneo":
      return { tipo, que: texto };
    case "cargaInicial":
      return undefined;
  }
}
