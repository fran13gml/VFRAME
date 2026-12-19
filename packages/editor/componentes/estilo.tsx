"use client";
/**
 * Estilo de la app (ESTILOS.md §4): sistema de diseño (galería de serie y propios), retoques de colores (claro y
 * oscuro), tipografía, forma, densidad, cabecera, menú, logo y variantes por componente. Todo son operaciones
 * `cambiarApp(["tema"])`: se deshace con Ctrl+Z y se ve al momento en el lienzo.
 */
import { Check, ImageIcon, Loader2, Palette, RotateCcw, Save, Sparkles, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CLAVES_PALETA, componentesRegistrados, FUENTES, propiedadesDe, resolverTema, variablesPaleta, type ClavePaleta, type SistemaDiseno, type TemaApp, type TemaResuelto } from "@velneo-builder/modelo";
import { accionGuardarSistema, accionImagenRecurso, accionSistemas } from "@/app/acciones";
import { useEditor } from "./estado";
import { Ventana } from "./ventana";
import { paletaDeImagen } from "@/lib/paleta-logo";

const NOMBRES: Record<ClavePaleta, string> = { principal: "Principal", acento: "Acento", fondo: "Fondo", superficie: "Superficie", texto: "Texto", suave: "Texto suave", borde: "Bordes", exito: "Éxito", aviso: "Aviso", error: "Error", info: "Información" };

type Datos = Awaited<ReturnType<typeof accionSistemas>>;

/** Quita objetos vacíos y claves sin valor (para no guardar ruido en app.json). */
function limpiar<T>(v: T): T | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (Array.isArray(v) || typeof v !== "object") return v;
  const o: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    const l = limpiar(x);
    if (l !== undefined) o[k] = l;
  }
  return Object.keys(o).length ? (o as T) : undefined;
}

/** Variantes por componente: las propiedades «estilo» y «variante» de opciones que declaran los componentes. */
function variantesDeclaradas() {
  return componentesRegistrados().flatMap((d) =>
    propiedadesDe(d.propiedades)
      .filter(([k, , m]) => (k === "estilo" || k === "variante") && m.editor.control === "opciones")
      .map(([k, , m]) => ({ tipo: d.tipo, nombre: d.nombre, prop: k, opciones: m.editor.control === "opciones" ? m.editor.opciones : [], defecto: m.defecto as string | undefined })),
  );
}

/** En la barra («Estilo», para verlo en el lienzo mientras se retoca) y en el panel de la app. */
export function BotonEstilo({ enBarra = false }: { enBarra?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className={enBarra ? "boton boton-secundario" : "boton-secundario"} onClick={() => setAbierto(true)} title="Estilo de la app: colores, letra, claro y oscuro, logo…">
        <Palette size={enBarra ? 15 : 14} /> {enBarra ? "Estilo" : "Estilo de la app"}
      </button>
      {abierto && <VentanaEstilo alCerrar={() => setAbierto(false)} />}
    </>
  );
}

function Muestra({ tema, oscuro }: { tema: TemaResuelto; oscuro: boolean }) {
  const v = variablesPaleta(oscuro ? tema.oscuro : tema.claro, oscuro, tema) as Record<string, string>;
  const r = `${tema.forma.radio}px`;
  const fuente = FUENTES[tema.tipografia.familia].pila;
  return (
    <div className="est-muestra" style={{ background: v["--fondo"], color: v["--texto"], fontFamily: fuente, borderRadius: 10 }} aria-label={`Muestra en ${oscuro ? "oscuro" : "claro"}`}>
      <div style={{ background: v["--cabecera"], color: v["--sobre-cabecera"], padding: "6px 10px", fontWeight: 600, fontSize: 12, borderRadius: "10px 10px 0 0" }}>{tema.logo ? "▣ " : ""}Mi app</div>
      <div style={{ display: "grid", gridTemplateColumns: "70px 1fr", minHeight: 150 }}>
        <div style={{ background: v["--menu"], color: v["--sobre-menu"], padding: 6, fontSize: 11, display: "grid", alignContent: "start", gap: 4 }}>
          <span style={{ background: v["--menu-activo"], color: v["--sobre-menu-activo"], borderRadius: 4, padding: "2px 4px" }}>Pedidos</span>
          <span>Clientes</span>
        </div>
        <div style={{ padding: 8 }}>
          <div style={{ background: v["--superficie"], border: `1px solid ${v["--borde"]}`, borderRadius: r, padding: 8, display: "grid", gap: 6 }}>
            <strong style={{ fontFamily: FUENTES[tema.tipografia.titulos].pila, fontSize: 13 }}>Pedido 125</strong>
            <span style={{ color: v["--suave"], fontSize: 11 }}>Cliente: Granja Norte</span>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              <span style={{ background: v["--principal"], color: v["--sobre-principal"], borderRadius: r, padding: "2px 8px", fontSize: 11 }}>Guardar</span>
              <span style={{ border: `1px solid ${v["--borde-fuerte"]}`, borderRadius: r, padding: "2px 8px", fontSize: 11 }}>Cancelar</span>
              <span style={{ background: v["--acento"], color: v["--sobre-acento"], borderRadius: 999, padding: "2px 8px", fontSize: 11 }}>Nuevo</span>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              {(["exito", "aviso", "error", "info"] as const).map((k) => (
                <span key={k} style={{ background: v[`--${k}-suave`], color: v[`--${k}`], borderRadius: 999, padding: "1px 6px", fontSize: 10 }}>
                  {NOMBRES[k]}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Tarjeta({ s, elegido, alElegir, usadoPor }: { s: SistemaDiseno; elegido: boolean; alElegir: () => void; usadoPor?: string[] }) {
  const t = resolverTema({ sistema: s.id }, () => s).tema;
  return (
    <button type="button" className={`est-tarjeta${elegido ? " elegido" : ""}`} onClick={alElegir} aria-pressed={elegido} title={s.descripcion}>
      <span className="est-paleta">
        {(["principal", "acento", "fondo", "superficie", "texto"] as const).map((k) => (
          <i key={k} style={{ background: t.claro[k] }} />
        ))}
      </span>
      <span className="est-nombre">
        {elegido && <Check size={12} />} {s.nombre}
      </span>
      {usadoPor && <span className="prop-ayuda">{usadoPor.length ? `en ${usadoPor.length} app${usadoPor.length === 1 ? "" : "s"}` : "sin usar"}</span>}
    </button>
  );
}

function VentanaEstilo({ alCerrar }: { alCerrar: () => void }) {
  const ed = useEditor();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState<{ id: string; nombre: string } | null>(null);
  const tema = (ed.app.app.tema ?? {}) as TemaApp;
  const recargar = () => iniciar(async () => setDatos(await accionSistemas(ed.appId)));
  useEffect(recargar, []); // eslint-disable-line react-hooks/exhaustive-deps

  const buscar = (id: string) => datos?.propios.find((s) => s.id === id) ?? null;
  const resuelto = useMemo(() => resolverTema(tema, buscar).tema, [tema, datos]); // eslint-disable-line react-hooks/exhaustive-deps
  const variantes = useMemo(variantesDeclaradas, []);
  const sistemaPropio = tema.sistema ? buscar(tema.sistema) : null;

  const poner = (t: TemaApp, etiqueta: string) => ed.hacer({ op: "cambiarApp", ruta: ["tema"], valor: limpiar(t) }, etiqueta);
  const retocar = (cambio: (t: TemaApp) => void, etiqueta: string) => {
    const t = structuredClone(tema);
    cambio(t);
    poner(t, etiqueta);
  };
  /** Elegir un sistema lo aplica tal cual: se quitan los retoques de color, letra y forma (Ctrl+Z los devuelve);
   *  se quedan el logo, el favicon y el aspecto de los componentes, que no dependen del sistema. */
  const elegirSistema = (s: SistemaDiseno) =>
    poner({ sistema: s.id, ...(tema.logo ? { logo: tema.logo } : {}), ...(tema.favicon ? { favicon: tema.favicon } : {}), ...(tema.componentes ? { componentes: tema.componentes } : {}) }, `Sistema «${s.nombre}»`);
  const colorRetocado = (modo: "claro" | "oscuro", k: ClavePaleta) => tema.colores?.[modo]?.[k] ?? (modo === "claro" && k === "principal" ? tema.colorPrincipal : undefined);

  const guardarComoSistema = () =>
    nuevo &&
    iniciar(async () => {
      const { sistema: _s, base: _b, colorPrincipal: _c, ...retoques } = tema;
      // El sistema nuevo guarda el tema COMPLETO de ahora (lo del sistema anterior + los retoques).
      const s: SistemaDiseno = { id: nuevo.id, nombre: nuevo.nombre || nuevo.id, colores: { claro: resuelto.claro, ...(tema.colores?.oscuro ? { oscuro: { ...tema.colores.oscuro } } : {}) }, tipografia: resuelto.tipografia, forma: resuelto.forma, densidad: resuelto.densidad, cabecera: resuelto.cabecera, menu: resuelto.menu, modo: resuelto.modo, ...(Object.keys(resuelto.componentes).length ? { componentes: resuelto.componentes } : {}) };
      void retoques;
      const r = await accionGuardarSistema(s);
      if (!r.ok) return setAviso(r.mensaje);
      poner({ sistema: nuevo.id, ...(tema.logo ? { logo: tema.logo } : {}), ...(tema.favicon ? { favicon: tema.favicon } : {}) }, `Usar el sistema «${s.nombre}»`);
      setNuevo(null);
      setAviso(`Sistema «${s.nombre}» guardado: ya lo pueden usar otras apps.`);
      setDatos(await accionSistemas(ed.appId));
    });

  const llevarAlSistema = () =>
    sistemaPropio &&
    iniciar(async () => {
      const { sistema: _s, base: _b, colorPrincipal: _c, logo, favicon, ...retoques } = tema;
      const { usadoPor: _u, ...s } = sistemaPropio as SistemaDiseno & { usadoPor?: string[] };
      const mezclado = { ...s, ...retoques, colores: { claro: { ...s.colores?.claro, ...retoques.colores?.claro }, oscuro: { ...s.colores?.oscuro, ...retoques.colores?.oscuro } }, tipografia: { ...s.tipografia, ...retoques.tipografia }, forma: { ...s.forma, ...retoques.forma }, componentes: { ...s.componentes, ...retoques.componentes } };
      const r = await accionGuardarSistema(limpiar(mezclado));
      if (!r.ok) return setAviso(r.mensaje);
      poner({ sistema: s.id, ...(logo ? { logo } : {}), ...(favicon ? { favicon } : {}) }, `Llevar los retoques al sistema «${s.nombre}»`);
      setAviso(`Sistema «${s.nombre}» actualizado${(sistemaPropio as { usadoPor?: string[] }).usadoPor?.length ? `: cambia en ${(sistemaPropio as { usadoPor: string[] }).usadoPor.length} app(s)` : ""}. Guarda esta app para que quede sin retoques.`);
      setDatos(await accionSistemas(ed.appId));
    });

  const desdeLogo = () =>
    iniciar(async () => {
      const logo = tema.logo ?? datos?.imagenes[0];
      if (!logo) return setAviso("Pon antes un logo (una imagen de recursos/ de la app).");
      try {
        const datos = await accionImagenRecurso(ed.appId, logo);
        if (!datos) throw new Error("no está en recursos/ o pasa de 2 MB");
        const p = await paletaDeImagen(datos);
        retocar((t) => {
          t.colores = { ...t.colores, claro: { ...t.colores?.claro, principal: p.principal, acento: p.acento } };
        }, "Colores desde el logo");
        setAviso(`Colores sacados de ${logo}: principal ${p.principal}, acento ${p.acento}.`);
      } catch (e) {
        setAviso(`No se pudo leer el logo: ${e instanceof Error ? e.message : String(e)}`);
      }
    });

  const pie = (
    <>
      <span className="prop-ayuda">Los cambios se ven en el lienzo al momento y se deshacen con Ctrl+Z. Guarda la app para que los vea la vista previa.</span>
      <button type="button" className="boton" onClick={alCerrar}>
        Hecho
      </button>
    </>
  );

  return (
    <Ventana titulo="Estilo de la app" sub={resuelto.sistema ? `Sistema de diseño: ${[...(datos?.serie ?? []), ...(datos?.propios ?? [])].find((s) => s.id === resuelto.sistema)?.nombre ?? resuelto.sistema}` : "Sin sistema de diseño: tema propio de esta app"} alCerrar={alCerrar} pie={pie} ancho={1120}>
      <div className="est-cuerpo">
        <div className="est-controles">
          {aviso && (
            <div className="est-aviso" role="status">
              {aviso}
            </div>
          )}
          <section>
            <div className="arbol-subtitulo">Sistema de diseño</div>
            {!datos && <Loader2 size={16} className="gira" />}
            <div className="est-galeria">
              {datos?.serie.map((s) => <Tarjeta key={s.id} s={s} elegido={tema.sistema === s.id} alElegir={() => elegirSistema(s)} />)}
              {datos?.propios.map((s) => <Tarjeta key={s.id} s={s} elegido={tema.sistema === s.id} usadoPor={s.usadoPor} alElegir={() => elegirSistema(s)} />)}
            </div>
            <div className="est-acciones">
              {nuevo ? (
                <>
                  <input className="entrada" placeholder="id (navarro)" aria-label="Id del sistema" value={nuevo.id} onChange={(e) => setNuevo({ ...nuevo, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
                  <input className="entrada" placeholder="Nombre (Navarro)" aria-label="Nombre del sistema" value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} />
                  <button type="button" className="boton" onClick={guardarComoSistema} disabled={!nuevo.id || ocupado}>
                    <Save size={13} /> Guardar
                  </button>
                </>
              ) : (
                <button type="button" className="enlace" onClick={() => setNuevo({ id: "", nombre: "" })}>
                  <Save size={13} /> Guardar como sistema de diseño
                </button>
              )}
              {sistemaPropio && (
                <button type="button" className="enlace" onClick={llevarAlSistema} disabled={ocupado} title="Los retoques de esta app pasan al sistema (y a todas las apps que lo usan)">
                  <Wand2 size={13} /> Llevar los retoques al sistema
                </button>
              )}
              <button type="button" className="enlace" onClick={desdeLogo} disabled={ocupado}>
                <ImageIcon size={13} /> Colores desde el logo
              </button>
              <TemaConIA alTema={(t, d) => (poner({ ...(tema.logo ? { logo: tema.logo } : {}), ...t }, `Tema con IA: ${d}`), setAviso(`Tema propuesto por la IA para «${d}». Retócalo a tu gusto.`))} />
            </div>
          </section>

          <section>
            <div className="arbol-subtitulo">Colores</div>
            <div className="est-colores">
              {CLAVES_PALETA.map((k) => {
                const r = colorRetocado("claro", k);
                return (
                  <label key={k} className={`est-color${r ? " retocado" : ""}`}>
                    <input type="color" value={resuelto.claro[k]} onChange={(e) => retocar((t) => (t.colores = { ...t.colores, claro: { ...t.colores?.claro, [k]: e.target.value } }), `Color ${NOMBRES[k].toLowerCase()}`)} aria-label={`Color ${NOMBRES[k]}`} />
                    <span>{NOMBRES[k]}</span>
                    {r && (
                      <button type="button" className="boton-icono" title="Quitar el retoque (vuelve al del sistema)" onClick={() => retocar((t) => {
                        if (t.colores?.claro) delete t.colores.claro[k];
                        if (k === "principal") delete t.colorPrincipal;
                      }, `Quitar retoque de ${NOMBRES[k].toLowerCase()}`)}>
                        <RotateCcw size={11} />
                      </button>
                    )}
                  </label>
                );
              })}
            </div>
            <label className="casilla">
              <input type="checkbox" checked={!tema.colores?.oscuro || !Object.keys(tema.colores.oscuro).length} onChange={(e) => retocar((t) => (t.colores = { ...t.colores, oscuro: e.target.checked ? undefined : { ...resuelto.oscuro } }), e.target.checked ? "Oscuro automático" : "Oscuro a mano")} /> Oscuro derivado del claro (automático)
            </label>
            {tema.colores?.oscuro && Object.keys(tema.colores.oscuro).length > 0 && (
              <div className="est-colores">
                {CLAVES_PALETA.map((k) => (
                  <label key={k} className="est-color">
                    <input type="color" value={resuelto.oscuro[k]} onChange={(e) => retocar((t) => (t.colores = { ...t.colores, oscuro: { ...t.colores?.oscuro, [k]: e.target.value } }), `Oscuro: ${NOMBRES[k].toLowerCase()}`)} aria-label={`Oscuro ${NOMBRES[k]}`} />
                    <span>{NOMBRES[k]}</span>
                  </label>
                ))}
              </div>
            )}
          </section>

          <section className="est-rejilla">
            <label>
              Tipografía
              <select className="entrada" value={resuelto.tipografia.familia} onChange={(e) => retocar((t) => (t.tipografia = { ...t.tipografia, familia: e.target.value as never }), "Tipografía")}>
                {Object.entries(FUENTES).map(([k, f]) => (
                  <option key={k} value={k}>
                    {f.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Títulos
              <select className="entrada" value={resuelto.tipografia.titulos} onChange={(e) => retocar((t) => (t.tipografia = { ...t.tipografia, titulos: e.target.value as never }), "Tipografía de títulos")}>
                {Object.entries(FUENTES).map(([k, f]) => (
                  <option key={k} value={k}>
                    {f.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tamaño ({resuelto.tipografia.tamano}px)
              <input type="range" min={12} max={20} value={resuelto.tipografia.tamano} onChange={(e) => retocar((t) => (t.tipografia = { ...t.tipografia, tamano: Number(e.target.value) }), "Tamaño de letra")} />
            </label>
            <label>
              Esquinas ({resuelto.forma.radio}px)
              <input type="range" min={0} max={24} value={resuelto.forma.radio} onChange={(e) => retocar((t) => (t.forma = { ...t.forma, radio: Number(e.target.value) }), "Esquinas")} />
            </label>
            <Opciones etiqueta="Sombras" valor={resuelto.forma.sombra} opciones={{ ninguna: "Ninguna", suave: "Suaves", marcada: "Marcadas" }} alCambiar={(v) => retocar((t) => (t.forma = { ...t.forma, sombra: v as never }), "Sombras")} />
            <Opciones etiqueta="Densidad" valor={resuelto.densidad} opciones={{ comoda: "Cómoda", compacta: "Compacta" }} alCambiar={(v) => retocar((t) => (t.densidad = v as never), "Densidad")} />
            <Opciones etiqueta="Cabecera" valor={resuelto.cabecera} opciones={{ principal: "Color principal", superficie: "Clara", oscura: "Oscura" }} alCambiar={(v) => retocar((t) => (t.cabecera = v as never), "Cabecera")} />
            <Opciones etiqueta="Menú lateral" valor={resuelto.menu} opciones={{ claro: "Claro", oscuro: "Oscuro", principal: "Color principal" }} alCambiar={(v) => retocar((t) => (t.menu = v as never), "Menú lateral")} />
            <Opciones etiqueta="Al abrir" valor={resuelto.modo} opciones={{ claro: "Claro", oscuro: "Oscuro", automatico: "Como el sistema" }} alCambiar={(v) => retocar((t) => (t.modo = v as never), "Aspecto al abrir")} />
            <Opciones etiqueta="Logo" valor={tema.logo ?? ""} opciones={Object.fromEntries([["", "(ninguno: el nombre)"], ...(datos?.imagenes ?? []).map((i) => [i, i])])} alCambiar={(v) => retocar((t) => (t.logo = v || undefined), "Logo")} />
            <Opciones etiqueta="Favicon" valor={tema.favicon ?? ""} opciones={Object.fromEntries([["", "(ninguno)"], ...(datos?.imagenes ?? []).map((i) => [i, i])])} alCambiar={(v) => retocar((t) => (t.favicon = v || undefined), "Favicon")} />
          </section>

          <section>
            <div className="arbol-subtitulo">Aspecto por defecto de los componentes</div>
            <p className="prop-ayuda">Lo que elijas aquí vale para toda la app; lo que diga un componente concreto manda.</p>
            <div className="est-rejilla">
              {variantes.map((v) => (
                <Opciones
                  key={`${v.tipo}.${v.prop}`}
                  etiqueta={`${v.nombre}${v.prop === "variante" ? " (tipo)" : ""}`}
                  valor={String(resuelto.componentes[v.tipo]?.[v.prop] ?? "")}
                  opciones={Object.fromEntries([["", `Como viene (${v.opciones.find((o) => o.valor === v.defecto)?.etiqueta ?? v.defecto ?? "—"})`], ...v.opciones.map((o) => [o.valor, o.etiqueta])])}
                  alCambiar={(x) =>
                    retocar((t) => {
                      const c = { ...(t.componentes?.[v.tipo] ?? {}) };
                      if (x) c[v.prop] = x;
                      else delete c[v.prop];
                      t.componentes = { ...t.componentes, [v.tipo]: c };
                    }, `${v.nombre}: aspecto por defecto`)
                  }
                />
              ))}
              {(["rayas", "densa"] as const).map((k) => (
                <label key={k} className="casilla">
                  <input type="checkbox" checked={resuelto.componentes.rejilla?.[k] === true} onChange={(e) => retocar((t) => (t.componentes = { ...t.componentes, rejilla: { ...(t.componentes?.rejilla ?? {}), [k]: e.target.checked || undefined } }), k === "rayas" ? "Rejillas con rayas" : "Rejillas densas")} /> {k === "rayas" ? "Rejillas con filas alternas" : "Rejillas densas"}
                </label>
              ))}
            </div>
          </section>
        </div>
        <div className="est-muestras">
          <Muestra tema={resuelto} oscuro={false} />
          <Muestra tema={resuelto} oscuro />
        </div>
      </div>
    </Ventana>
  );
}

function Opciones({ etiqueta, valor, opciones, alCambiar }: { etiqueta: string; valor: string; opciones: Record<string, string>; alCambiar: (v: string) => void }) {
  return (
    <label>
      {etiqueta}
      <select className="entrada" value={valor} onChange={(e) => alCambiar(e.target.value)}>
        {Object.entries(opciones).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}

/** «Tema con IA»: la descripción del negocio (nada más) → un tema que se valida con el esquema del tema. */
function TemaConIA({ alTema }: { alTema: (t: TemaApp, descripcion: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState<string | null>(null);
  const pedir = async () => {
    setEstado("Pensando…");
    try {
      const r = await fetch("/api/ia/tema", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ descripcion: texto }) });
      const d = (await r.json()) as { tema?: TemaApp; error?: string };
      if (!r.ok || !d.tema) return setEstado(d.error ?? `Error ${r.status}`);
      alTema(d.tema, texto);
      setAbierto(false);
      setEstado(null);
    } catch {
      setEstado("No se pudo hablar con la IA");
    }
  };
  if (!abierto)
    return (
      <button type="button" className="enlace" onClick={() => setAbierto(true)}>
        <Sparkles size={13} /> Tema con IA
      </button>
    );
  return (
    <span className="est-ia">
      <input className="entrada" placeholder="Sobrio para una cárnica, con aire tradicional" aria-label="Describe el tema" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={300} onKeyDown={(e) => e.key === "Enter" && texto.trim() && void pedir()} />
      <button type="button" className="boton" disabled={!texto.trim() || estado === "Pensando…"} onClick={() => void pedir()}>
        {estado === "Pensando…" ? <Loader2 size={13} className="gira" /> : <Sparkles size={13} />} Proponer
      </button>
      {estado && estado !== "Pensando…" && <span className="prop-ayuda">{estado}</span>}
    </span>
  );
}
