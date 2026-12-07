"use client";
/**
 * Parte de navegador de la ficha: el <form> con Guardar y Eliminar. Los campos los pinta el servidor dentro.
 * Solo envía identificadores (página, nodo, camino) y los valores de los controles.
 */
import { useActionState, type ReactNode } from "react";
import { eliminarFormulario, guardarFormulario, type EstadoAccion } from "@/app/acciones";

interface Props {
  pagina: string;
  nodo: string;
  camino: string;
  alta: boolean;
  textoGuardar: string;
  eliminar: { texto: string; confirmar: string } | null;
  soloLectura: boolean;
  children: ReactNode;
}

export function FormularioCliente(p: Props) {
  const [estadoG, guardar, guardando] = useActionState<EstadoAccion, FormData>(guardarFormulario, null);
  const [estadoE, eliminar, eliminando] = useActionState<EstadoAccion, FormData>(eliminarFormulario, null);
  const ocupado = guardando || eliminando;
  const avisos = [...(estadoG?.avisos ?? []), ...(estadoE?.avisos ?? [])];
  const ocultos = (
    <>
      <input type="hidden" name="pagina" value={p.pagina} />
      <input type="hidden" name="nodo" value={p.nodo} />
      <input type="hidden" name="camino" value={p.camino} />
    </>
  );
  return (
    <div className="ficha" data-nodo={p.nodo}>
      <form action={guardar} className="ficha-form" aria-busy={ocupado || undefined}>
        {ocultos}
        <div className="ficha-campos">{p.children}</div>
        {avisos.map((a, i) => (
          <div key={i} className={`aviso aviso-${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
            {a.texto}
          </div>
        ))}
        <div className="ficha-botones">
          {!p.soloLectura && (
            <button type="submit" className="boton" disabled={ocupado}>
              {guardando ? "Guardando…" : p.alta ? `${p.textoGuardar} (alta)` : p.textoGuardar}
            </button>
          )}
        </div>
      </form>
      {p.eliminar && !p.alta && !p.soloLectura && (
        <form
          action={eliminar}
          className="ficha-eliminar"
          onSubmit={(e) => {
            if (!window.confirm(p.eliminar!.confirmar)) e.preventDefault();
          }}
        >
          {ocultos}
          <button type="submit" className="boton boton-peligro" disabled={ocupado}>
            {eliminando ? "Eliminando…" : p.eliminar.texto}
          </button>
        </form>
      )}
    </div>
  );
}
