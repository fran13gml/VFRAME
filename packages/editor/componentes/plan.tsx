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
  generarTodo,
  peticionIAModulo,
  peticionIATablas,
  pasosTablaNueva,
  tablasPendientes,
  planComoTexto,
  planVacio,
  TIPOS_PAGINA_PLAN,
  TIPOS_SIN_IA,
  type ModuloPlan,
  type PaginaPlan,
  type PlanApp,
  type TipoPaginaPlan,
} from "@velneo-builder/modelo";
import { CheckCircle2, CircleDashed, ClipboardCopy, Database, MessagesSquare, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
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
  const estado = useMemo(() => (plan ? estadoPlan(plan, app.paginas, esquema) : []), [plan, app.paginas, esquema]);
  const pendientesVelneo = useMemo(() => tablasPendientes(plan, esquema), [plan, esquema]);
  const [avisos, setAvisos] = useState<Record<string, string[]>>({});
  const [conChat, setConChat] = useState(false);

  const guardar = (nuevo: PlanApp | null, etiqueta: string) => hacer([{ op: "cambiarApp", ruta: ["plan"], valor: nuevo ?? undefined }], etiqueta);

  if (!plan && conChat) return <ChatInicioPlan alCancelar={() => setConChat(false)} alUsar={(p, roles) => (hacer([...(roles ? [{ op: "cambiarApp" as const, ruta: ["roles"], valor: roles }] : []), { op: "cambiarApp", ruta: ["plan"], valor: p }], "Empezar el plan"), setConChat(false))} />;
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

  const generarTodoAhora = () => {
    const g = generarTodo(app, esquema);
    setAvisos({ _todo: g.avisos });
    if (g.operaciones.length) hacer(g.operaciones, "Generar todos los módulos", g.creadas[0] ? { tipo: "pagina", pagina: g.creadas[0] } : undefined);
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
        <button type="button" className="boton-primario" onClick={generarTodoAhora} title="Crea las listas y fichas pendientes de todos los módulos, sin IA (un solo paso para deshacer)">
          <Wand2 size={14} /> Generar todo
        </button>
        <BotonRevisar />
        <button type="button" className="boton-secundario" onClick={() => void navigator.clipboard.writeText(planComoTexto(plan, app.paginas, esquema))} title="Copiar el plan como texto">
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
      <SiguientePaso
        generables={estado.reduce((n, e) => n + e.generables, 0)}
        paraIA={estado.reduce((n, e) => n + e.paraIA, 0)}
        esperan={estado.reduce((n, e) => n + e.esperan, 0)}
        modulos={plan.modulos.length}
        alGenerar={generarTodoAhora}
        alPedirIA={() => {
          const primero = estado.find((e) => e.paraIA > 0);
          if (primero) pedirPagina(primero.modulo.id);
        }}
      />
      {pendientesVelneo.length > 0 && (
        <TablasPorCrear
          tablas={pendientesVelneo}
          roles={(id) => [...new Set(plan.modulos.filter((m) => m.paginas.some((p) => p.tabla === id)).flatMap((m) => (m.roles.length ? m.roles : app.app.roles.map((r) => r.id))))]}
          alPedirIA={() => {
            const t = peticionIATablas(plan, esquema);
            if (t) pedirIA(t);
          }}
        />
      )}
      {avisos._todo?.length ? (
        <ul className="plan-avisos" aria-label="Avisos al generar">
          {avisos._todo.map((a, k) => (
            <li key={k}>{a}</li>
          ))}
        </ul>
      ) : null}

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
                      {p.estado === "hecha" ? <CheckCircle2 size={15} className="plan-i-hecha" aria-hidden /> : p.estado === "paraIA" ? <Sparkles size={15} className="plan-i-ia" aria-hidden /> : <CircleDashed size={15} aria-hidden />}
                      <div className="plan-pagina-texto">
                        <span>{p.plan.titulo}</span>
                        <small>
                          {NOMBRES_TIPO_PAGINA[p.plan.tipo]}
                          {p.plan.tabla ? ` · ${p.plan.tabla}` : ""}
                          {p.plan.para ? ` · ${p.plan.para}` : ""}
                        </small>
                      </div>
                      {p.estado === "hecha" ? (
                        <button type="button" className="plan-accion plan-accion-hecha" onClick={() => seleccionar({ tipo: "pagina", pagina: p.paginas[0]! })} title="Abrir la página en el editor">
                          Hecha · Abrir
                        </button>
                      ) : p.estado === "paraIA" ? (
                        <button type="button" className="plan-accion plan-accion-ia" aria-label={`Pedir ${p.plan.titulo} a la IA`} onClick={() => pedirPagina(m.id, p.plan.id)} title="La hace la IA con lo que dice «para qué es»">
                          <Sparkles size={12} /> Pedir a la IA
                        </button>
                      ) : p.estado === "esperaVelneo" ? (
                        <span className="plan-accion plan-accion-espera" title={`Primero hay que crear la tabla ${p.plan.tabla} en Velneo (arriba, «Tablas que hay que crear en Velneo»)`}>
                          <Database size={12} /> Espera a Velneo · {p.plan.tabla}
                        </span>
                      ) : (
                        <span className="plan-accion plan-accion-pendiente" title="Velella la crea sola, sin IA, al pulsar «Generar»">
                          Pendiente · se crea sola
                        </span>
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
                  {e.generables > 0 && (
                    <button type="button" className="boton-primario" onClick={() => generar(m)} title="Crea las listas y fichas pendientes, sin IA">
                      <Wand2 size={14} /> Generar {e.generables === 1 ? "1 página" : `${e.generables} páginas`}
                    </button>
                  )}
                  {!e.generables && !e.paraIA && e.paginas.length > 0 && <span className="plan-nota">✓ Todas las páginas del módulo están hechas</span>}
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

/**
 * Tablas que el plan necesita y no existen en Velneo: cada una con sus pasos para vDevelop (si está definida) o
 * pidiendo a la IA que la defina. Cuando el editor detecta la tabla en el esquema, desaparece de aquí sola.
 */
function TablasPorCrear(p: { tablas: ReturnType<typeof tablasPendientes>; roles: (id: string) => string[]; alPedirIA: () => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const sinDefinir = p.tablas.filter((t) => !t.definicion);
  const texto = (t: (typeof p.tablas)[number]) => (t.definicion ? [`Crear la tabla ${t.id} («${t.definicion.nombre}»)`, ...pasosTablaNueva(t.definicion, p.roles(t.id)).map((x) => `- ${x}`)].join("\n") : "");
  return (
    <section className="plan-tablas" aria-label="Tablas que hay que crear en Velneo">
      <header>
        <Database size={15} />
        <strong>
          {p.tablas.length === 1 ? "1 tabla" : `${p.tablas.length} tablas`} que hay que crear en Velneo
        </strong>
        <span className="plan-nota">Sus listas y fichas se generan cuando existan (el editor lo detecta solo).</span>
        {sinDefinir.length > 0 && (
          <button type="button" className="boton-primario" onClick={p.alPedirIA}>
            <Sparkles size={13} /> Que la IA defina {sinDefinir.length === 1 ? "la tabla que falta" : `las ${sinDefinir.length} tablas que faltan`}
          </button>
        )}
        {p.tablas.some((t) => t.definicion) && (
          <button type="button" className="boton-secundario" onClick={() => void navigator.clipboard.writeText(p.tablas.filter((t) => t.definicion).map(texto).join("\n\n"))} title="Copiar los pasos de todas las tablas definidas, para tenerlos delante en vDevelop">
            <ClipboardCopy size={13} /> Copiar los pasos
          </button>
        )}
      </header>
      <ul>
        {p.tablas.map((t) => (
          <li key={t.id} data-tabla-nueva={t.id}>
            <button type="button" className="enlace" aria-expanded={abierta === t.id} onClick={() => setAbierta(abierta === t.id ? null : t.id)} disabled={!t.definicion}>
              <code>{t.id}</code> {t.definicion ? `«${t.definicion.nombre}» · ${t.definicion.campos.length} campos` : "sin definir todavía"}
            </button>
            {t.paginas.length > 0 && <small> · la esperan: {t.paginas.join(", ")}</small>}
            {abierta === t.id && t.definicion && (
              <ol className="plan-tabla-pasos">
                {pasosTablaNueva(t.definicion, p.roles(t.id)).map((x, i) => (
                  <li key={i} className={x.startsWith("  ") ? "sub" : ""}>
                    {x.trim().replace(/^· /, "")}
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const AYUDA_TIPO: Record<TipoPaginaPlan, string> = {
  lista: "Una rejilla de la tabla con búsqueda y filtros. Velella la crea sola, sin IA, al pulsar «Generar».",
  ficha: "La ficha de un registro con sus campos. Velella la crea sola, sin IA, al pulsar «Generar».",
  listaFicha: "La rejilla y la ficha de la tabla, enlazadas (pulsar una fila abre su ficha). Velella las crea solas, sin IA, al pulsar «Generar».",
  panel: "Indicadores, gráficos y filtros. La hace la IA con lo que escribas en «Para qué es».",
  inicio: "La primera página que ve un rol al entrar. La hace la IA con lo que escribas en «Para qué es».",
  libre: "Cualquier otra pantalla. La hace la IA con lo que escribas en «Para qué es».",
};

/** Lo que toca hacer ahora con el plan, en un solo sitio y con su botón. */
function SiguientePaso(p: { generables: number; paraIA: number; esperan: number; modulos: number; alGenerar: () => void; alPedirIA: () => void }) {
  const paso = !p.modulos ? 1 : p.generables ? 2 : p.paraIA ? 3 : 4;
  const PASOS = ["Revisa el plan", "Genera las listas y fichas", "Pide a la IA el resto", "Revisa la app"];
  return (
    <div className="plan-pasos" aria-label="Siguiente paso">
      <ol>
        {PASOS.map((t, i) => (
          <li key={t} className={i + 1 < paso ? "hecho" : i + 1 === paso ? "actual" : ""} aria-current={i + 1 === paso ? "step" : undefined}>
            <span>{i + 1}</span> {t}
          </li>
        ))}
      </ol>
      <div className="plan-pasos-ahora">
        {paso === 1 && <span>Añade módulos y páginas (o empieza otra vez con las preguntas).</span>}
        {paso === 2 && (
          <>
            <span>
              Hay <strong>{p.generables}</strong> listas y fichas que Velella crea solas, sin IA ni coste.
            </span>
            <button type="button" className="boton-primario" onClick={p.alGenerar}>
              <Wand2 size={14} /> Generar las {p.generables}
            </button>
          </>
        )}
        {paso === 3 && (
          <>
            <span>
              Quedan <strong>{p.paraIA}</strong> páginas (paneles, inicios…) que hace la IA con su «para qué es». Se piden por módulo: revisa cada propuesta y acéptala.
            </span>
            <button type="button" className="boton-primario" onClick={p.alPedirIA}>
              <Sparkles size={14} /> Pedir las del primer módulo
            </button>
          </>
        )}
        {paso === 4 && (p.esperan ? <span>Lo que queda espera a Velneo: crea las tablas de arriba y sus {p.esperan} listas y fichas se podrán generar.</span> : <span>Todo el plan está hecho. Pulsa «Revisar la app» para ver mejoras y lo que falta en Velneo.</span>)}
        {paso === 2 && p.esperan > 0 && <span className="plan-nota">({p.esperan} más esperan a que se creen sus tablas en Velneo)</span>}
      </div>
    </div>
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
      <label className="plan-campo">
        <span>Título de la página</span>
        <input autoFocus placeholder="p. ej. Pedidos de compra" aria-label="Título de la página" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      </label>
      <label className="plan-campo">
        <span>Qué tipo de página es</span>
      <select aria-label="Tipo de página" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPaginaPlan)}>
        {TIPOS_PAGINA_PLAN.map((t) => (
          <option key={t} value={t}>
            {NOMBRES_TIPO_PAGINA[t]}
          </option>
        ))}
      </select>
      </label>
      <p className="plan-ayuda-tipo">{AYUDA_TIPO[tipo]}</p>
      <label className="plan-campo">
        <span>{conTabla ? "De qué tabla de Velneo" : "Tabla principal (opcional)"}</span>
      <select aria-label="Tabla" value={tabla} onChange={(e) => setTabla(e.target.value)}>
        <option value="">{conTabla ? "Tabla…" : "Tabla principal (opcional)"}</option>
        {p.tablas.map((t) => (
          <option key={t.id} value={t.id}>
            {t.id} · {t.nombre}
          </option>
        ))}
      </select>
      </label>
      {!conTabla && (
        <label className="plan-campo">
          <span>Para qué es (la IA la hará con esto)</span>
          <textarea placeholder="p. ej. Pedidos pendientes de servir esta semana, ventas del mes y accesos a nuevo pedido" aria-label="Para qué es" value={para} onChange={(e) => setPara(e.target.value)} rows={3} />
        </label>
      )}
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
