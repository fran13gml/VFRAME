"use client";
/**
 * Columnas de una tabla de informe (la tabla rápida o una lista de otra fuente dentro de una banda): título,
 * fórmula, ancho, formato, total y orden; añadir columnas de los campos de su tabla.
 */
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatoDeCampo, type ColumnaTabla, type FormatoInforme } from "@velneo-builder/modelo";
import type { CampoEsquema } from "@velneo-builder/conector";

export const FORMATOS: [FormatoInforme["tipo"] | "", string][] = [
  ["", "Tal cual"],
  ["texto", "Texto"],
  ["numero", "Número"],
  ["moneda", "Moneda"],
  ["porcentaje", "Porcentaje"],
  ["fecha", "Fecha"],
  ["fechaHora", "Fecha y hora"],
  ["hora", "Hora"],
  ["sino", "Sí / No"],
];
export const TOTALES: [NonNullable<ColumnaTabla["total"]> | "", string][] = [
  ["", "Sin total"],
  ["suma", "Suma"],
  ["media", "Media"],
  ["cuenta", "Cuenta"],
  ["minimo", "Mínimo"],
  ["maximo", "Máximo"],
];

export function EditorColumnas(p: { columnas: ColumnaTabla[]; campos: readonly CampoEsquema[]; alCambiar: (cs: ColumnaTabla[], que: string) => void; nombre?: string }) {
  const { columnas, campos, alCambiar } = p;
  const de = p.nombre ? ` (${p.nombre})` : "";
  const [nuevoCampo, setNuevoCampo] = useState("");
  const col = (i: number, c: Partial<ColumnaTabla>, que: string) =>
    alCambiar(
      columnas.map((x, j) => {
        if (j !== i) return x;
        const n = { ...x, ...c } as Record<string, unknown>;
        for (const k of Object.keys(n)) if (n[k] === undefined) delete n[k];
        return n as ColumnaTabla;
      }),
      que,
    );
  const mover = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= columnas.length) return;
    const cs = [...columnas];
    [cs[i], cs[j]] = [cs[j]!, cs[i]!];
    alCambiar(cs, "orden de columnas");
  };
  return (
    <>
      <table className="tabla-columnas informe-columnas">
        <thead>
          <tr>
            <th>Título</th>
            <th>Valor (fórmula)</th>
            <th>Ancho mm</th>
            <th>Formato</th>
            <th>Total</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {columnas.map((c, i) => (
            <tr key={i}>
              <td>
                <input className="entrada" aria-label={`Título de la columna ${i + 1}${de}`} value={c.titulo} onChange={(e) => col(i, { titulo: e.target.value }, "título de columna")} />
              </td>
              <td>
                <input className="entrada mono" aria-label={`Valor de la columna ${i + 1}${de}`} value={c.valor} onChange={(e) => e.target.value && col(i, { valor: e.target.value }, "valor de columna")} />
              </td>
              <td>
                <input className="entrada" type="number" min={3} aria-label={`Ancho de la columna ${i + 1}${de}`} value={c.ancho ?? ""} placeholder="auto" onChange={(e) => col(i, { ancho: e.target.value ? Number(e.target.value) : undefined }, "ancho de columna")} />
              </td>
              <td>
                <select className="entrada" aria-label={`Formato de la columna ${i + 1}${de}`} value={c.formato?.tipo ?? ""} onChange={(e) => col(i, { formato: e.target.value ? { ...c.formato, tipo: e.target.value as FormatoInforme["tipo"] } : undefined }, "formato")}>
                  {FORMATOS.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <select className="entrada" aria-label={`Total de la columna ${i + 1}${de}`} value={c.total ?? ""} onChange={(e) => col(i, { total: (e.target.value || undefined) as ColumnaTabla["total"] }, "total")}>
                  {TOTALES.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </td>
              <td className="acciones-fila">
                <button type="button" className="boton-icono" aria-label="Subir" onClick={() => mover(i, -1)}>
                  <ArrowUp size={12} />
                </button>
                <button type="button" className="boton-icono" aria-label="Bajar" onClick={() => mover(i, 1)}>
                  <ArrowDown size={12} />
                </button>
                <button type="button" className="boton-icono" aria-label={`Quitar la columna ${c.titulo}`} disabled={columnas.length <= 1} onClick={() => alCambiar(columnas.filter((_, j) => j !== i), "quitar columna")}>
                  <Trash2 size={12} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {campos.length > 0 && (
        <div className="fila-controles">
          <select className="entrada" aria-label={`Campo para una columna nueva${de}`} value={nuevoCampo} onChange={(e) => setNuevoCampo(e.target.value)}>
            <option value="">Añadir columna de…</option>
            {campos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre || c.id} ({c.id})
              </option>
            ))}
          </select>
          <button
            type="button"
            className="boton"
            disabled={!nuevoCampo}
            onClick={() => {
              const c = campos.find((x) => x.id === nuevoCampo)!;
              const f = formatoDeCampo(c);
              alCambiar([...columnas, { titulo: c.nombre || c.id, valor: `#${c.id}`, ...(f ? { formato: f } : {}) }], `columna ${c.id}`);
              setNuevoCampo("");
            }}
          >
            <Plus size={13} /> Añadir
          </button>
        </div>
      )}
    </>
  );
}
