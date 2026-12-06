import { VelneoError } from "@velneo-builder/conector";
import type { Accion } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { ejecutarAcciones } from "../lib/motor";

const acciones: Accion[] = [
  {
    accion: "ejecutarProceso",
    proceso: "FWK_PRUEBA",
    argumentos: { TXT: "$fila.NAME", NUM: "$fila.PVP" },
    resultado: "prueba",
    siOk: [{ accion: "aviso", tipo: "exito", texto: "TXT = {{$resultado.prueba.variables.TXT}}" }, { accion: "refrescar" }],
    siError: [{ accion: "aviso", tipo: "error", texto: "Falló: {{$error.mensaje}}" }],
  },
  { accion: "aviso", texto: "después" },
];

describe("motor de acciones", () => {
  it("ejecuta el proceso con los valores de la fila y sigue con siOk", async () => {
    const llamadas: unknown[] = [];
    const r = await ejecutarAcciones(acciones, { fila: { NAME: "POLLO1", PVP: 20 } }, {
      ejecutar: async (id, args) => {
        llamadas.push([id, args]);
        return { idProceso: id, nombreProceso: "", estado: "success", valorRetorno: null, variables: { TXT: `RECIBIDO${args?.TXT}` }, ambito: "data" };
      },
    });
    expect(llamadas).toEqual([["FWK_PRUEBA", { TXT: "POLLO1", NUM: 20 }]]);
    expect(r).toEqual({
      ok: true,
      refrescar: true,
      navegar: null,
      avisos: [
        { tipo: "exito", texto: "TXT = RECIBIDOPOLLO1" },
        { tipo: "info", texto: "después" },
      ],
    });
  });

  it("un error de Velneo ejecuta siError y corta la cadena", async () => {
    const r = await ejecutarAcciones(acciones, { fila: { NAME: "X", PVP: 1 } }, {
      ejecutar: async () => {
        throw new VelneoError({ status: 400, tipo: "t", mensaje: "Argumento desconocido", metodo: "POST", ruta: "r" });
      },
    });
    expect(r.ok).toBe(false);
    expect(r.avisos).toEqual([{ tipo: "error", texto: "Falló: Argumento desconocido" }]);
  });

  it("504: el proceso sigue en Velneo", async () => {
    const sinSiError: Accion[] = [{ accion: "ejecutarProceso", proceso: "LARGO" }];
    const r = await ejecutarAcciones(sinSiError, {}, {
      ejecutar: async () => {
        throw new VelneoError({ status: 504, tipo: "t", mensaje: "Timeout", metodo: "POST", ruta: "r" });
      },
    });
    expect(r.avisos[0]!.texto).toContain("sigue ejecutándose");
  });
});
