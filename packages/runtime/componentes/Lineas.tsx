"use client";
/**
 * Líneas de una ficha (plural) en el navegador: se editan en la propia rejilla, sin entrar en su ficha.
 *   · ✎ o doble clic en una celda: la fila pasa a edición (Intro guarda, Esc cancela, Tab avanza).
 *   · 🗑: confirmación en la propia fila.
 *   · «+ Añadir línea»: fila nueva al final.
 * Cada cambio se graba al momento (acciones guardarLinea / eliminarLinea, que lo comprueban todo) y la página se
 * refresca: así se ven los totales y lo que calculen los triggers de Velneo.
 */
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { eliminarLinea, guardarLinea } from "@/app/acciones";
import type { ColumnaVista, LineasCargadas } from "@/lib/lineas";
import { ComboCliente } from "./ControlesFicha";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

interface Edicion {
  /** null: línea nueva. */
  clave: string | null;
  valores: Record<string, string>;
  textos: Record<string, string>;
  foco?: string;
  /** Valores al empezar a editar (para saber qué tocó el usuario y si otra persona cambió la línea). */
  inicial: Record<string, string>;
  /** El usuario ya vio el conflicto y quiere quedarse con lo suyo. */
  forzar?: boolean;
}

const NUEVA = "\u0000nueva";

function aTextoControl(c: ColumnaVista, v: unknown): string {
  if (v === null || v === undefined) return "";
  if (c.tipo === "booleano") return v ? "1" : "";
  if (c.tipo === "numero") return c.buscador && (v === 0 || v === "0") ? "" : String(v).replace(".", ",");
  if (c.tipo === "fecha") return String(v).slice(0, 10);
  if (c.tipo === "fechaHora") return String(v).slice(0, 16);
  if (c.tipo === "hora") return String(v).slice(0, 5);
  return String(v);
}

function verCelda(c: ColumnaVista, v: unknown, texto: string | undefined): string {
  if (c.buscador) return texto ?? (v === null || v === undefined || v === 0 || v === "" ? "" : String(v));
  if (v === null || v === undefined || v === "") return "";
  switch (c.tipo) {
    case "numero":
      // Hasta sus decimales, sin ceros de relleno más allá de 2 (un precio con 6 decimales se ve 12,50).
      return Number(v).toLocaleString("es-ES", { minimumFractionDigits: Math.min(c.decimales, 2), maximumFractionDigits: c.decimales });
    case "booleano":
      return v ? "✓" : "";
    case "fecha": {
      const [a, m, d] = String(v).slice(0, 10).split("-");
      return a && m && d ? `${d}/${m}/${a}` : String(v);
    }
    case "fechaHora": {
      const s = String(v);
      const [a, m, d] = s.slice(0, 10).split("-");
      return a && m && d ? `${d}/${m}/${a} ${s.slice(11, 16)}` : s;
    }
    default:
      return String(v);
  }
}

export function LineasCliente(p: {
  pagina: string;
  nodo: string;
  camino: string;
  titulo: string;
  datos: LineasCargadas;
  permitirAlta: boolean;
  permitirEditar: boolean;
  permitirEliminar: boolean;
  confirmarEliminar: string;
  diseno: boolean;
}) {
  const router = useRouter();
  const ev = useEventos();
  const ficha = useFicha();
  const [ed, setEd] = useState<Edicion | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tabla = useRef<HTMLTableElement>(null);
  const cols = p.datos.columnas;
  const editables = cols.some((c) => c.editable);
  const sinCabecera = p.datos.enlace === null;

  // Al editar, el foco a la celda pedida (o la primera editable).
  useEffect(() => {
    if (!ed) return;
    const fila = tabla.current?.querySelector<HTMLElement>(`tr[data-linea="${ed.clave ?? NUEVA}"]`);
    const el = fila?.querySelector<HTMLElement>(ed.foco ? `[data-col="${ed.foco}"] input` : "[data-col] input");
    el?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ed?.clave, ed === null]);

  const editar = (clave: string | null, foco?: string) => {
    if (ocupado || p.diseno) return;
    setBorrando(null);
    setError(null);
    const f = clave === null ? null : p.datos.filas.find((x) => x.clave === clave);
    const valores = Object.fromEntries(cols.map((c) => [c.campo, f ? aTextoControl(c, f.valores[c.campo]) : ""]));
    setEd({
      clave,
      valores,
      inicial: valores,
      textos: { ...(f?.textos ?? {}) },
      ...(foco ? { foco } : {}),
    });
  };

  const despues = () => {
    router.refresh();
    void ev?.disparar({ control: p.nodo, senal: "alCambiarLineas" }, ficha?.leer() ?? null);
  };

  const guardar = async () => {
    if (!ed || ocupado) return;
    setOcupado(true);
    const valores = Object.fromEntries(cols.filter((c) => c.editable).map((c) => [c.campo, ed.valores[c.campo] ?? ""]));
    const originales = ed.clave === null ? undefined : Object.fromEntries(Object.keys(valores).map((k) => [k, ed.inicial[k] ?? ""]));
    const r = await guardarLinea({ pagina: p.pagina, nodo: p.nodo, camino: p.camino, clave: ed.clave, valores, ...(originales ? { originales } : {}), ...(ed.forzar ? { forzar: true } : {}) }).catch(
      () => ({ ok: false as const, mensaje: "No se pudo guardar la línea" }),
    );
    setOcupado(false);
    if (!r.ok) {
      if ("conflicto" in r && r.conflicto) {
        // Otra persona cambió la línea: se recargan los datos de debajo y el siguiente «Guardar» se queda con lo del usuario.
        setEd((x) => (x ? { ...x, forzar: true } : x));
        router.refresh();
      }
      return setError(r.mensaje);
    }
    setEd(null);
    setError(null);
    despues();
  };

  const eliminar = async (clave: string) => {
    setOcupado(true);
    const r = await eliminarLinea({ pagina: p.pagina, nodo: p.nodo, camino: p.camino, clave }).catch(() => ({ ok: false as const, mensaje: "No se pudo eliminar la línea" }));
    setOcupado(false);
    setBorrando(null);
    if (!r.ok) return setError(r.mensaje);
    setError(null);
    despues();
  };

  const teclas = (e: KeyboardEvent) => {
    // Intro no envía la ficha: guarda la línea. Esc la deja como estaba.
    if (e.key === "Enter" && !(e.target as HTMLElement).closest(".vf-combo.abierto")) {
      e.preventDefault();
      void guardar();
    } else if (e.key === "Escape" && !(e.target as HTMLElement).closest(".vf-combo.abierto")) {
      e.preventDefault();
      setEd(null);
      setError(null);
    }
  };

  const poner = (campo: string, v: string, texto?: string) => setEd((x) => (x ? { ...x, valores: { ...x.valores, [campo]: v }, textos: texto === undefined ? x.textos : { ...x.textos, [campo]: texto } } : x));

  const control = (c: ColumnaVista, i: number) => {
    const v = ed!.valores[c.campo] ?? "";
    const comun = { "aria-label": c.titulo };
    if (c.buscador)
      return (
        <ComboCliente
          id={`l-${p.nodo}-${c.campo}`}
          pagina={p.pagina}
          nodo={p.nodo}
          camino={p.camino}
          campo={c.campo}
          columna={i}
          sinNombre
          valor={v}
          textoValor={ed!.textos[c.campo] ?? v}
          opciones={[]}
          hayMas
          deDatos
          dependencias={[]}
          obligatorio={false}
          permitirVacio
          marcador="Código o nombre…"
          alElegir={(val, txt) => poner(c.campo, val, txt)}
        />
      );
    if (c.tipo === "booleano") return <input type="checkbox" {...comun} checked={v === "1"} onChange={(e) => poner(c.campo, e.target.checked ? "1" : "")} />;
    const tipo = ({ fecha: "date", fechaHora: "datetime-local", hora: "time" } as Record<string, string>)[c.tipo] ?? "text";
    return (
      <input
        {...comun}
        type={tipo}
        className={c.tipo === "numero" ? "numero" : undefined}
        inputMode={c.tipo === "numero" ? (c.decimales > 0 ? "decimal" : "numeric") : undefined}
        maxLength={c.tipo === "texto" && c.longitud > 0 ? c.longitud : undefined}
        value={v}
        onChange={(e) => poner(c.campo, e.target.value)}
      />
    );
  };

  const acciones = (clave: string | null) => {
    const enEdicion = ed && (ed.clave ?? NUEVA) === (clave ?? NUEVA);
    if (enEdicion)
      return (
        <>
          <button type="button" className="vf-linea-boton ok" title="Guardar la línea (Intro)" aria-label="Guardar la línea" disabled={ocupado} onClick={() => void guardar()}>
            <Check size={15} />
          </button>
          <button type="button" className="vf-linea-boton" title="Cancelar (Esc)" aria-label="Cancelar" disabled={ocupado} onClick={() => (setEd(null), setError(null))}>
            <X size={15} />
          </button>
        </>
      );
    if (clave === null) return null;
    if (borrando === clave)
      return (
        <span className="vf-linea-confirmar" role="alert">
          {p.confirmarEliminar}
          <button type="button" className="vf-linea-boton peligro" disabled={ocupado} onClick={() => void eliminar(clave)}>
            Eliminar
          </button>
          <button type="button" className="vf-linea-boton" onClick={() => setBorrando(null)}>
            No
          </button>
        </span>
      );
    return (
      <>
        {p.permitirEditar && editables && (
          <button type="button" className="vf-linea-boton" title="Editar la línea" aria-label="Editar la línea" disabled={ocupado || !!ed} onClick={() => editar(clave)}>
            <Pencil size={14} />
          </button>
        )}
        {p.permitirEliminar && (
          <button type="button" className="vf-linea-boton" title="Eliminar la línea" aria-label="Eliminar la línea" disabled={ocupado || !!ed} onClick={() => setBorrando(clave)}>
            <Trash2 size={14} />
          </button>
        )}
      </>
    );
  };

  const conAcciones = (p.permitirEditar && editables) || p.permitirEliminar || p.permitirAlta;
  const hayTotales = Object.keys(p.datos.totales).length > 0;
  const filaEdicion = (clave: string | null, f?: LineasCargadas["filas"][number]) => (
    <tr key={clave ?? NUEVA} data-linea={clave ?? NUEVA} className="editando" onKeyDown={teclas}>
      {cols.map((c, i) => (
        <td key={c.campo} data-col={c.campo} className={c.tipo === "numero" && !c.buscador ? "numero" : undefined}>
          {c.editable ? control(c, i) : verCelda(c, f?.valores[c.campo], f?.textos[c.campo])}
        </td>
      ))}
      {conAcciones && <td className="vf-linea-acciones">{acciones(clave)}</td>}
    </tr>
  );

  return (
    <div className="vf-lineas-caja" data-lineas={p.datos.filas.length}>
      {p.titulo && <h3 className="vf-lineas-titulo">{p.titulo}</h3>}
      <div className="vf-lineas-scroll">
        <table ref={tabla} className="vf-lineas-tabla">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.campo} scope="col" className={c.tipo === "numero" && !c.buscador ? "numero" : undefined} style={c.ancho ? { width: c.ancho } : undefined}>
                  {c.titulo}
                </th>
              ))}
              {conAcciones && (
                <th scope="col" className="vf-linea-acciones">
                  <span className="sr-only">Acciones</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {p.datos.filas.map((f) =>
              ed && ed.clave === f.clave ? (
                filaEdicion(f.clave, f)
              ) : (
                <tr key={f.clave} data-linea={f.clave} className={borrando === f.clave ? "borrando" : undefined}>
                  {cols.map((c) => (
                    <td
                      key={c.campo}
                      data-col={c.campo}
                      className={c.tipo === "numero" && !c.buscador ? "numero" : undefined}
                      onDoubleClick={() => p.permitirEditar && c.editable && !ed && editar(f.clave, c.campo)}
                    >
                      {verCelda(c, f.valores[c.campo], f.textos[c.campo])}
                    </td>
                  ))}
                  {conAcciones && <td className="vf-linea-acciones">{acciones(f.clave)}</td>}
                </tr>
              ),
            )}
            {ed && ed.clave === null && filaEdicion(null)}
            {p.datos.filas.length === 0 && !(ed && ed.clave === null) && (
              <tr className="vacia">
                <td colSpan={cols.length + (conAcciones ? 1 : 0)}>{sinCabecera ? "Guarda la ficha para añadir líneas." : p.datos.error ? "" : "Sin líneas."}</td>
              </tr>
            )}
          </tbody>
          {hayTotales && (
            <tfoot>
              <tr>
                {cols.map((c, i) => (
                  <td key={c.campo} className={c.tipo === "numero" || c.total ? "numero" : undefined}>
                    {p.datos.totales[c.campo] ?? (i === 0 ? <span className="vf-lineas-total-etq">Total</span> : "")}
                  </td>
                ))}
                {conAcciones && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {(error || p.datos.error) && (
        <p className="vf-lineas-error" role="alert">
          {error ?? p.datos.error}
        </p>
      )}
      <div className="vf-lineas-pie">
        {p.permitirAlta && !sinCabecera && (
          <button type="button" className="vf-lineas-anadir" disabled={ocupado || !!ed} onClick={() => editar(null)}>
            <Plus size={15} /> Añadir línea
          </button>
        )}
        {p.datos.hayMas && <span className="vf-lineas-nota">Se muestran las primeras {p.datos.filas.length} líneas.</span>}
      </div>
    </div>
  );
}

