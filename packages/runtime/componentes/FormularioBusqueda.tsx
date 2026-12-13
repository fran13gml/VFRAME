"use client";
/**
 * Formulario de búsqueda (FILTROS-REJILLA §8): pide las variables de un objeto búsqueda de Velneo.
 * Se busca con Intro (como en Velneo) desde cualquier campo; «Buscar» es de apoyo. Los valores van a la URL
 * (`<fuente>.var.<VARIABLE>`) y el servidor los convierte, valida y añade las variables fijas.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { camposDe, paramBuscar, paramRejilla, paramVariable, type CampoBusqueda, type ElementoBusqueda } from "@velneo-builder/modelo";

export function FormularioBusqueda(p: { fuente: string; elementos: ElementoBusqueda[]; valores: Record<string, string>; avisos: string[] }) {
  const router = useRouter();
  const ruta = usePathname();
  const sp = useSearchParams();
  const [pendiente, iniciar] = useTransition();
  const [v, setV] = useState(p.valores);
  useEffect(() => setV(p.valores), [p.valores]);

  const ir = (valores: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    for (const c of camposDe(p.elementos)) {
      const k = paramVariable(p.fuente, c.variable);
      const x = (valores[c.variable] ?? "").trim();
      if (x) q.set(k, x);
      else q.set(k, ""); // vacía a propósito: no usa el valor inicial (el servidor no la envía a Velneo)
    }
    q.set(paramBuscar(p.fuente), "1");
    q.delete(paramRejilla.pagina(p.fuente));
    iniciar(() => router.push(`${ruta}?${q.toString()}`, { scroll: false }));
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    ir(v);
  };
  const poner = (id: string, x: string) => setV((a) => ({ ...a, [id]: x }));

  const control = (c: CampoBusqueda, etiqueta: string) => {
    const comun = { id: `bus-${p.fuente}-${c.variable}`, "aria-label": etiqueta, value: v[c.variable] ?? "", required: c.obligatoria, className: "entrada-filtro" };
    switch (c.control) {
      case "numero":
        return <input {...comun} inputMode="decimal" onChange={(e) => poner(c.variable, e.target.value)} />;
      case "fecha":
        return <input {...comun} type="date" onChange={(e) => poner(c.variable, e.target.value)} />;
      case "fechaHora":
        return <input {...comun} type="datetime-local" onChange={(e) => poner(c.variable, e.target.value)} />;
      case "hora":
        return <input {...comun} type="time" onChange={(e) => poner(c.variable, e.target.value)} />;
      case "sino":
        return (
          <select {...comun} onChange={(e) => poner(c.variable, e.target.value)}>
            <option value="">Todos</option>
            <option value="si">Sí</option>
            <option value="no">No</option>
          </select>
        );
      case "opciones":
        return (
          <select {...comun} onChange={(e) => poner(c.variable, e.target.value)}>
            <option value="">Todos</option>
            {(c.opciones ?? []).map((o) => (
              <option key={String(o.valor)} value={String(o.valor)}>
                {o.texto}
              </option>
            ))}
          </select>
        );
      default:
        return <input {...comun} type="search" onChange={(e) => poner(c.variable, e.target.value)} />;
    }
  };

  return (
    // Un formulario de verdad: Intro en cualquier campo lo envía.
    <form className="formulario-busqueda" onSubmit={enviar} aria-busy={pendiente || undefined} role="search">
      <div className="fb-campos">
        {p.elementos.map((el) =>
          el.tipo === "campo" ? (
            <div className="fb-campo" key={el.campo.variable}>
              <label htmlFor={`bus-${p.fuente}-${el.campo.variable}`}>
                {el.campo.etiqueta}
                {el.campo.obligatoria && <span className="obligatorio"> *</span>}
              </label>
              {control(el.campo, el.campo.etiqueta)}
            </div>
          ) : (
            <div className="fb-campo fb-rango" key={el.desde.variable}>
              <label htmlFor={`bus-${p.fuente}-${el.desde.variable}`}>
                {el.etiqueta}
                {(el.desde.obligatoria || el.hasta.obligatoria) && <span className="obligatorio"> *</span>}
              </label>
              <div className="filtro-controles">
                {control(el.desde, `${el.etiqueta} desde`)}
                <span>–</span>
                {control(el.hasta, `${el.etiqueta} hasta`)}
              </div>
            </div>
          ),
        )}
      </div>
      <div className="fb-acciones">
        <button type="submit" className="boton boton-primario">
          {pendiente ? "Buscando…" : "Buscar"}
        </button>
        <button
          type="button"
          className="boton boton-secundario"
          onClick={() => {
            const vacio = Object.fromEntries(camposDe(p.elementos).map((c) => [c.variable, ""]));
            setV(vacio);
            ir(vacio);
          }}
        >
          Limpiar
        </button>
        <small>Intro para buscar</small>
      </div>
      {p.avisos.length > 0 && (
        <div className="chips-filtros">
          {p.avisos.map((a) => (
            <span className="chip chip-aviso" key={a}>
              {a}
            </span>
          ))}
        </div>
      )}
    </form>
  );
}
