"use client";
/**
 * Pestaña «Datos» del informe (I3a): todo lo que no es dibujo, sin tocar el JSON.
 *   · Página: papel, orientación y márgenes.
 *   · Fuentes (varias): lista, registro, búsqueda o proceso, con sus filtros, orden y variables; cuál recorre el detalle.
 *   · Parámetros: lo que se pregunta al abrirlo (o llega del comando «Informe de la app»).
 *   · Variables: por fila (importe = #CANT * #PRECIO) o acumuladas (suma, media… por informe, grupo o página).
 *   · Grupos: por qué se agrupa, en qué orden, y si cada uno repite la cabecera o empieza página.
 */
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { FuenteInforme, Informe, VariableInforme } from "@velneo-builder/modelo";
import { useEditor } from "./estado";
import { CampoColor, CampoFormula, CampoNumero, CampoTexto, Casilla, Seleccion } from "./informe-controles";

type Cambiar = (c: Record<string, unknown>, que: string) => void;

const OPERADORES = [
  ["eq", "="],
  ["ne", "≠"],
  ["gt", ">"],
  ["gte", "≥"],
  ["lt", "<"],
  ["lte", "≤"],
  ["contains", "contiene"],
  ["notContains", "no contiene"],
  ["empty", "vacío"],
  ["notEmpty", "no vacío"],
] as const;

const idValido = (t: string) => /^[a-z][a-zA-Z0-9_]*$/.test(t);
function libre(base: string, usados: Iterable<string>) {
  const u = new Set(usados);
  for (let i = 1; ; i++) if (!u.has(`${base}${i}`)) return `${base}${i}`;
}

export function DatosDelInforme(p: { inf: Informe; base: Record<string, unknown>; cambiar: Cambiar }) {
  const { esquema, app } = useEditor();
  const { inf, base, cambiar } = p;
  const tablas = esquema?.tablas ?? [];
  const contextosApp = Object.entries((app.app.contextos ?? {}) as Record<string, { nombre?: string; tabla?: string }>);
  const estilos = (base.estilos ?? {}) as Record<string, Record<string, unknown>>;
  const [estiloNuevo, setEstiloNuevo] = useState("");
  const datos = (base.datos ?? {}) as Record<string, Record<string, unknown>>;
  const ponerFuente = (id: string, f: Record<string, unknown> | undefined, que: string) => {
    const n = { ...datos };
    if (f) n[id] = f;
    else delete n[id];
    cambiar({ datos: n, ...(f === undefined && inf.recorre === id ? { recorre: undefined } : {}) }, que);
  };
  const [nuevaFuente, setNuevaFuente] = useState({ id: "", tipo: "lista", tabla: "" });
  const pagina = inf.pagina;
  const ponerPagina = (c: Record<string, unknown>, que: string) => cambiar({ pagina: { ...((base.pagina ?? {}) as object), ...c } }, que);

  const parametros = (base.parametros ?? {}) as Record<string, Record<string, unknown>>;
  const variables = (base.variables ?? {}) as Record<string, Record<string, unknown>>;
  const grupos = ((base.grupos ?? []) as Record<string, unknown>[]).map((g) => ({ ...g }));
  const opcionesReinicio: (readonly [string, string])[] = [
    ["informe", "Todo el informe"],
    ["pagina", "Cada página"],
    ...inf.grupos.map((g) => [`grupo:${g.id}`, `Cada ${g.nombre ?? g.id}`] as const),
  ];
  const tablaFila = inf.recorre ? (inf.datos[inf.recorre] as { tabla?: string } | undefined)?.tabla : undefined;
  const camposFila = tablas.find((t) => t.id === tablaFila)?.campos ?? [];

  return (
    <div className="informe-datos">
      <section>
        <h3 className="informe-subtitulo">Página</h3>
        <div className="inf-rejilla">
          <Seleccion etiqueta="Papel" valor={typeof pagina.tamano === "string" ? pagina.tamano : "A4"} opciones={(["A4", "A5", "A3", "Carta", "Oficio"] as const).map((x) => [x, x] as const)} alCambiar={(v) => ponerPagina({ tamano: v }, "papel")} />
          <Seleccion
            etiqueta="Orientación"
            valor={pagina.orientacion}
            opciones={[
              ["vertical", "Vertical"],
              ["horizontal", "Horizontal"],
            ]}
            alCambiar={(v) => ponerPagina({ orientacion: v }, "orientación")}
          />
          {(["Arriba", "Derecha", "Abajo", "Izquierda"] as const).map((lado, i) => (
            <CampoNumero
              key={lado}
              etiqueta={`Margen ${lado.toLowerCase()} (mm)`}
              valor={pagina.margenes[i]}
              min={0}
              max={100}
              alCambiar={(n) => {
                const m = [...pagina.margenes];
                m[i] = n ?? 0;
                ponerPagina({ margenes: m }, "márgenes");
              }}
            />
          ))}
        </div>
      </section>

      <section>
        <h3 className="informe-subtitulo">Fuentes de datos</h3>
        <p className="prop-ayuda">Un informe puede leer varias: una recorre el detalle; las demás se usan como un registro (datos.X.CAMPO) o como listas dentro de una banda.</p>
        <Seleccion etiqueta="El detalle recorre" valor={inf.recorre ?? ""} opciones={[["", "(nada: informe de una sola hoja)"], ...Object.keys(inf.datos).filter((k) => inf.datos[k]!.tipo !== "registro").map((k) => [k, k] as const)]} alCambiar={(v) => cambiar({ recorre: v || undefined }, "qué recorre el detalle")} />
        {Object.entries(inf.datos).map(([id, f]) => (
          <EditorFuente key={id} id={id} f={f} crudo={datos[id] ?? {}} recorre={inf.recorre === id} alCambiar={(x, que) => ponerFuente(id, x, que)} />
        ))}
        <div className="fila-controles">
          <input className="entrada" aria-label="Nombre de la fuente nueva" placeholder="nombre (lineas, cliente…)" value={nuevaFuente.id} onChange={(e) => setNuevaFuente({ ...nuevaFuente, id: e.target.value })} />
          <select className="entrada" aria-label="Tipo de la fuente nueva" value={nuevaFuente.tipo} onChange={(e) => setNuevaFuente({ ...nuevaFuente, tipo: e.target.value })}>
            <option value="lista">Lista de una tabla</option>
            <option value="registro">Un registro</option>
            <option value="busqueda">Búsqueda</option>
            <option value="proceso">Proceso (JSON)</option>
          </select>
          {(nuevaFuente.tipo === "lista" || nuevaFuente.tipo === "registro") && (
            <select className="entrada" aria-label="Tabla de la fuente nueva" value={nuevaFuente.tabla} onChange={(e) => setNuevaFuente({ ...nuevaFuente, tabla: e.target.value })}>
              <option value="">Tabla…</option>
              {tablas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre ? `${t.nombre} (${t.id})` : t.id}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="boton"
            disabled={!idValido(nuevaFuente.id) || !!datos[nuevaFuente.id] || ((nuevaFuente.tipo === "lista" || nuevaFuente.tipo === "registro") && !nuevaFuente.tabla)}
            title={nuevaFuente.id && !idValido(nuevaFuente.id) ? "Nombre: minúscula al principio, letras, números y _" : undefined}
            onClick={() => {
              const t = nuevaFuente.tipo;
              const f =
                t === "lista"
                  ? { tipo: "lista", tabla: nuevaFuente.tabla, pagina: 500 }
                  : t === "registro"
                    ? { tipo: "registro", tabla: nuevaFuente.tabla, clave: "param.id" }
                    : t === "busqueda"
                      ? { tipo: "busqueda", busqueda: esquema?.busquedas[0]?.id ?? "BUSQUEDA" }
                      : { tipo: "proceso", proceso: esquema?.procesos[0]?.id ?? "PROCESO", salida: "JSON" };
              ponerFuente(nuevaFuente.id, f, `fuente ${nuevaFuente.id}`);
              if (!inf.recorre && t !== "registro") cambiar({ datos: { ...datos, [nuevaFuente.id]: f }, recorre: nuevaFuente.id }, `fuente ${nuevaFuente.id}`);
              setNuevaFuente({ id: "", tipo: "lista", tabla: "" });
            }}
          >
            <Plus size={13} /> Añadir fuente
          </button>
        </div>
      </section>

      {contextosApp.length > 0 && (
        <section>
          <h3 className="informe-subtitulo">Contextos de datos</h3>
          <p className="prop-ayuda">Los subconjuntos de la app que se aplican al leer sus fuentes, como en una página (no son seguridad: eso son las reglas de datos, que van siempre).</p>
          <div className="inf-casillas">
            {contextosApp.map(([id, c]) => (
              <Casilla
                key={id}
                etiqueta={`${c.nombre ?? id}${c.tabla ? ` (${c.tabla})` : ""}`}
                valor={(inf.contextos ?? []).includes(id)}
                alCambiar={(v) => {
                  const n = v ? [...new Set([...(inf.contextos ?? []), id])] : (inf.contextos ?? []).filter((x) => x !== id);
                  cambiar({ contextos: n.length ? n : undefined }, "contextos de datos");
                }}
              />
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="informe-subtitulo">Parámetros</h3>
        <p className="prop-ayuda">Se usan como param.X. Los obligatorios sin valor se preguntan al abrir el informe.</p>
        <table className="informe-columnas">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Etiqueta</th>
              <th>Obligatorio</th>
              <th>Valor inicial (fórmula)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {Object.entries(inf.parametros).map(([k, x]) => {
              const poner = (c: Record<string, unknown>, que: string) => cambiar({ parametros: { ...parametros, [k]: { ...parametros[k], ...c } } }, que);
              return (
                <tr key={k}>
                  <td className="mono">{k}</td>
                  <td>
                    <select className="entrada" aria-label={`Tipo del parámetro ${k}`} value={x.tipo} onChange={(e) => poner({ tipo: e.target.value }, "tipo de parámetro")}>
                      <option value="texto">Texto</option>
                      <option value="numero">Número</option>
                      <option value="fecha">Fecha</option>
                      <option value="booleano">Sí / No</option>
                    </select>
                  </td>
                  <td>
                    <CampoTexto etiqueta={`Etiqueta del parámetro ${k}`} valor={x.etiqueta} alCambiar={(t) => poner({ etiqueta: t }, "etiqueta")} />
                  </td>
                  <td>
                    <Casilla etiqueta="" valor={x.obligatorio} alCambiar={(v) => poner({ obligatorio: v }, "obligatorio")} />
                  </td>
                  <td>
                    <CampoFormula etiqueta={`Valor inicial de ${k}`} valor={x.inicial} alCambiar={(t) => poner({ inicial: t }, "valor inicial")} placeholder="currentDate()" />
                  </td>
                  <td>
                    <button type="button" className="boton-icono" aria-label={`Quitar el parámetro ${k}`} onClick={() => {
                      const n = { ...parametros };
                      delete n[k];
                      cambiar({ parametros: n }, `quitar el parámetro ${k}`);
                    }}>
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" className="boton" onClick={() => cambiar({ parametros: { ...parametros, [libre("param", Object.keys(parametros))]: { tipo: "texto" } } }, "parámetro nuevo")}>
          <Plus size={13} /> Parámetro
        </button>
      </section>

      <section>
        <h3 className="informe-subtitulo">Variables</h3>
        <p className="prop-ayuda">Se usan como var.X. Por fila: se calcula con cada registro. Acumulada: total del informe, de cada grupo o de cada página; «corrida» da el saldo hasta la fila (o la suma y sigue en la página).</p>
        {Object.entries(inf.variables).map(([k, v]) => (
          <EditorVariable key={k} id={k} v={v} reinicios={opcionesReinicio} alCambiar={(x, que) => {
            const n = { ...variables };
            if (x) n[k] = x;
            else delete n[k];
            cambiar({ variables: n }, que);
          }} />
        ))}
        <div className="fila-controles">
          <button type="button" className="boton" onClick={() => cambiar({ variables: { ...variables, [libre("valor", Object.keys(variables))]: { formula: "#ID" } } }, "variable por fila")}>
            <Plus size={13} /> Por fila
          </button>
          <button type="button" className="boton" onClick={() => cambiar({ variables: { ...variables, [libre("total", Object.keys(variables))]: { calculo: "suma", de: "#ID", reinicio: "informe" } } }, "variable acumulada")}>
            <Plus size={13} /> Acumulada
          </button>
        </div>
      </section>

      <section>
        <h3 className="informe-subtitulo">Grupos</h3>
        <p className="prop-ayuda">Filas seguidas con el mismo valor forman un grupo, con su cabecera y su pie (en «Diseño»). Se ordena por ellos sin perder el orden de Velneo dentro de cada uno.</p>
        {inf.grupos.map((g, i) => {
          const poner = (c: Record<string, unknown>, que: string) => cambiar({ grupos: grupos.map((x, j) => (j === i ? { ...x, ...c } : x)) }, que);
          const mover = (d: number) => {
            const j = i + d;
            if (j < 0 || j >= grupos.length) return;
            const n = [...grupos];
            [n[i], n[j]] = [n[j]!, n[i]!];
            cambiar({ grupos: n }, "orden de los grupos");
          };
          return (
            <div key={g.id} className="inf-tarjeta" data-grupo={g.id}>
              <div className="inf-rejilla">
                <span className="mono">{g.id}</span>
                <CampoFormula etiqueta={`Agrupar por (${g.id})`} valor={g.por} obligatoria alCambiar={(t) => t && poner({ por: t }, "agrupar por")} />
                <CampoTexto etiqueta={`Nombre (${g.id})`} valor={g.nombre} alCambiar={(t) => poner({ nombre: t }, "nombre del grupo")} />
              </div>
              <div className="inf-casillas">
                <Casilla etiqueta="Repetir la cabecera al cambiar de página" valor={g.repetirCabecera} alCambiar={(v) => poner({ repetirCabecera: v }, "repetir cabecera")} />
                <Casilla etiqueta="Cada grupo en página nueva" valor={g.saltoPagina} alCambiar={(v) => poner({ saltoPagina: v }, "página nueva")} />
                <Casilla etiqueta="No dejar la cabecera sola" valor={g.mantenerJunto} alCambiar={(v) => poner({ mantenerJunto: v }, "mantener junto")} />
              </div>
              <div className="acciones-fila">
                <button type="button" className="boton-icono" aria-label={`Subir el grupo ${g.id}`} onClick={() => mover(-1)}>
                  <ArrowUp size={12} />
                </button>
                <button type="button" className="boton-icono" aria-label={`Bajar el grupo ${g.id}`} onClick={() => mover(1)}>
                  <ArrowDown size={12} />
                </button>
                <button type="button" className="boton-icono" aria-label={`Quitar el grupo ${g.id}`} onClick={() => cambiar({ grupos: grupos.filter((_, j) => j !== i) }, `quitar el grupo ${g.id}`)}>
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          );
        })}
        <div className="fila-controles">
          <select
            className="entrada"
            aria-label="Agrupar por un campo"
            value=""
            onChange={(e) => {
              const c = camposFila.find((x) => x.id === e.target.value);
              if (!c) return;
              const id = libre("grupo", inf.grupos.map((g) => g.id));
              cambiar({ grupos: [...grupos, { id, por: `#${c.id}`, nombre: c.nombre || c.id, repetirCabecera: true, cabecera: { alto: 7, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0.5, ancho: 120, alto: 6, valor: `#${c.enlace ? `${c.id}.NAME` : c.id}`, estiloPropio: { negrita: true } }] } }] }, `agrupar por ${c.id}`);
            }}
          >
            <option value="">Agrupar por…</option>
            {camposFila.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre || c.id} ({c.id})
              </option>
            ))}
          </select>
        </div>
        <Casilla etiqueta="Ordenar por los grupos (si Velneo no los da ya ordenados)" valor={inf.ordenarPorGrupos} alCambiar={(v) => cambiar({ ordenarPorGrupos: v }, "ordenar por grupos")} />
        <CampoNumero etiqueta="Tope de filas que se leen" valor={inf.limiteFilas} min={1} max={200000} alCambiar={(n) => cambiar({ limiteFilas: n }, "tope de filas")} />
      </section>

      <section>
        <h3 className="informe-subtitulo">Estilos con nombre</h3>
        <p className="prop-ayuda">Se eligen en las propiedades de cada texto («Estilo con nombre»); cambiar uno cambia todos los textos que lo usan. La tipografía y los colores base salen del sistema de diseño de la app.</p>
        {Object.entries(inf.estilos).map(([k, e]) => {
          const poner = (c: Record<string, unknown>, que: string) => {
            const n = { ...estilos[k], ...c } as Record<string, unknown>;
            for (const x of Object.keys(n)) if (n[x] === undefined || n[x] === false) delete n[x];
            cambiar({ estilos: { ...estilos, [k]: n } }, que);
          };
          return (
            <div key={k} className="inf-tarjeta" data-estilo={k}>
              <div className="inf-tarjeta-cabecera">
                <strong className="mono">{k}</strong>
                <span className="inf-muestra-estilo" style={{ fontSize: `${e.tamano ?? 9}pt`, fontWeight: e.negrita ? 700 : undefined, fontStyle: e.cursiva ? "italic" : undefined, color: e.color, background: e.fondo }}>
                  Texto de muestra
                </span>
                <button type="button" className="boton-icono" aria-label={`Quitar el estilo ${k}`} onClick={() => {
                  const n = { ...estilos };
                  delete n[k];
                  cambiar({ estilos: n }, `quitar el estilo ${k}`);
                }}>
                  <Trash2 size={12} />
                </button>
              </div>
              <div className="inf-rejilla">
                <CampoNumero etiqueta={`Tamaño (${k})`} valor={e.tamano} min={4} max={72} vacio alCambiar={(n) => poner({ tamano: n }, `tamaño de ${k}`)} />
                <Seleccion etiqueta={`Tipografía (${k})`} valor={e.fuente ?? "cuerpo"} opciones={[["cuerpo", "Cuerpo"], ["titulos", "Títulos"], ["mono", "Monoespaciada"]]} alCambiar={(v) => poner({ fuente: v === "cuerpo" ? undefined : v }, `tipografía de ${k}`)} />
                <Seleccion etiqueta={`Alineación (${k})`} valor={e.alineacion ?? "izquierda"} opciones={[["izquierda", "Izquierda"], ["centro", "Centro"], ["derecha", "Derecha"], ["justificado", "Justificado"]]} alCambiar={(v) => poner({ alineacion: v === "izquierda" ? undefined : v }, `alineación de ${k}`)} />
              </div>
              <div className="inf-casillas">
                <Casilla etiqueta="Negrita" valor={e.negrita} alCambiar={(v) => poner({ negrita: v }, `negrita de ${k}`)} />
                <Casilla etiqueta="Cursiva" valor={e.cursiva} alCambiar={(v) => poner({ cursiva: v }, `cursiva de ${k}`)} />
                <Casilla etiqueta="Subrayado" valor={e.subrayado} alCambiar={(v) => poner({ subrayado: v }, `subrayado de ${k}`)} />
                <CampoColor etiqueta={`Color (${k})`} valor={e.color} quitable alCambiar={(c) => poner({ color: c }, `color de ${k}`)} />
                <CampoColor etiqueta={`Fondo (${k})`} valor={e.fondo} quitable alCambiar={(c) => poner({ fondo: c }, `fondo de ${k}`)} />
              </div>
            </div>
          );
        })}
        <div className="fila-controles">
          <input className="entrada" aria-label="Nombre del estilo nuevo" placeholder="nombre (destacado, importe…)" value={estiloNuevo} onChange={(e) => setEstiloNuevo(e.target.value)} />
          <button type="button" className="boton" disabled={!idValido(estiloNuevo) || !!inf.estilos[estiloNuevo]} onClick={() => {
            cambiar({ estilos: { ...estilos, [estiloNuevo]: { tamano: 9 } } }, `estilo ${estiloNuevo}`);
            setEstiloNuevo("");
          }}>
            <Plus size={13} /> Estilo
          </button>
        </div>
      </section>
    </div>
  );
}

function EditorFuente(p: { id: string; f: FuenteInforme; crudo: Record<string, unknown>; recorre: boolean; alCambiar: (f: Record<string, unknown> | undefined, que: string) => void }) {
  const { esquema } = useEditor();
  const { id, f, crudo } = p;
  const poner = (c: Record<string, unknown>, que: string) => {
    const n = { ...crudo, ...c };
    for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
    p.alCambiar(n, que);
  };
  const tabla = f.tipo === "lista" || f.tipo === "registro" || f.tipo === "busqueda" ? f.tabla : undefined;
  const campos = esquema?.tablas.find((t) => t.id === tabla)?.campos ?? [];
  const tablas = esquema?.tablas ?? [];
  const variables = f.tipo === "busqueda" || f.tipo === "proceso" ? f.variables : {};
  const nombresVariables = f.tipo === "busqueda" ? (esquema?.busquedas.find((b) => b.id === f.busqueda)?.variables ?? []).map((v) => v.id) : f.tipo === "proceso" ? (esquema?.procesos.find((x) => x.id === f.proceso)?.variables ?? []).map((v) => v.id) : [];
  const tipos = { lista: "Lista", registro: "Registro", busqueda: "Búsqueda", proceso: "Proceso" } as const;
  return (
    <div className="inf-tarjeta" data-fuente={id}>
      <div className="inf-tarjeta-cabecera">
        <strong className="mono">{id}</strong> <span className="prop-ayuda">{tipos[f.tipo]}{p.recorre ? " · la recorre el detalle" : ""}</span>
        <button type="button" className="boton-icono" aria-label={`Quitar la fuente ${id}`} onClick={() => p.alCambiar(undefined, `quitar la fuente ${id}`)}>
          <Trash2 size={12} />
        </button>
      </div>
      <div className="inf-rejilla">
        {(f.tipo === "lista" || f.tipo === "registro") && <Seleccion etiqueta={`Tabla (${id})`} valor={f.tabla} opciones={tablas.map((t) => [t.id, t.nombre ? `${t.nombre} (${t.id})` : t.id] as const)} alCambiar={(v) => poner({ tabla: v, filtros: undefined, orden: undefined }, "tabla de la fuente")} />}
        {f.tipo === "registro" && <CampoFormula etiqueta={`Clave (${id})`} valor={typeof f.clave === "string" ? f.clave : String(f.clave ?? "")} obligatoria alCambiar={(t) => t && poner({ clave: t }, "clave")} placeholder="param.pedido" />}
        {f.tipo === "lista" && <CampoTexto etiqueta={`Orden (${id}) — campos separados por comas, - para descendente`} valor={f.orden.join(", ")} alCambiar={(t) => poner({ orden: (t ?? "").split(",").map((x) => x.trim()).filter(Boolean) }, "orden")} />}
        {f.tipo === "lista" && !p.recorre && <CampoNumero etiqueta={`Máximo de filas (${id})`} valor={f.pagina} min={1} max={500} alCambiar={(n) => poner({ pagina: n }, "máximo de filas")} />}
        {f.tipo === "busqueda" && (
          <>
            <Seleccion etiqueta={`Búsqueda (${id})`} valor={f.busqueda} opciones={(esquema?.busquedas ?? []).map((b) => [b.id, b.id] as const)} alCambiar={(v) => poner({ busqueda: v, variables: {} }, "búsqueda")} />
            <Seleccion etiqueta={`Tabla que devuelve (${id})`} valor={f.tabla ?? ""} opciones={[["", "(sin decir)"], ...tablas.map((t) => [t.id, t.id] as const)]} alCambiar={(v) => poner({ tabla: v || undefined }, "tabla de la búsqueda")} />
          </>
        )}
        {f.tipo === "proceso" && (
          <>
            <Seleccion etiqueta={`Proceso (${id})`} valor={f.proceso} opciones={(esquema?.procesos ?? []).map((x) => [x.id, x.id] as const)} alCambiar={(v) => poner({ proceso: v, variables: {} }, "proceso")} />
            <CampoTexto etiqueta={`Variable de salida con el JSON (${id})`} valor={f.salida} alCambiar={(t) => poner({ salida: t || "JSON" }, "salida")} />
          </>
        )}
      </div>
      {f.tipo === "lista" && (
        <div className="inf-filtros">
          <span className="prop-ayuda">Filtros (las reglas de datos del rol se aplican siempre):</span>
          {f.filtros.map((x, i) => {
            const ponerFiltro = (c: Record<string, unknown>, que: string) => poner({ filtros: f.filtros.map((y, j) => (j === i ? { ...y, ...c } : y)) }, que);
            return (
              <div key={i} className="fila-controles">
                <select className="entrada" aria-label={`Campo del filtro ${i + 1} (${id})`} value={x.campo} onChange={(e) => ponerFiltro({ campo: e.target.value }, "filtro")}>
                  {[x.campo, ...campos.map((c) => c.id).filter((c) => c !== x.campo)].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select className="entrada" aria-label={`Operador del filtro ${i + 1} (${id})`} value={x.op} onChange={(e) => ponerFiltro({ op: e.target.value, ...(e.target.value === "empty" || e.target.value === "notEmpty" ? { valor: undefined } : {}) }, "filtro")}>
                  {OPERADORES.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
                {x.op !== "empty" && x.op !== "notEmpty" && <CampoFormula etiqueta={`Valor del filtro ${i + 1} (${id})`} valor={typeof x.valor === "string" ? x.valor : x.valor === undefined ? "" : JSON.stringify(x.valor)} alCambiar={(t) => ponerFiltro({ valor: t }, "filtro")} placeholder="param.desde" />}
                <button type="button" className="boton-icono" aria-label={`Quitar el filtro ${i + 1} (${id})`} onClick={() => poner({ filtros: f.filtros.filter((_, j) => j !== i) }, "quitar filtro")}>
                  <Trash2 size={12} />
                </button>
              </div>
            );
          })}
          <button type="button" className="boton-texto" disabled={!campos.length} onClick={() => poner({ filtros: [...f.filtros, { campo: campos[0]!.id, op: "eq", valor: "param.x" }] }, "filtro nuevo")}>
            <Plus size={12} /> Filtro
          </button>
        </div>
      )}
      {(f.tipo === "busqueda" || f.tipo === "proceso") && (
        <div className="inf-filtros">
          <span className="prop-ayuda">Variables de entrada (fórmulas con param, usuario y la sesión):</span>
          {[...new Set([...nombresVariables, ...Object.keys(variables)])].map((k) => (
            <CampoFormula key={k} etiqueta={`${k} (${id})`} valor={typeof variables[k] === "string" ? (variables[k] as string) : variables[k] === undefined ? "" : JSON.stringify(variables[k])} alCambiar={(t) => {
              const n = { ...variables } as Record<string, unknown>;
              if (t === undefined) delete n[k];
              else n[k] = t;
              poner({ variables: n }, `variable ${k}`);
            }} />
          ))}
        </div>
      )}
    </div>
  );
}

function EditorVariable(p: { id: string; v: VariableInforme; reinicios: (readonly [string, string])[]; alCambiar: (v: Record<string, unknown> | undefined, que: string) => void }) {
  const { id, v } = p;
  const acumulada = "calculo" in v;
  return (
    <div className="inf-tarjeta inf-variable" data-variable={id}>
      <div className="inf-rejilla">
        <span className="mono">var.{id}</span>
        <Seleccion
          etiqueta={`Clase (${id})`}
          valor={acumulada ? "acumulada" : "fila"}
          opciones={[
            ["fila", "Por fila"],
            ["acumulada", "Acumulada"],
          ]}
          alCambiar={(x) => p.alCambiar(x === "fila" ? { formula: acumulada ? (v.de ?? "#ID") : v.formula } : { calculo: "suma", de: acumulada ? v.de : v.formula, reinicio: "informe" }, "clase de variable")}
        />
        {!acumulada && <CampoFormula etiqueta={`Fórmula (${id})`} valor={v.formula} obligatoria alCambiar={(t) => t && p.alCambiar({ formula: t }, "fórmula")} placeholder="#CANT * #PRECIO" />}
        {acumulada && (
          <>
            <Seleccion
              etiqueta={`Cálculo (${id})`}
              valor={v.calculo}
              opciones={[
                ["suma", "Suma"],
                ["media", "Media"],
                ["cuenta", "Cuenta"],
                ["minimo", "Mínimo"],
                ["maximo", "Máximo"],
                ["distintos", "Distintos"],
              ]}
              alCambiar={(x) => p.alCambiar({ ...v, calculo: x }, "cálculo")}
            />
            <CampoFormula etiqueta={`De (${id})`} valor={v.de} alCambiar={(t) => p.alCambiar({ ...v, de: t }, "qué acumula")} placeholder="var.importe" />
            <Seleccion etiqueta={`Se reinicia (${id})`} valor={v.reinicio} opciones={p.reinicios} alCambiar={(x) => p.alCambiar({ ...v, reinicio: x }, "reinicio")} />
            <Casilla etiqueta="Corrida (saldo / suma y sigue)" valor={v.corrido} alCambiar={(x) => p.alCambiar({ ...v, corrido: x }, "corrida")} />
          </>
        )}
        <button type="button" className="boton-icono" aria-label={`Quitar la variable ${id}`} onClick={() => p.alCambiar(undefined, `quitar la variable ${id}`)}>
          <Trash2 size={12} />
        </button>
      </div>
    </div>
  );
}
