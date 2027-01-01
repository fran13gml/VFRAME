"use client";
/**
 * Notificaciones (comando «Notificación»): avisos breves en una esquina que se van solos. Viven en el layout,
 * así que siguen visibles aunque el manejador navegue a otra página.
 */
import { anotarErrorNavegador } from "@/lib/errores-navegador";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

export type TipoAviso = "info" | "exito" | "aviso" | "error";
interface Notificacion {
  id: number;
  texto: string;
  tipo: TipoAviso;
}

const Ctx = createContext<(texto: string, tipo: TipoAviso) => void>(() => {});
export const useNotificar = () => useContext(Ctx);

let siguiente = 1;

export function Notificaciones({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Notificacion[]>([]);
  const quitar = useCallback((id: number) => setLista((l) => l.filter((n) => n.id !== id)), []);
  const notificar = useCallback(
    (texto: string, tipo: TipoAviso) => {
      if (!texto) return;
      if (tipo === "error") anotarErrorNavegador(texto);
      const id = siguiente++;
      setLista((l) => [...l.slice(-4), { id, texto, tipo }]);
      setTimeout(() => quitar(id), tipo === "error" ? 9000 : 4500);
    },
    [quitar],
  );
  return (
    <Ctx.Provider value={notificar}>
      {children}
      <div className="notificaciones" aria-live="polite">
        {lista.map((n) => (
          <div key={n.id} className={`notificacion aviso-${n.tipo}`} role={n.tipo === "error" ? "alert" : "status"}>
            <span>{n.texto}</span>
            <button type="button" className="enlace" aria-label="Cerrar" onClick={() => quitar(n.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
