"use client";
/**
 * Botón que dispara una acción definida en la página. Solo envía identificadores (página, nodo, acción,
 * clave de la fila): el servidor relee la definición y la fila desde Velneo, así que el navegador no puede
 * cambiar qué se ejecuta ni con qué datos.
 */
import { useActionState } from "react";
import { ejecutarAccionFila, type EstadoAccion } from "@/app/acciones";

export function BotonAccion(props: { pagina: string; nodo: string; accion: string; clave: string; texto: string; activo?: boolean; camino?: string }) {
  const [estado, enviar, pendiente] = useActionState<EstadoAccion, FormData>(ejecutarAccionFila, null);
  return (
    <form action={enviar} className="accion-fila">
      <input type="hidden" name="pagina" value={props.pagina} />
      <input type="hidden" name="nodo" value={props.nodo} />
      <input type="hidden" name="accion" value={props.accion} />
      <input type="hidden" name="clave" value={props.clave} />
      <input type="hidden" name="camino" value={props.camino ?? ""} />
      <button type="submit" disabled={pendiente || props.activo === false} className="boton">
        {pendiente ? "Ejecutando…" : props.texto}
      </button>
      {estado?.avisos.map((a, i) => (
        <div key={i} className={`aviso aviso-${a.tipo}`} role={a.tipo === "error" ? "alert" : "status"}>
          {a.texto}
        </div>
      ))}
    </form>
  );
}
