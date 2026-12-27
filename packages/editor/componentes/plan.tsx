"use client";
/**
 * Vista «Plan» (IA-APP-COMPLETA.md §4): el guion de la app. Personas y tareas, módulos con sus páginas (hechas,
 * pendientes o para la IA), inicios por rol. Se edita a mano; «Generar» crea las listas y fichas pendientes de un
 * módulo sin IA, en un solo paso de deshacer. El estado no se guarda: una página está hecha si existe en la app.
 */
import {
  DISPOSITIVOS,
  estadoPlan,
  generarModulo,
  idDeTitulo,
  idLibre,
  leerPlan,
  NOMBRES_TIPO_PAGINA,
  peticionIAModulo,
  planComoTexto,
  planVacio,
  TIPOS_PAGINA_PLAN,
  TIPOS_SIN_IA,
  type ModuloPlan,
  type PaginaPlan,
  type PlanApp,
  type TipoPaginaPlan,
} from "@velneo-builder/modelo";
import { CheckCircle2, CircleDashed, ClipboardCopy, MessagesSquare, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useEditor } from "./estado";
import { pedirIA } from "./ia";
import { ChatInicioPlan } from "./plan-inicio";
import { BotonRevisar } from "./revision";

const DISPOSITIVO: Record<(typeof DISPOSITIVOS)[number], string> = { oficina: "Oficina", movil: "Móvil", ambos: "Oficina y móvil" };

export function VistaPlan() {
  const ed = useEditor();
  const { app, esquema, hacer, seleccionar } = ed;
  const plan = useMemo(() => leerPlan(app.app), [app.app]);
  const estado = useMemo(() => (plan ? estadoPlan(plan, app.paginas) : []), [plan, app.paginas]);
  const [avisos, setAvisos] = useState<Record<string, string[]>>({});
  const [conChat, setConChat] = useState(false);

  const guardar = (nuevo: PlanApp | null, etiqueta: string) => hacer([{ op: "cambiarApp", ruta: ["plan"], valor: nuevo ?? undefined }], etiqueta);

  if (!plan && conChat) return <ChatInicioPlan alCancelar={() => setConChat(false)} alUsar={(p) => (guardar(p, "Empezar el plan"), setConChat(false))} />;
  if (!plan)
    return (
      <section className="plan plan-vacio">
        <h2>Plan de la app</h2>
        <p>El plan es el guion de la app: para quién es, qué hace cada uno, qué módulos tiene y qué páginas lleva cada módulo. Las listas y fichas del plan se generan solas; el resto, con la IA.</p>
        <div className="plan-vacio-botones">
          <button type="button" className="boton-primario" onClick={() => setConChat(true)}>
            <MessagesSquare size={14} /> Empezar con unas preguntas
          </button>
          <button type="button" className="boton-secundario" onClick={() => guardar(planVacio(app.app), "Crear el plan")}>
            <Plus size={14} /> Plan vacío
          </button>
          <BotonRevisar />
        </div>
      </section>
    );

  const total = estado.reduce((n, e) => n + e.paginas.length, 0);
  const hechas = estado.reduce((n, e) => n + e.hechas, 0);
  const cambiarModulo = (id: string, f: (m: ModuloPlan) => ModuloPlan | null, etiqueta: string) =>
    guardar({ ...plan, modulos: plan.modulos.flatMap((m) => (m.id === id ? (f(m) ?? []) : [m])) }, etiqueta);
  const idsPlan = plan.modulos.flatMap((m) => m.paginas.flatMap((p) => [p.id, `ficha_${p.id}`]));
  const paginasParaInicio = [...new Set([...app.paginas.map((p) => p.id), ...plan.modulos.flatMap((m) => m.paginas.map((p) => p.id))])].sort();

  const pedirPagina = (modulo: string, pagina?: string) => {
    const t = peticionIAModulo(plan, app.paginas, modulo, pagina);
    if (t) pedirIA(t);
  };

  const generar = (m: ModuloPlan) => {
    const g = generarModulo(app, esquema, m.id);
    setAvisos((a) => ({ ...a, [m.id]: g.avisos }));
    if (g.operaciones.length) hacer(g.operaciones, `Generar el módulo ${m.titulo}`, g.creadas[0] ? { tipo: "pagina", pagina: g.creadas[0] } : undefined);
  };

  return (
    <section className="plan" aria-label="Plan de la app">
      <header className="plan-barra">
        <h2>Plan de la app</h2>
        <span className="plan-resumen">
          {plan.modulos.length} módulos · {hechas} de {total} páginas hechas
        </span>
        <BotonRevisar />
        <button type="button" className="boton-secundario" onClick={() => void navigator.clipboard.writeText(planComoTexto(plan, app.paginas))} title="Copiar el plan como texto">
          <ClipboardCopy size={14} /> Copiar
        </button>
        <button
          type="button"
          className="boton-secundario"
          onClick={() => {
            const titulo = `Módulo ${plan.modulos.length + 1}`;
            guardar({ ...plan, modulos: [...plan.modulos, { id: idLibre(idDeTitulo(titulo), plan.modulos.map((m) => m.id)), titulo, roles: [], paginas: [] }] }, "Añadir un módulo");
          }}
        >
          <Plus size={14} /> Módulo
        </button>
      </header>

      <div className="plan-cuerpo">
        <section className="plan-bloque">
          <label className="plan-etiqueta" htmlFor="plan-objetivo">
            Objetivo
          </label>
          <TextoAlSalir id="plan-objetivo" valor={plan.objetivo ?? ""} placeholder="Para qué es la app, en una o dos frases" multilinea alCambiar={(v) => guardar({ ...plan, objetivo: v || undefined }, "Objetivo del plan")} />
        </section>

        <section className="plan-bloque">
          <div className="plan-etiqueta">Quién la usa y qué tiene que hacer</div>
          <div className="plan-personas">
            {app.app.roles.map((r) => {
              const p = plan.personas.find((x) => x.rol === r.id) ?? { rol: r.id, tareas: [] };
              const poner = (nueva: typeof p, etiqueta: string) => guardar({ ...plan, personas: [...plan.personas.filter((x) => x.rol !== r.id), nueva] }, etiqueta);
              return (
                <div key={r.id} className="plan-persona" data-rol={r.id}>
                  <strong>{r.nombre}</strong>
                  <select aria-label={`Dispositivo de ${r.nombre}`} value={p.dispositivo ?? ""} onChange={(e) => poner({ ...p, dispositivo: (e.target.value || undefined) as typeof p.dispositivo }, `Dispositivo de ${r.nombre}`)}>
                    <option value="">Dispositivo…</option>
                    {DISPOSITIVOS.map((d) => (
                      <option key={d} value={d}>
                        {DISPOSITIVO[d]}
                      </option>
                    ))}
                  </select>
                  <TextoAlSalir
                    valor={p.tareas.join("\n")}
                    placeholder="Una tarea por línea: «Recepcionar pedidos de compra»…"
                    multilinea
                    etiqueta={`Tareas de ${r.nombre}`}
                    alCambiar={(v) => poner({ ...p, tareas: v.split("\n").map((x) => x.trim()).filter(Boolean) }, `Tareas de ${r.nombre}`)}
                  />
                  <label className="plan-inicio">
                    Inicio:{" "}
                    <select
                      value={plan.inicios?.[r.id] ?? ""}
                      onChange={(e) => {
                        const inicios = { ...(plan.inicios ?? {}) };
                        if (e.target.value) inicios[r.id] = e.target.value;
                        else delete inicios[r.id];
                        guardar({ ...plan, inicios: Object.keys(inicios).length ? inicios : undefined }, `Inicio de ${r.nombre}`);
                      }}
                    >
                      <option value="">El de la app</option>
                      {paginasParaInicio.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              );
            })}
          </div>
        </section>

        {!plan.modulos.length && <p className="plan-ayuda">Añade un módulo (un grupo del menú: Compras, Almacén…) y sus páginas.</p>}
        <div className="plan-modulos">
          {estado.map((e) => {
            const m = e.modulo;
            return (
              <article key={m.id} className="plan-modulo" data-modulo={m.id}>
                <header className="plan-modulo-cabecera">
                  <TextoAlSalir valor={m.titulo} etiqueta="Título del módulo" alCambiar={(v) => v && cambiarModulo(m.id, (x) => ({ ...x, titulo: v }), "Título del módulo")} />
                  <button type="button" className="boton-icono" title="Quitar el módulo del plan (no borra páginas)" aria-label={`Quitar el módulo ${m.titulo}`} onClick={() => cambiarModulo(m.id, () => null, `Quitar el módulo ${m.titulo}`)}>
                    <Trash2 size={14} />
                  </button>
                </header>
                <div className="plan-roles" role="group" aria-label="Roles del módulo">
                  {app.app.roles.map((r) => (
                    <label key={r.id} className={`plan-chip ${m.roles.includes(r.id) ? "activo" : ""}`}>
                      <input
                        type="checkbox"
                        checked={m.roles.includes(r.id)}
                        onChange={(ev) => cambiarModulo(m.id, (x) => ({ ...x, roles: ev.target.checked ? [...x.roles, r.id] : x.roles.filter((y) => y !== r.id) }), `Roles de ${m.titulo}`)}
                      />
                      {r.nombre}
                    </label>
                  ))}
                  {!m.roles.length && <span className="plan-nota">Todos los roles</span>}
                </div>
                <ul className="plan-paginas">
                  {e.paginas.map((p) => (
                    <li key={p.plan.id} className={`plan-pagina plan-${p.estado}`} data-pagina-plan={p.plan.id}>
                      {p.estado === "hecha" ? <CheckCircle2 size={15} className="plan-i-hecha" aria-label="Hecha" /> : p.estado === "paraIA" ? <Sparkles size={15} className="plan-i-ia" aria-label="Para la IA" /> : <CircleDashed size={15} aria-label="Pendiente" />}
                      <div className="plan-pagina-texto">
                        {p.estado === "hecha" ? (
                          <button type="button" className="enlace" onClick={() => seleccionar({ tipo: "pagina", pagina: p.paginas[0]! })}>
                            {p.plan.titulo}
                          </button>
                        ) : (
                          <span>{p.plan.titulo}</span>
                        )}
                        <small>
                          {NOMBRES_TIPO_PAGINA[p.plan.tipo]}
                          {p.plan.tabla ? ` · ${p.plan.tabla}` : ""}
                          {p.plan.para ? ` · ${p.plan.para}` : ""}
                        </small>
                      </div>
                      {p.estado === "paraIA" && (
                        <button type="button" className="boton-icono" aria-label={`Pedir ${p.plan.titulo} a la IA`} title="Pedir esta página a la IA" onClick={() => pedirPagina(m.id, p.plan.id)}>
                          <Sparkles size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="boton-icono"
                        aria-label={`Quitar ${p.plan.titulo} del plan`}
                        title="Quitar del plan (no borra la página)"
                        onClick={() => cambiarModulo(m.id, (x) => ({ ...x, paginas: x.paginas.filter((y) => y.id !== p.plan.id) }), `Quitar ${p.plan.titulo} del plan`)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
                <NuevaPaginaPlan
                  tablas={(esquema?.tablas ?? []).map((t) => ({ id: t.id, nombre: t.nombre }))}
                  ocupados={[...idsPlan, ...app.paginas.map((x) => x.id)]}
                  alAnadir={(p) => cambiarModulo(m.id, (x) => ({ ...x, paginas: [...x.paginas, p] }), `Añadir ${p.titulo} al plan`)}
                />
                <footer className="plan-modulo-pie">
                  <button type="button" className="boton-primario" disabled={!e.generables} onClick={() => generar(m)} title="Crea las listas y fichas pendientes, sin IA">
                    <Wand2 size={14} /> {e.generables ? `Generar ${e.generables === 1 ? "1 página" : `${e.generables} páginas`}` : "Nada que generar"}
                  </button>
                  {e.paraIA > 0 && (
                    <button type="button" className="boton-secundario" onClick={() => pedirPagina(m.id)} title="Abre el chat de la IA con estas páginas, su «para» y dónde van">
                      <Sparkles size={14} /> Pedir {e.paraIA === 1 ? "1 página" : `${e.paraIA} páginas`} a la IA
                    </button>
                  )}
                </footer>
                {avisos[m.id]?.length ? (
                  <ul className="plan-avisos" role="alert">
                    {avisos[m.id]!.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** Añadir una página al módulo: título, tipo y tabla (listas y fichas) o «para» (las de la IA). */
function NuevaPaginaPlan(p: { tablas: { id: string; nombre: string }[]; ocupados: string[]; alAnadir: (x: PaginaPlan) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [tipo, setTipo] = useState<TipoPaginaPlan>("listaFicha");
  const [tabla, setTabla] = useState("");
  const [para, setPara] = useState("");
  const conTabla = TIPOS_SIN_IA.includes(tipo);
  const listo = titulo.trim() && (conTabla ? !!tabla : !!para.trim());
  if (!abierto)
    return (
      <button type="button" className="enlace plan-anadir" onClick={() => setAbierto(true)}>
        <Plus size={13} /> Añadir página
      </button>
    );
  const anadir = () => {
    if (!listo) return;
    const id = idLibre(idDeTitulo(titulo), p.ocupados);
    p.alAnadir({ id, titulo: titulo.trim(), tipo, ...(tabla ? { tabla } : {}), ...(para.trim() ? { para: para.trim() } : {}) });
    setTitulo("");
    setTabla("");
    setPara("");
    setAbierto(false);
  };
  return (
    <div className="plan-nueva" role="group" aria-label="Nueva página del plan" onKeyDown={(e) => e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement) && anadir()}>
      <input autoFocus placeholder="Título (p. ej. Pedidos de compra)" aria-label="Título de la página" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      <select aria-label="Tipo de página" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPaginaPlan)}>
        {TIPOS_PAGINA_PLAN.map((t) => (
          <option key={t} value={t}>
            {NOMBRES_TIPO_PAGINA[t]}
          </option>
        ))}
      </select>
      <select aria-label="Tabla" value={tabla} onChange={(e) => setTabla(e.target.value)}>
        <option value="">{conTabla ? "Tabla…" : "Tabla principal (opcional)"}</option>
        {p.tablas.map((t) => (
          <option key={t.id} value={t.id}>
            {t.id} · {t.nombre}
          </option>
        ))}
      </select>
      {!conTabla && <textarea placeholder="Para qué es: lo que hará la IA con esta página" aria-label="Para qué es" value={para} onChange={(e) => setPara(e.target.value)} rows={2} />}
      <div className="plan-nueva-botones">
        <button type="button" className="boton-primario" disabled={!listo} onClick={anadir}>
          Añadir
        </button>
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

/** Texto que se guarda al salir (un paso de deshacer por edición, no por tecla). */
function TextoAlSalir(p: { valor: string; alCambiar: (v: string) => void; placeholder?: string; multilinea?: boolean; etiqueta?: string; id?: string }) {
  const [v, setV] = useState(p.valor);
  const [previo, setPrevio] = useState(p.valor);
  if (p.valor !== previo) {
    setPrevio(p.valor);
    setV(p.valor);
  }
  const salir = () => v.trim() !== p.valor.trim() && p.alCambiar(v.trim());
  return p.multilinea ? (
    <textarea id={p.id} aria-label={p.etiqueta} rows={2} value={v} placeholder={p.placeholder} onChange={(e) => setV(e.target.value)} onBlur={salir} />
  ) : (
    <input id={p.id} aria-label={p.etiqueta} value={v} placeholder={p.placeholder} onChange={(e) => setV(e.target.value)} onBlur={salir} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
}
