"use client";
/**
 * Controles de los comandos de objetos (OBJETOS-Y-VENTANAS.md): las entradas y salidas se leen de la interfaz del
 * objeto (variables marcadas como entrada / salida de la página, variables del proceso o de la búsqueda), así que el
 * editor ofrece exactamente lo que el objeto acepta y devuelve, con su tipo.
 */
import {
  describirTipo,
  interfazObjeto,
  manejadoresObjeto,
  objetoDe,
  subramasDe,
  type DeclaracionVariable,
  type Instruccion,
  type InterfazObjeto,
  type TipoVariable,
} from "@velneo-builder/modelo";
import { Plus } from "lucide-react";
import { Fila, EntradaFormula, Selector, type EntornoProp } from "./controles";
import { useEditor } from "./estado";

type Comun = Parameters<typeof Fila>[0] extends infer F
  ? Omit<F & object, "children">
  : never;
const subramas = (x: Instruccion) => subramasDe(x).map((y) => y.lista);

/** La interfaz del objeto que nombra la instrucción (o el manejador de objeto de su prop `manejador`). */
export function useInterfaz(
  entorno: EntornoProp,
  deManejador: boolean,
): { ifz: InterfazObjeto | null; nombre: string; tipo: string } {
  const { app, esquema } = useEditor();
  let i = entorno.hermanas as Instruccion;
  if (deManejador) {
    const h = typeof i.manejador === "string" ? i.manejador : "";
    const crea = entorno.manejador
      ? manejadoresObjeto(
          entorno.pagina.manejadores?.[entorno.manejador]?.instrucciones ?? [],
          subramas,
        ).get(h)
      : undefined;
    if (!crea) return { ifz: null, nombre: "", tipo: "" };
    i = crea;
  }
  const o = objetoDe(i);
  return {
    ifz: o.id ? interfazObjeto(o.tipo, o.id, app.paginas, esquema) : null,
    nombre: o.id,
    tipo: o.tipo,
  };
}

/** Entradas: una fila por cada entrada del objeto (las obligatorias, marcadas), con su fórmula. */
export function EditorEntradasObjeto(p: {
  valor: unknown;
  entorno: EntornoProp;
  comun: Comun;
  alCambiar: (v: unknown) => void;
}) {
  const { ifz, nombre, tipo } = useInterfaz(p.entorno, false);
  const actual = (p.valor as Record<string, unknown> | undefined) ?? {};
  if (!nombre) return null;
  const ajenas = Object.keys(actual).filter(
    (k) => !ifz?.entradas.some((e) => e.nombre === k),
  );
  const filas = [
    ...(ifz?.entradas ?? []),
    ...ajenas.map((k) => ({ nombre: k, tipo: "?", obligatoria: false })),
  ];
  return (
    <Fila {...p.comun} ancho>
      {ifz && ifz.entradas.length === 0 && (
        <div className="prop-ayuda">
          {tipo === "pagina"
            ? `La página ${nombre} no tiene entradas: marca alguna de sus variables como «Entrada».`
            : `${nombre} no tiene variables.`}
        </div>
      )}
      {filas.map((e) => (
        <div key={e.nombre} className="argumento">
          <span
            className="argumento-nombre"
            title={`${e.tipo}${"parametroRuta" in e && e.parametroRuta ? " · parámetro de la ruta" : ""}`}
          >
            {e.nombre}
            {e.obligatoria && <span className="prop-requerida">*</span>}
          </span>
          <EntradaFormula
            titulo={`${nombre} · ${e.nombre}`}
            valor={
              typeof actual[e.nombre] === "string"
                ? (actual[e.nombre] as string)
                : actual[e.nombre] === undefined
                  ? ""
                  : String(actual[e.nombre])
            }
            tabla={p.entorno.tabla}
            pagina={p.entorno.pagina}
            {...(p.entorno.extra ? { extra: p.entorno.extra } : {})}
            placeholder={e.obligatoria ? "obligatoria" : "sin dar"}
            alCambiar={(t) => {
              const n = { ...actual };
              if (t === "") delete n[e.nombre];
              else n[e.nombre] = t;
              p.alCambiar(n);
            }}
          />
        </div>
      ))}
    </Fila>
  );
}

/** Salidas: para cada salida del objeto, en qué variable local se guarda (o crearla con su tipo en un clic). */
export function EditorSalidasObjeto(p: {
  valor: unknown;
  entorno: EntornoProp;
  comun: Comun;
  alCambiar: (v: unknown) => void;
}) {
  const { hacer } = useEditor();
  const { ifz, nombre, tipo } = useInterfaz(p.entorno, false);
  const actual = (p.valor as Record<string, string> | undefined) ?? {};
  if (!nombre) return null;
  const pagina = p.entorno.pagina;
  const idM = p.entorno.manejador;
  const locales: Record<string, DeclaracionVariable> =
    (idM && pagina.manejadores?.[idM]?.variables) || {};
  const dePagina: Record<string, DeclaracionVariable> = pagina.variables ?? {};
  const opciones = [
    ...Object.entries(locales).map(([k, d]) => ({
      valor: k,
      etiqueta: `${k} · ${describirTipo(d)}`,
    })),
    ...Object.entries(dePagina).map(([k, d]) => ({
      valor: k,
      etiqueta: `${k} · ${describirTipo(d)} (página)`,
    })),
  ];
  const poner = (k: string, v: string | undefined) => {
    const n = { ...actual };
    if (v) n[k] = v;
    else delete n[k];
    p.alCambiar(n);
  };
  return (
    <Fila {...p.comun} ancho>
      {ifz && ifz.salidas.length === 0 && tipo === "pagina" && (
        <div className="prop-ayuda">
          La página {nombre} no devuelve nada: marca alguna de sus variables
          como «Salida».
        </div>
      )}
      {(ifz?.salidas ?? []).map((s) => {
        const libre = !(s.nombre in locales) && !(s.nombre in dePagina);
        return (
          <div key={s.nombre} className="argumento">
            <span className="argumento-nombre" title={s.tipo}>
              {s.nombre}
            </span>
            <Selector
              opciones={opciones}
              valor={actual[s.nombre]}
              vacio="no recoger"
              alCambiar={(v) => poner(s.nombre, v)}
            />
            {!actual[s.nombre] && libre && idM && (
              <button
                type="button"
                className="boton-icono"
                title={`Crear la variable local ${s.nombre} (${s.tipo}) y guardar ahí`}
                onClick={() => {
                  const decl = {
                    tipo: (s.tipo === "?" ? "texto" : s.tipo) as TipoVariable,
                  } as DeclaracionVariable;
                  hacer(
                    {
                      op: "cambiarPagina",
                      pagina: pagina.id,
                      ruta: ["manejadores", idM, "variables", s.nombre],
                      valor: decl,
                    },
                    `Declarar ${s.nombre}`,
                  );
                  poner(s.nombre, s.nombre);
                }}
              >
                <Plus size={13} />
              </button>
            )}
          </div>
        );
      })}
    </Fila>
  );
}

/** Manejador de objeto: los creados en este manejador de evento («Crear manejador de objeto» o «Abrir objeto» con nombre). */
export function SelectorManejadorObjeto(p: {
  valor: unknown;
  entorno: EntornoProp;
  comun: Comun;
  alCambiar: (v: unknown) => void;
}) {
  const idM = p.entorno.manejador;
  const creados = idM
    ? [
        ...manejadoresObjeto(
          p.entorno.pagina.manejadores?.[idM]?.instrucciones ?? [],
          subramas,
        ).entries(),
      ]
    : [];
  return (
    <Fila {...p.comun}>
      <Selector
        opciones={creados.map(([k, i]) => {
          const o = objetoDe(i);
          return {
            valor: k,
            etiqueta: `${k} · ${o.tipo === "pagina" ? "página" : o.tipo} ${o.id}`,
          };
        })}
        valor={typeof p.valor === "string" && p.valor ? p.valor : undefined}
        vacio="Elige un manejador de objeto…"
        alCambiar={(v) => p.alCambiar(v ?? "")}
      />
      {creados.length === 0 && (
        <div className="prop-ayuda">
          Primero, «Crear manejador de objeto» en este manejador.
        </div>
      )}
    </Fila>
  );
}

/** Variable del objeto: sus entradas (Set) o sus salidas (Get), con su tipo. */
export function SelectorVariableObjeto(p: {
  valor: unknown;
  sentido: "entrada" | "salida";
  entorno: EntornoProp;
  comun: Comun;
  alCambiar: (v: unknown) => void;
}) {
  const { ifz, nombre } = useInterfaz(p.entorno, true);
  const lista =
    p.sentido === "entrada" ? (ifz?.entradas ?? []) : (ifz?.salidas ?? []);
  if (!ifz) {
    return (
      <Fila {...p.comun}>
        <input
          className="entrada entrada-mono"
          value={typeof p.valor === "string" ? p.valor : ""}
          placeholder="VARIABLE"
          onChange={(e) => p.alCambiar(e.target.value)}
        />
      </Fila>
    );
  }
  return (
    <Fila {...p.comun}>
      <Selector
        opciones={lista.map((v) => ({
          valor: v.nombre,
          etiqueta: `${v.nombre} · ${v.tipo}`,
        }))}
        valor={typeof p.valor === "string" && p.valor ? p.valor : undefined}
        vacio={`Elige ${p.sentido === "entrada" ? "una entrada" : "una salida"} de ${nombre}…`}
        alCambiar={(v) => p.alCambiar(v ?? "")}
      />
    </Fila>
  );
}
