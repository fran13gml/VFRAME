"use client";
/**
 * Columnas fijas a la izquierda (PERSONALIZACION-REJILLA tanda C): calcula el desplazamiento de cada una a partir
 * de los anchos reales y las deja «pegadas» al desplazar la tabla en horizontal.
 */
import { useEffect, useRef } from "react";

export function FijarColumnas({ n, conSeleccion }: { n: number; conSeleccion: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const tabla = ref.current?.parentElement?.querySelector("table");
    if (!tabla) return;
    const total = n + (conSeleccion ? 1 : 0);
    const aplicar = () => {
      const cab = tabla.querySelectorAll<HTMLTableCellElement>("thead tr > th");
      let izquierda = 0;
      const lefts: number[] = [];
      for (let i = 0; i < total && i < cab.length; i++) {
        lefts.push(izquierda);
        izquierda += cab[i]!.getBoundingClientRect().width;
      }
      tabla.querySelectorAll<HTMLTableRowElement>("tr").forEach((tr) => {
        Array.from(tr.children).forEach((celda, i) => {
          const c = celda as HTMLElement;
          if (i < lefts.length) {
            c.classList.add("celda-fija");
            c.style.left = `${lefts[i]}px`;
            c.classList.toggle("ultima-fija", i === lefts.length - 1);
          } else {
            c.classList.remove("celda-fija", "ultima-fija");
            c.style.left = "";
          }
        });
      });
    };
    aplicar();
    const ro = new ResizeObserver(aplicar);
    ro.observe(tabla);
    return () => ro.disconnect();
  }, [n, conSeleccion]);
  return <span ref={ref} hidden />;
}
