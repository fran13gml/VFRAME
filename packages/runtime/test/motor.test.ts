import { VelneoError } from "@velneo-builder/conector";
import type { Accion } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { ejecutarAcciones } from "../lib/motor";

const acciones: Accion[] = [
  {
    accion: "ejecutarProceso",
    proceso: "FWK_PRUEBA",
    argumentos: { TXT: "#NAME", NUM: "#PVP" },
    resultado: "prueba",
    siOk: [{ accion: "aviso", tipo: "exito", texto: "'TXT = ' + resultado.prueba.variables.TXT" }, { accion: "refrescar" }],
    siError: [{ accion: "aviso", tipo: "error", texto: "'Falló: ' + error.mensaje" }],
  },
  { accion: "aviso", texto: "'después'" },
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

describe("FWK_USUARIO", () => {
  const conUsuario: Accion[] = [{ accion: "ejecutarProceso", proceso: "FWK_PRUEBA", argumentos: { TXT: "'hola'", FWK_USUARIO: "'falso'" } }];
  const capturar = () => {
    const llamadas: unknown[] = [];
    return {
      llamadas,
      procesos: {
        ejecutar: async (id: string, args?: Record<string, unknown>) => {
          llamadas.push(args);
          return { idProceso: id, nombreProceso: "", estado: "success", valorRetorno: null, variables: {}, ambito: "data" };
        },
      },
    };
  };

  it("lo pone el servidor con el usuario de la sesión, solo si el proceso tiene la variable", async () => {
    const c = capturar();
    await ejecutarAcciones(conUsuario, {}, c.procesos, { usuario: "FRAN", procesosConUsuario: new Set(["FWK_PRUEBA"]) });
    await ejecutarAcciones(conUsuario, {}, c.procesos, { usuario: "FRAN", procesosConUsuario: new Set() });
    await ejecutarAcciones(conUsuario, {}, c.procesos, { usuario: null, procesosConUsuario: new Set(["FWK_PRUEBA"]) });
    expect(c.llamadas).toEqual([{ TXT: "hola", FWK_USUARIO: "FRAN" }, { TXT: "hola" }, { TXT: "hola" }]);
  });
});
