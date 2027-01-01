"use client";
/**
 * Pestaña «Contextos» (CONTEXTOS-DATOS.md): subconjuntos de una tabla con su perfil de campos.
 * - «Nuevo contexto»: tabla + «¿de qué?» («artículos de EPIS») → Velella lo deduce de los nombres (puntos y motivos),
 *   con alternativas. Sin clasificador, propone crear el campo en Velneo (pasos, página para clasificar y JS).
 * - Lo que queda por revisar: elegir el valor de un dato (buscador en Velneo, solo en el editor) o crear el campo.
 * - Perfil de campos: importa / neutro / sobra, con su porqué.
 * Todo es app.json › contextos (cambiarApp): se deshace con Ctrl+Z.
 */
import { Check, ChevronLeft, ChevronRight, Copy, Gauge, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Contexto, contextosDePagina, deducirContexto, idDeTitulo, jsMarcarContexto, paginaClasificar, pasosCampoContexto, pendientesContexto, plantilla, propuestaPagina, type Operacion } from "@velneo-builder/modelo";
import { accionMedirContexto, accionValoresMaestro } from "@/app/acciones";
import { useEditor } from "./estado";

type Ctx = Contexto;
const OPS: [string, string][] = [
  ["eq", "es"],
  ["ne", "no es"],
  ["gte", "desde"],
  ["lte", "hasta"],
  ["contains", "contiene"],
  ["notEmpty", "tiene valor"],
  ["empty", "está vacío"],
];

export function VistaContextos() {
  const ed = useEditor();
  const { app, esquema, hacer } = ed;
  const contextos = useMemo(
    () =>
      Object.fromEntries(
        Object.entries((app.app.contextos ?? {}) as Record<string, unknown>).map(([k, v]) => {
          const r = Contexto.safeParse(v);
          return [k, r.success ? r.data : (v as Ctx)];
        }),
      ),
    [app.app.contextos],
  );
  const ids = Object.keys(contextos);
  const [sel, setSel] = useState<string | null>(ids[0] ?? null);
  const actual = sel && contextos[sel] ? sel : (ids[0] ?? null);
  const cambiarTodos = (n: Record<string, Ctx>, que: string) => hacer({ op: "cambiarApp", ruta: ["contextos"], valor: n }, `Contexto: ${que}`);

  return (
    <section className="vista-propios vista-contextos" aria-label="Contextos de datos">
      <aside className="propios-lista">
        <div className="propios-cabecera">
          <strong>Contextos</strong>
        </div>
        {ids.map((id) => {
          const c = contextos[id]!;
          const pend = pendientesContexto(c, esquema);
          const usos = app.paginas.filter((p) => contextosDePagina(app.app, p).includes(id)).length;
          return (
            <button key={id} type="button" className={`propios-item ${actual === id ? "activo" : ""}`} data-contexto={id} onClick={() => setSel(id)}>
              <span>{c.nombre}</span>
              <small className="prop-ayuda">
                {c.tabla} · {usos === 1 ? "1 página" : `${usos} páginas`}
                {pend.campoNuevo.length ? " · espera a Velneo" : pend.valores.length ? " · revisa" : ""}
              </small>
            </button>
          );
        })}
        {!ids.length && <p className="prop-ayuda">Un contexto es una parte de una tabla («Artículos de EPIS»): sus páginas solo ven y crean esos registros, con sus campos.</p>}
        <NuevoContexto
          existentes={ids}
          alCrear={(id, c) => {
            cambiarTodos({ ...contextos, [id]: c }, `nuevo ${c.nombre}`);
            setSel(id);
          }}
        />
      </aside>
      <div className="propios-detalle">
        {actual ? (
          <EditorContexto
            key={actual}
            id={actual}
            c={contextos[actual]!}
            alCambiar={(c, que) => cambiarTodos({ ...contextos, [actual]: c }, que)}
            alBorrar={() => {
              const n = { ...contextos };
              delete n[actual];
              cambiarTodos(n, `borrar ${contextos[actual]!.nombre}`);
              setSel(null);
            }}
          />
        ) : (
          <p className="prop-ayuda">Crea un contexto a la izquierda: elige la tabla y di de qué es («de EPIS», «de venta», «del almacén»).</p>
        )}
      </div>
    </section>
  );
}

function NuevoContexto(p: { existentes: string[]; alCrear: (id: string, c: Ctx) => void }) {
  const { esquema, app } = useEditor();
  const [tabla, setTabla] = useState("");
  const [texto, setTexto] = useState("");
  const [candidato, setCandidato] = useState(0);
  const t = esquema?.tablas.find((x) => x.id === tabla);
  const d = useMemo(() => (t && texto.trim() ? deducirContexto(t, texto, esquema, { app: app.app, candidato }) : null), [t, texto, esquema, app.app, candidato]);
  let id = d?.id ?? "";
  for (let i = 2; id && p.existentes.includes(id); i++) id = `${d!.id}_${i}`;
  return (
    <div className="contexto-nuevo">
      <div className="propios-cabecera">
        <strong>Nuevo contexto</strong>
      </div>
      <select className="entrada" aria-label="Tabla del contexto" value={tabla} onChange={(e) => (setTabla(e.target.value), setCandidato(0))}>
        <option value="">Elige la tabla…</option>
        {(esquema?.tablas ?? []).map((x) => (
          <option key={x.id} value={x.id}>
            {x.nombre ? `${x.nombre} (${x.id})` : x.id}
          </option>
        ))}
      </select>
      <input className="entrada" aria-label="De qué es el contexto" placeholder="¿De qué? p. ej. artículos de EPIS" value={texto} onChange={(e) => (setTexto(e.target.value), setCandidato(0))} />
      {d && (
        <div className="contexto-propuesta" aria-label="Propuesta de contexto">
          <strong>{d.contexto.nombre}</strong>
          <ul className="contexto-candidatos">
            {d.candidatos.slice(0, 4).map((c, i) => (
              <li key={i}>
                <label className="plan-check">
                  <input type="radio" name="candidato" checked={candidato === i} onChange={() => setCandidato(i)} /> <span className="contexto-puntos">{c.puntos}</span> {c.motivo}
                </label>
              </li>
            ))}
          </ul>
          <p className="prop-ayuda">
            Importan: {d.perfil.importan.slice(0, 8).join(", ") || "—"}
            {d.perfil.sobran.length ? ` · Sobran: ${d.perfil.sobran.slice(0, 6).join(", ")}` : ""}
          </p>
          <button type="button" className="boton" onClick={() => (p.alCrear(id, d.contexto), setTexto(""))}>
            <Check size={13} /> Crear «{d.contexto.nombre}»
          </button>
        </div>
      )}
      {t && texto.trim() && !d && <p className="prop-ayuda">Escribe de qué es: una palabra que no sea el nombre de la tabla («de EPIS»).</p>}
    </div>
  );
}

function EditorContexto(p: { id: string; c: Ctx; alCambiar: (c: Ctx, que: string) => void; alBorrar: () => void }) {
  const ed = useEditor();
  const { app, esquema, hacer } = ed;
  const c = p.c;
  const t = esquema?.tablas.find((x) => x.id === c.tabla);
  const pend = pendientesContexto(c, esquema);
  const usos = app.paginas.filter((x) => contextosDePagina(app.app, x).includes(p.id));
  const problemas = ed.problemas.filter((x) => x.donde.startsWith(`app.json › contextos › ${p.id}`));
  const [medida, setMedida] = useState<string | null>(null);
  const cambiar = (cambio: Partial<Ctx>, que: string) => p.alCambiar({ ...c, ...cambio } as Ctx, que);
  const estado = (campo: string) => (c.campos.importan.includes(campo) ? "importa" : c.campos.sobran.includes(campo) ? "sobra" : "neutro");
  const ponerEstado = (campo: string, e: string) => {
    const importan = c.campos.importan.filter((x) => x !== campo);
    const sobran = c.campos.sobran.filter((x) => x !== campo);
    if (e === "importa") importan.push(campo);
    if (e === "sobra") sobran.push(campo);
    cambiar({ campos: { ...c.campos, importan, sobran } }, `perfil ${campo}`);
  };

  const generar = () => {
    if (!t) return;
    const base = propuestaPagina(c.nombre, app.paginas.map((x) => x.id), "listaFicha");
    const h = plantilla({ tipo: "listaFicha", titulo: c.nombre, id: base.id, ruta: base.ruta, tabla: t, esquema, contexto: { id: p.id, def: c }, logica: app.app.logica ?? [] }, app.paginas.map((x) => x.id), Object.keys(app.app.listas ?? {}));
    const ops: Operacion[] = [];
    if (Object.keys(h.listas).length) ops.push({ op: "cambiarApp", ruta: ["listas"], valor: { ...(app.app.listas ?? {}), ...h.listas } });
    for (const pg of h.paginas) ops.push({ op: "crearPagina", pagina: pg });
    hacer(ops, `Páginas de ${c.nombre}`, { tipo: "pagina", pagina: h.paginas[0]!.id });
  };

  return (
    <div className="lista-detalle contexto-detalle">
      <div className="propios-editor-cabecera">
        <input className="entrada lista-nombre" aria-label="Nombre del contexto" value={c.nombre} onChange={(e) => e.target.value && cambiar({ nombre: e.target.value }, "nombre")} />
        <span className="prop-ayuda">Tabla {t?.nombre ? `${t.nombre} (${c.tabla})` : c.tabla}</span>
        <button type="button" className="boton-icono" aria-label="Borrar el contexto" disabled={usos.length > 0} title={usos.length ? "Lo usan páginas: quítaselo antes" : "Borrar el contexto"} onClick={p.alBorrar}>
          <Trash2 size={14} />
        </button>
      </div>
      <p className="prop-ayuda">Las páginas que lo usan solo ven y crean registros de «{c.nombre}». No es seguridad: otra página sin el contexto ve toda la tabla (para aislar, las reglas de datos).</p>
      {problemas.length > 0 && (
        <ul className="lista-problemas">
          {problemas.map((x, i) => (
            <li key={i} className={x.nivel}>
              {x.mensaje}
            </li>
          ))}
        </ul>
      )}
      <label className="plan-campo">
        <span>Para qué es (la lee también la IA)</span>
        <input className="entrada" aria-label="Descripción del contexto" value={c.descripcion ?? ""} onChange={(e) => cambiar({ descripcion: e.target.value || undefined }, "descripción")} />
      </label>

      {pend.campoNuevo.map((campo) => {
        const r = c.revisar.find((x) => x.tipo === "campoNuevo" && x.campo === campo) as { indice?: string } | undefined;
        return <CampoNuevo key={campo} id={p.id} c={c} campo={campo} indice={r?.indice} />;
      })}
      {c.revisar
        .filter((r) => r.tipo === "campoNuevo" && !pend.campoNuevo.includes(r.campo))
        .map((r) => (
          <Clasificar key={r.campo} c={c} campo={r.campo} />
        ))}
      {c.revisar
        .filter((r) => r.tipo === "valor")
        .map((r) => (
          <ElegirValor
            key={r.campo}
            c={c}
            campo={r.campo}
            tabla={"tabla" in r ? r.tabla : undefined}
            buscar={"buscar" in r ? (r.buscar ?? "") : ""}
            alElegir={(valor, texto) =>
              cambiar(
                {
                  filtros: c.filtros.map((f) => (f.campo === r.campo ? { ...f, op: "eq", valor: `'${valor.replace(/'/g, "''")}'` } : f)),
                  revisar: c.revisar.filter((x) => !(x.tipo === "valor" && x.campo === r.campo)),
                  campos: { ...c.campos, motivos: { ...c.campos.motivos, [r.campo]: `${r.campo} = ${texto}` } },
                },
                `valor de ${r.campo}`,
              )
            }
          />
        ))}

      <h3 className="lista-seccion">Qué registros entran</h3>
      {c.filtros.map((f, i) => (
        <div key={i} className="lista-fila">
          <select className="entrada" aria-label={`Campo de la condición ${i + 1}`} value={f.campo} onChange={(e) => cambiar({ filtros: c.filtros.map((x, j) => (j === i ? { ...x, campo: e.target.value } : x)) }, "condición")}>
            {[...(t?.campos ?? []).map((x) => x.id), ...pend.campoNuevo].filter((v, k, a) => a.indexOf(v) === k).map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          <select className="entrada" aria-label={`Operador de la condición ${i + 1}`} value={f.op} onChange={(e) => cambiar({ filtros: c.filtros.map((x, j) => (j === i ? { ...x, op: e.target.value as typeof x.op } : x)) }, "condición")}>
            {OPS.map(([o, n]) => (
              <option key={o} value={o}>
                {n}
              </option>
            ))}
          </select>
          {f.op !== "empty" && f.op !== "notEmpty" && (
            <input
              className="entrada"
              aria-label={`Valor de la condición ${i + 1}`}
              placeholder="true · 'E' · $EMPRESA"
              defaultValue={typeof f.valor === "string" ? f.valor : JSON.stringify(f.valor ?? "")}
              key={JSON.stringify(f.valor)}
              onBlur={(e) => {
                const v = e.target.value.trim();
                const valor = v === "true" ? true : v === "false" ? false : v;
                cambiar({ filtros: c.filtros.map((x, j) => (j === i ? { ...x, valor } : x)) }, "condición");
              }}
            />
          )}
          <button type="button" className="boton-icono" aria-label={`Quitar la condición ${i + 1}`} onClick={() => cambiar({ filtros: c.filtros.filter((_, j) => j !== i) }, "quitar condición")}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button type="button" className="boton-texto" onClick={() => cambiar({ filtros: [...c.filtros, { campo: t?.campos[0]?.id ?? "ID", op: "eq", valor: "" }] }, "añadir condición")}>
        <Plus size={13} /> Añadir condición
      </button>
      <div className="lista-medida">
        <button
          type="button"
          className="boton"
          onClick={async () => {
            setMedida("Midiendo…");
            const r = await accionMedirContexto(ed.appId, c);
            setMedida(r.ok ? `${r.exacto ? "" : "≈ "}${r.registros.toLocaleString("es-ES")} registros · ${r.ms} ms` : r.mensaje);
          }}
        >
          <Gauge size={13} /> Medir
        </button>
        {medida && <span className="prop-ayuda">{medida}</span>}
      </div>

      <h3 className="lista-seccion">Qué campos importan</h3>
      <p className="prop-ayuda">Las fichas y listas que se generen para este contexto llevan primero los que importan y no llevan los que sobran.</p>
      <PerfilColumnas campos={t?.campos ?? []} estado={estado} ponerEstado={ponerEstado} motivos={c.campos.motivos} />

      <h3 className="lista-seccion">Páginas</h3>
      {usos.length ? (
        <ul className="lista-usos">
          {usos.map((u) => (
            <li key={u.id}>
              <button type="button" className="boton-texto" onClick={() => (ed.seleccionar({ tipo: "pagina", pagina: u.id }), ed.setCentro("diseno"))}>
                {u.titulo ?? u.id}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="prop-ayuda">Ninguna página lo usa todavía.</p>
      )}
      <button type="button" className="boton" disabled={!t} onClick={generar} title="Lista y ficha con el perfil de este contexto">
        <Plus size={13} /> Generar lista y ficha de «{c.nombre}»
      </button>
    </div>
  );
}

/** El campo que hay que crear en Velneo: pasos, página para clasificar y JS para marcar de una vez. */
function CampoNuevo(p: { id: string; c: Ctx; campo: string; indice: string | undefined }) {
  const { app, esquema, avisar } = useEditor();
  const t = esquema?.tablas.find((x) => x.id === p.c.tabla);
  const pasos = pasosCampoContexto(p.c, p.campo, p.indice, t, app.app.roles.map((r) => r.id));
  const [criterio, setCriterio] = useState({ indice: "", valores: "" });
  const indices = (t?.indices ?? []).filter((i) => i.partes?.length);
  const ix = indices.find((i) => i.id === criterio.indice);
  const js = ix && criterio.valores.trim() ? jsMarcarContexto(p.c, p.campo, { indice: ix.id, campo: ix.partes![0]!, valores: criterio.valores.split(",").map((v) => v.trim()).filter(Boolean) }, t?.idRef) : null;
  return (
    <div className="contexto-espera" aria-label={`Crear el campo ${p.campo}`}>
      <strong>
        Espera a Velneo: crea {p.c.tabla}.{p.campo}
      </strong>
      <ol className="contexto-pasos">
        {pasos.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ol>
      <div className="lista-fila">
        <button type="button" className="boton-texto" onClick={() => (navigator.clipboard?.writeText(pasos.join("\n")), avisar({ tipo: "ok", texto: "Pasos copiados" }))}>
          <Copy size={13} /> Copiar los pasos
        </button>
        <span className="prop-ayuda">Cuando exista el campo, aquí podrás crear la página «Clasificar {p.c.nombre.toLowerCase()}» para marcar los registros.</span>
      </div>
      <details>
        <summary>¿Sabes la regla? (p. ej. «son los de las familias 12, 13 y 14»): JS para marcarlos de una vez</summary>
        <div className="lista-fila">
          <select className="entrada" aria-label="Índice del criterio" value={criterio.indice} onChange={(e) => setCriterio({ ...criterio, indice: e.target.value })}>
            <option value="">Índice por el que se busca…</option>
            {indices.map((i) => (
              <option key={i.id} value={i.id}>
                {i.id} ({i.partes!.join(", ")})
              </option>
            ))}
          </select>
          <input className="entrada" aria-label="Valores del criterio" placeholder="12, 13, 14" value={criterio.valores} onChange={(e) => setCriterio({ ...criterio, valores: e.target.value })} />
        </div>
        {js && (
          <>
            <pre className="contexto-js">{js}</pre>
            <button type="button" className="boton-texto" onClick={() => (navigator.clipboard?.writeText(js), avisar({ tipo: "ok", texto: "JS copiado" }))}>
              <Copy size={13} /> Copiar el JS
            </button>
          </>
        )}
      </details>
    </div>
  );
}

/** El campo ya existe en Velneo: página para marcar en bloque los registros que ya había. */
function Clasificar(p: { c: Ctx; campo: string }) {
  const { app, esquema, hacer } = useEditor();
  const t = esquema?.tablas.find((x) => x.id === p.c.tabla);
  const id = idDeTitulo(`clasificar ${p.c.nombre}`);
  const hay = app.paginas.some((x) => x.id === id);
  if (!t) return null;
  return (
    <div className="contexto-espera" aria-label={`Clasificar ${p.c.nombre}`}>
      <strong>
        {p.c.tabla}.{p.campo} ya existe: marca los registros que son de «{p.c.nombre}»
      </strong>
      <button
        type="button"
        className="boton-texto"
        disabled={hay}
        onClick={() => {
          const pg = paginaClasificar(id, p.c, t, p.campo, [app.app.roles[0]!.id]);
          hacer({ op: "crearPagina", pagina: pg }, `Página ${pg.titulo}`, { tipo: "pagina", pagina: pg.id });
        }}
      >
        <Plus size={13} /> {hay ? "Página para clasificar creada" : `Crear «Clasificar ${p.c.nombre.toLowerCase()}»`}
      </button>
    </div>
  );
}

/** Elegir el valor de un dato («qué familia es la de EPIS»): se busca en Velneo con la clave de diseño. */
function ElegirValor(p: { c: Ctx; campo: string; tabla: string | undefined; buscar: string; alElegir: (valor: string, texto: string) => void }) {
  const { appId } = useEditor();
  const [texto, setTexto] = useState(p.buscar);
  const [r, setR] = useState<Awaited<ReturnType<typeof accionValoresMaestro>> | null>(null);
  const [manual, setManual] = useState("");
  return (
    <div className="contexto-espera" aria-label={`Elegir el valor de ${p.campo}`}>
      <strong>Revisa: ¿qué {p.campo} es el de «{p.c.nombre}»?</strong>
      {p.tabla ? (
        <>
          <div className="lista-fila">
            <input className="entrada" aria-label={`Buscar en ${p.tabla}`} value={texto} onChange={(e) => setTexto(e.target.value)} />
            <button type="button" className="boton-texto" onClick={async () => setR(await accionValoresMaestro(appId, p.tabla!, texto))}>
              Buscar en {p.tabla}
            </button>
          </div>
          {r && !r.ok && <p className="prop-ayuda error">{r.mensaje}</p>}
          {r?.ok && (
            <ul className="contexto-valores">
              {r.valores.map((v) => (
                <li key={v.valor}>
                  <button type="button" className="boton-texto" onClick={() => p.alElegir(v.valor, v.texto)}>
                    {v.texto} <code>{v.valor}</code>
                  </button>
                </li>
              ))}
              {!r.valores.length && <li className="prop-ayuda">Nada con «{texto}». Prueba con otro texto, o crea un campo propio para este contexto.</li>}
            </ul>
          )}
        </>
      ) : (
        <div className="lista-fila">
          <input className="entrada" aria-label={`Valor de ${p.campo}`} value={manual} onChange={(e) => setManual(e.target.value)} />
          <button type="button" className="boton-texto" disabled={!manual.trim()} onClick={() => p.alElegir(manual.trim(), manual.trim())}>
            Usar este valor
          </button>
        </div>
      )}
      <p className="prop-ayuda">Los registros que ves aquí no se envían a la IA.</p>
    </div>
  );
}

/**
 * Perfil de campos en tres columnas (UX-EDITOR-Y-APP.md §1.3, paso U6): Importan, Neutros y Sobran. Los campos se
 * arrastran de una a otra, o se mueven con sus flechas (teclado). El motivo sale al pasar el ratón.
 */
const COLUMNAS_PERFIL = [
  { id: "importa", titulo: "Importan", ayuda: "Primero en fichas y listas" },
  { id: "neutro", titulo: "Neutros", ayuda: "En «Más datos»" },
  { id: "sobra", titulo: "Sobran", ayuda: "No se ponen" },
] as const;

function PerfilColumnas(p: { campos: readonly { id: string; nombre: string }[]; estado: (c: string) => string; ponerEstado: (c: string, e: string) => void; motivos: Record<string, string> }) {
  const [filtro, setFiltro] = useState("");
  const [encima, setEncima] = useState<string | null>(null);
  const f = filtro.trim().toLowerCase();
  const visibles = p.campos.filter((x) => !f || x.id.toLowerCase().includes(f) || x.nombre.toLowerCase().includes(f));
  return (
    <div className="perfil-columnas-caja">
      {p.campos.length > 12 && <input className="entrada perfil-filtro" placeholder="Buscar campo…" aria-label="Buscar campo del perfil" value={filtro} onChange={(e) => setFiltro(e.target.value)} />}
      <div className="perfil-columnas">
        {COLUMNAS_PERFIL.map((col, i) => {
          const campos = visibles.filter((x) => p.estado(x.id) === col.id);
          return (
            <section
              key={col.id}
              className={`perfil-columna perfil-${col.id} ${encima === col.id ? "encima" : ""}`}
              data-columna={col.id}
              aria-label={col.titulo}
              onDragOver={(e) => {
                e.preventDefault();
                setEncima(col.id);
              }}
              onDragLeave={() => setEncima((x) => (x === col.id ? null : x))}
              onDrop={(e) => {
                e.preventDefault();
                setEncima(null);
                const campo = e.dataTransfer.getData("text/vframe-campo");
                if (campo) p.ponerEstado(campo, col.id);
              }}
            >
              <header>
                <strong>{col.titulo}</strong> <span className="perfil-cuenta">{campos.length}</span>
                <small>{col.ayuda}</small>
              </header>
              <ul>
                {campos.map((x) => (
                  <li key={x.id} className="perfil-campo" data-campo={x.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/vframe-campo", x.id)} title={p.motivos[x.id] || undefined}>
                    <span className="perfil-campo-textos">
                      <code>{x.id}</code>
                      <span>{x.nombre}</span>
                    </span>
                    <span className="perfil-mover">
                      {i > 0 && (
                        <button type="button" className="boton-icono" aria-label={`Pasar ${x.id} a ${COLUMNAS_PERFIL[i - 1]!.titulo}`} onClick={() => p.ponerEstado(x.id, COLUMNAS_PERFIL[i - 1]!.id)}>
                          <ChevronLeft size={13} />
                        </button>
                      )}
                      {i < COLUMNAS_PERFIL.length - 1 && (
                        <button type="button" className="boton-icono" aria-label={`Pasar ${x.id} a ${COLUMNAS_PERFIL[i + 1]!.titulo}`} onClick={() => p.ponerEstado(x.id, COLUMNAS_PERFIL[i + 1]!.id)}>
                          <ChevronRight size={13} />
                        </button>
                      )}
                    </span>
                  </li>
                ))}
                {campos.length === 0 && <li className="perfil-vacia">Arrastra campos aquí</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
