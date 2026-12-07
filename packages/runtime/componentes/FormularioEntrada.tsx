"use client";
/** Formulario de entrada: usuario y contraseña; si el usuario tiene varios roles, después elige uno. */
import { useActionState } from "react";
import { entrar, type EstadoEntrada } from "@/app/entrar/acciones";

export function FormularioEntrada({ volver }: { volver: string }) {
  const [estado, enviar, pendiente] = useActionState<EstadoEntrada, FormData>(entrar, null);

  if (estado?.paso === "rol") {
    return (
      <form action={enviar} className="entrada-form">
        <p>¿Con qué rol quieres entrar?</p>
        <input type="hidden" name="volver" value={volver} />
        {estado.roles.map((r) => (
          <button key={r.id} type="submit" name="rol" value={r.id} className="boton" disabled={pendiente}>
            {r.nombre}
          </button>
        ))}
      </form>
    );
  }

  return (
    <form action={enviar} className="entrada-form">
      <input type="hidden" name="volver" value={volver} />
      <label>
        Usuario
        <input name="usuario" autoComplete="username" required autoFocus defaultValue={estado?.usuario ?? ""} />
      </label>
      <label>
        Contraseña
        <input name="clave" type="password" autoComplete="current-password" required />
      </label>
      {estado?.mensaje && (
        <div className="aviso aviso-error" role="alert">
          {estado.mensaje}
        </div>
      )}
      <button type="submit" className="boton" disabled={pendiente}>
        {pendiente ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
