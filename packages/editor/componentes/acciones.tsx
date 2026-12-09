"use client";
/**
 * Editor de listas de acciones (alPulsar, alGuardar…): cada acción con sus campos, ligados al esquema
 * (variables del proceso, parámetros de la página destino) y acciones anidadas para siOk / siError.
 */
import type { TablaEsquema } from "@velneo-builder/conector";
import { EDITOR_ACCIONES, parametrosRuta, type Accion, type ContextoDatos, type Pagina } from "@velneo-builder/modelo";
import { ChevronDown, ChevronRight, CircleCheck, CircleX } from "lucide-react";
import { useState } from "react";
import { BotonesFila, EntradaFormula, Fila, mover, Selector } from "./controles";
import { useEditor } from "./estado";

const NUEVA: Record<Accion["accion"], () => Accion> = {
  ejecutarProceso: () => ({ accion: "ejecutarProceso", proceso: "" }),
  aviso: () => ({ accion: "aviso", tipo: "exito", texto: "'Hecho'" }),
  navegar: () => ({ accion: "navegar", pagina: "" }),
  refrescar: () => ({ accion: "refrescar" }),
};

function resumen(a: Accion): string {
  switch (a.accion) {
    case "ejecutarProceso":
      return `Proceso ${a.proceso || "…"}`;
    case "aviso":
      return `Aviso: ${a.texto}`;
    case "navegar":
      return `Ir a ${a.pagina || "…"}`;
    case "refrescar":
      return a.fuentes?.length ? `Refrescar ${a.fuentes.join(", ")}` : "Refrescar datos";
  }
}

export function EditorAcciones(p: { acciones: Accion[]; contexto: ContextoDatos; tabla: TablaEsquema | null; pagina: Pagina; alCambiar: (l: Accion[]) => void; nivel?: number }) {
  const [abierto, setAbierto] = useState<number | null>(p.acciones.length === 1 ? 0 : null);
  const [tipoNueva, setTipoNueva] = useState<string>("");
  const { app } = useEditor();
  return (
    <div className={`acciones ${p.nivel ? "acciones-anidadas" : ""}`}>
      {p.acciones.map((a, i) => {
        const info = EDITOR_ACCIONES.find((x) => x.accion === a.accion);
        return (
          <div className="tarjeta-lista" key={i}>
            <div className="tarjeta-cabecera">
              <button type="button" className="boton-plegar" onClick={() => setAbierto(abierto === i ? null : i)}>
                {abierto === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span className="accion-numero">{i + 1}</span>
                <span className="accion-resumen" title={info?.ayuda}>
                  {resumen(a)}
                </span>
              </button>
              <BotonesFila indice={i} total={p.acciones.length} mover={(de, aa) => p.alCambiar(mover(p.acciones, de, aa))} quitar={() => p.alCambiar(p.acciones.filter((_, j) => j !== i))} />
            </div>
            {abierto === i && <CuerpoAccion accion={a} contexto={p.contexto} tabla={p.tabla} pagina={p.pagina} nivel={p.nivel ?? 0} alCambiar={(n) => p.alCambiar(p.acciones.map((x, j) => (j === i ? n : x)))} />}
          </div>
        );
      })}
      <div className="anadir-accion">
        <Selector
          opciones={EDITOR_ACCIONES.map((x) => ({ valor: x.accion, etiqueta: x.nombre }))}
          valor={tipoNueva || undefined}
          vacio="+ Añadir acción…"
          alCambiar={(v) => {
            if (!v) return;
            let nueva = NUEVA[v as Accion["accion"]]();
            // «Navegar» nace apuntando a otra página (la primera que no sea esta): casi nunca se navega a la misma.
            if (nueva.accion === "navegar") {
              const otra = app.paginas.find((x) => x.id !== p.pagina.id) ?? app.paginas[0];
              if (otra) nueva = { ...nueva, pagina: otra.id };
            }
            p.alCambiar([...p.acciones, nueva]);
            setAbierto(p.acciones.length);
            setTipoNueva("");
          }}
        />
      </div>
    </div>
  );
}

function CuerpoAccion(p: { accion: Accion; contexto: ContextoDatos; tabla: TablaEsquema | null; pagina: Pagina; nivel: number; alCambiar: (a: Accion) => void }) {
  const { app, esquema } = useEditor();
  const a = p.accion;
  const formula = (valor: unknown, alCambiar: (t: string) => void) => (
    <EntradaFormula valor={typeof valor === "string" ? valor : valor === undefined || valor === null ? "" : String(valor)} tabla={p.tabla} pagina={p.pagina} alCambiar={alCambiar} />
  );

  switch (a.accion) {
    case "ejecutarProceso": {
      const proc = esquema?.procesos.find((x) => x.id === a.proceso);
      const variables = (proc?.variables ?? []).filter((v) => v.id !== "FWK_USUARIO");
      const args = a.argumentos ?? {};
      return (
        <div className="tarjeta-cuerpo">
          <Fila etiqueta="Proceso" requerida>
            <Selector opciones={(esquema?.procesos ?? []).map((x) => ({ valor: x.id, etiqueta: x.id }))} valor={a.proceso || undefined} vacio="Elige un proceso…" alCambiar={(v) => p.alCambiar({ ...a, proceso: v ?? "" })} />
          </Fila>
          {proc?.variables.some((v) => v.id === "FWK_USUARIO") && <div className="prop-ayuda">FWK_USUARIO se rellena solo con el usuario de la sesión.</div>}
          {variables.map((v) => (
            <Fila key={v.id} etiqueta={`${v.id}`} ayuda={v.tipo} ancho>
              {formula(args[v.id], (t) => {
                const n = { ...args };
                if (t === "") delete n[v.id];
                else n[v.id] = t;
                p.alCambiar({ ...a, argumentos: Object.keys(n).length ? n : undefined } as Accion);
              })}
            </Fila>
          ))}
          <Fila etiqueta="Guardar resultado como" ayuda="Para usar después resultado.<nombre>.variables.X">
            <input className="entrada entrada-mono" value={a.resultado ?? ""} placeholder="(no se guarda)" onChange={(e) => p.alCambiar({ ...a, resultado: e.target.value || undefined } as Accion)} />
          </Fila>
          {p.nivel < 2 && (
            <>
              <div className="subtitulo-acciones">
                <CircleCheck size={13} /> Si va bien
              </div>
              <EditorAcciones acciones={a.siOk ?? []} contexto={p.contexto} tabla={p.tabla} pagina={p.pagina} nivel={p.nivel + 1} alCambiar={(l) => p.alCambiar({ ...a, siOk: l.length ? l : undefined } as Accion)} />
              <div className="subtitulo-acciones">
                <CircleX size={13} /> Si falla <span className="prop-ayuda">(error.mensaje)</span>
              </div>
              <EditorAcciones acciones={a.siError ?? []} contexto={p.contexto} tabla={p.tabla} pagina={p.pagina} nivel={p.nivel + 1} alCambiar={(l) => p.alCambiar({ ...a, siError: l.length ? l : undefined } as Accion)} />
            </>
          )}
        </div>
      );
    }
    case "aviso":
      return (
        <div className="tarjeta-cuerpo">
          <Fila etiqueta="Tipo">
            <Selector
              opciones={[
                { valor: "exito", etiqueta: "Éxito" },
                { valor: "info", etiqueta: "Información" },
                { valor: "aviso", etiqueta: "Aviso" },
                { valor: "error", etiqueta: "Error" },
              ]}
              valor={a.tipo ?? "info"}
              alCambiar={(v) => p.alCambiar({ ...a, tipo: (v ?? "info") as "info" })}
            />
          </Fila>
          <Fila etiqueta="Texto" ayuda="Fórmula: los textos fijos van entre comillas ('Guardado ' + #ID)." ancho>
            {formula(a.texto, (t) => p.alCambiar({ ...a, texto: t }))}
          </Fila>
        </div>
      );
    case "navegar": {
      const destino = app.paginas.find((x) => x.id === a.pagina);
      const params = destino ? parametrosRuta(destino.ruta) : [];
      const valores = a.parametros ?? {};
      return (
        <div className="tarjeta-cuerpo">
          <Fila etiqueta="Página" requerida>
            <Selector opciones={app.paginas.map((x) => ({ valor: x.id, etiqueta: `${x.titulo ?? x.id} · ${x.ruta}` }))} valor={a.pagina || undefined} vacio="Elige una página…" alCambiar={(v) => p.alCambiar({ ...a, pagina: v ?? "" })} />
          </Fila>
          {params.map((k) => (
            <Fila key={k} etiqueta={`Parámetro ${k}`} ayuda={destino!.ruta.includes(`:${k}?`) ? "Opcional" : "Obligatorio"} ancho>
              {formula(valores[k], (t) => {
                const n = { ...valores };
                if (t === "") delete n[k];
                else n[k] = t;
                p.alCambiar({ ...a, parametros: Object.keys(n).length ? n : undefined } as Accion);
              })}
            </Fila>
          ))}
        </div>
      );
    }
    case "refrescar":
      return (
        <div className="tarjeta-cuerpo">
          <Fila etiqueta="Fuentes" ayuda="Vacío = todas las de la página.">
            <div className="chips">
              {Object.keys(p.pagina.fuentes ?? {}).map((f) => {
                const sel = a.fuentes?.includes(f) ?? false;
                return (
                  <button
                    key={f}
                    type="button"
                    className={`chip ${sel ? "activo" : ""}`}
                    onClick={() => {
                      const l = sel ? (a.fuentes ?? []).filter((x) => x !== f) : [...(a.fuentes ?? []), f];
                      p.alCambiar({ ...a, fuentes: l.length ? l : undefined } as Accion);
                    }}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </Fila>
        </div>
      );
  }
}

