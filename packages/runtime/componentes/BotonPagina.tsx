"use client";
/** Botón de página: ejecuta sus acciones en el servidor (que vuelve a comprobar permisos). */
import { useActionState } from "react";
import { ejecutarBoton, type EstadoAccion } from "@/app/acciones";

export function BotonPagina(p: { pagina: string; nodo: string; camino: string; texto: string; variante: string; confirmar?: string; activo: boolean; clases: string }) {
  const [estado, enviar, pendiente] = useActionState<EstadoAccion, FormData>(ejecutarBoton, null);
  return (
    <form
      action={enviar}
      className={`boton-pagina ${p.clases}`}
      data-nodo={p.nodo}
      onSubmit={(e) => {
        if (p.confirmar && !window.confirm(p.confirmar)) e.preventDefault();
      }}
    >
      <input type="hidden" name="pagina" value={p.pagina} />
      <input type="hidden" name="nodo" value={p.nodo} />
      <input type="hidden" name="camino" value={p.camino} />
      <button type="submit" className={`boton boton-${p.variante}`} disabled={pendiente || !p.activo}>
        {pendiente ? "…" : p.texto}
      </button>
      {estado?.avisos.map((a, i) => (
        <div key={i} className={`aviso aviso-${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
          {a.texto}
        </div>
      ))}
    </form>
  );
}
