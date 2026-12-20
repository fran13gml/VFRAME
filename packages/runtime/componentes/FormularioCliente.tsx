"use client";
/**
 * Parte de navegador de la ficha: el <form> con Guardar y Eliminar. Los campos los pinta el servidor dentro.
 * Señales: antesDeGuardar (se puede cancelar) → graba en el servidor → alGuardar; igual con eliminar.
 */
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { eliminarFormulario, guardarFormulario, type Aviso, type ConflictoFicha } from "@/app/acciones";
import { useEventos } from "./eventos/Anfitrion";
import { FichaCtx, leerFicha } from "./eventos/Ficha";
import { useNotificar } from "./eventos/Notificaciones";

interface Props {
  pagina: string;
  nodo: string;
  camino: string;
  alta: boolean;
  registro: Record<string, unknown> | null;
  tipos: Record<string, string>;
  textoGuardar: string;
  eliminar: { texto: string; confirmar: string } | null;
  soloLectura: boolean;
  /** Con unos Pasos dentro: «Finalizar» del último paso es el que guarda (no se pinta «Guardar»). */
  conPasos?: boolean;
  children: ReactNode;
}

export function FormularioCliente(p: Props) {
  const ev = useEventos();
  const notificar = useNotificar();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [ocupado, setOcupado] = useState<"guardar" | "eliminar" | null>(null);
  /** Campos que otra persona cambió mientras se editaba (concurrencia optimista). */
  const [conflictos, setConflictos] = useState<ConflictoFicha[]>([]);
  const senal = (s: string) => ({ control: p.nodo, senal: s });
  const ficha = useMemo(() => ({ leer: () => (form.current ? leerFicha(form.current, p.registro, p.tipos) : { ...(p.registro ?? {}) }), ocupado: ocupado !== null }), [p.registro, p.tipos, ocupado]);

  const datos = (forzar: string[] = []) => {
    const d = new FormData(form.current!);
    d.set("pagina", p.pagina);
    d.set("nodo", p.nodo);
    d.set("camino", p.camino);
    // Lo que se vio al abrir: el servidor solo graba lo que el usuario cambió y avisa si otra persona lo cambió también.
    if (p.registro) d.set("__original", JSON.stringify(p.registro));
    if (forzar.length) d.set("__forzar", forzar.join(","));
    return d;
  };

  /** Antes → servidor → después. `defecto` es el aviso si no hay manejador «después». */
  async function correr(tipo: "guardar" | "eliminar", forzar: string[] = []) {
    const [antes, despues, defecto] = tipo === "guardar" ? ["antesDeGuardar", "alGuardar", "Guardado"] : ["antesDeEliminar", "alEliminar", "Eliminado"];
    setOcupado(tipo);
    try {
      if (ev?.tiene(senal(antes!))) {
        const r = await ev.disparar(senal(antes!), ficha.leer());
        if (!r || r.cancelado || r.error) return;
      }
      const r = await (tipo === "guardar" ? guardarFormulario : eliminarFormulario)(datos(forzar));
      if (!r.ok) {
        setConflictos(r.conflictos ?? []);
        return setAvisos(r.avisos);
      }
      setAvisos([]);
      setConflictos([]);
      if (r.sinCambios) return notificar("No hay cambios que guardar", "info");
      router.refresh();
      if (ev?.tiene(senal(despues!))) await ev.disparar(senal(despues!), r.registro);
      // Abierta como ventana o panel («Abrir ficha de la rejilla», «Abrir objeto») y sin «después» propio:
      // guardar (o eliminar) acepta la ventana con el registro, como el formulario de Velneo.
      else if (ev?.ventana) ev.ventana.aceptar({ ...(r.registro ?? {}) });
      else notificar(defecto!, "exito");
    } catch (e) {
      setAvisos([{ tipo: "error", texto: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setOcupado(null);
    }
  }

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void correr("guardar");
  };

  return (
    <FichaCtx.Provider value={ficha}>
      <div className="ficha" data-nodo={p.nodo}>
        <form ref={form} onSubmit={enviar} className="ficha-form" aria-busy={ocupado !== null || undefined}>
          <div className="ficha-campos">{p.children}</div>
          {avisos.map((a, i) => (
            <div key={i} className={`aviso aviso-${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
              {a.texto}
            </div>
          ))}
          {conflictos.length > 0 && (
            <div className="ficha-conflicto" role="alert">
              <table>
                <caption>Cambios de otra persona</caption>
                <thead>
                  <tr>
                    <th scope="col">Campo</th>
                    <th scope="col">Antes</th>
                    <th scope="col">Ahora (otra persona)</th>
                    <th scope="col">Lo tuyo</th>
                  </tr>
                </thead>
                <tbody>
                  {conflictos.map((c) => (
                    <tr key={c.campo}>
                      <th scope="row">{c.etiqueta}</th>
                      <td>{c.antes}</td>
                      <td>{c.suyo}</td>
                      <td>{c.tuyo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="ficha-conflicto-botones">
                <button type="button" className="boton" disabled={ocupado !== null} onClick={() => void correr("guardar", conflictos.map((c) => c.campo))}>
                  Guardar lo mío
                </button>
                <button
                  type="button"
                  className="boton boton-secundario"
                  disabled={ocupado !== null}
                  onClick={() => {
                    // Se vuelve a cargar la ficha con los datos de ahora: se pierde lo escrito sin guardar.
                    setConflictos([]);
                    setAvisos([]);
                    router.refresh();
                  }}
                >
                  Quedarme con lo suyo (recargar)
                </button>
              </div>
            </div>
          )}
          <div className="ficha-botones">
            {!p.soloLectura && !p.conPasos && (
              <button type="submit" className="boton" disabled={ocupado !== null}>
                {ocupado === "guardar" ? "Guardando…" : p.alta ? `${p.textoGuardar} (alta)` : p.textoGuardar}
              </button>
            )}
            {p.eliminar && !p.alta && !p.soloLectura && (
              <button
                type="button"
                className="boton boton-peligro"
                disabled={ocupado !== null}
                onClick={async () => {
                  const seguro = ev ? await ev.preguntar(p.eliminar!.confirmar, p.eliminar!.texto, "Cancelar") : window.confirm(p.eliminar!.confirmar);
                  if (seguro) void correr("eliminar");
                }}
              >
                {ocupado === "eliminar" ? "Eliminando…" : p.eliminar.texto}
              </button>
            )}
          </div>
        </form>
      </div>
    </FichaCtx.Provider>
  );
}
