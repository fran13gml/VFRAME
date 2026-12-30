import { describe, expect, it } from "vitest";
import {
  alternarDesactivada,
  aplicarOperacion,
  insertarInstrucciones,
  moverInstruccion,
  nombreConexion,
  nuevaInstruccion,
  operacionesConectar,
  operacionesRenombrarManejador,
  Pagina,
  quitarInstruccion,
  rutaEnPagina,
  senalesDe,
  validarEstructura,
  type AppCargada,
  type Instruccion,
} from "../src/index.js";

const L: Instruccion[] = [
  { cmd: "si", condicion: "1", cuerpo: [{ cmd: "rem", texto: "a" }] },
  { cmd: "rem", texto: "b" },
];

describe("edición de instrucciones", () => {
  it("nuevas con sus valores por defecto y subramas", () => {
    expect(nuevaInstruccion("si")).toEqual({ cmd: "si", condicion: "", cuerpo: [] });
    expect(nuevaInstruccion("notificar")).toEqual({ cmd: "notificar", texto: "", tipo: "exito" });
    expect(nuevaInstruccion("pregunta")).toEqual({ cmd: "pregunta", texto: "", textoSi: "Sí", textoNo: "No", si: [], no: [] });
    expect(nuevaInstruccion("ejecutarProceso")).toEqual({ cmd: "ejecutarProceso", proceso: "" });
  });

  it("insertar después, dentro de una subrama o al final; sin tocar el original", () => {
    const x = { cmd: "rem", texto: "x" };
    expect(insertarInstrucciones(L, [0, "cuerpo", 0], [x])).toMatchObject({ ruta: [0, "cuerpo", 1] });
    const d = insertarInstrucciones(L, { dentro: [0], clave: "cuerpo" }, [x]);
    expect((d.lista[0]!.cuerpo as Instruccion[]).map((i) => i.texto)).toEqual(["x", "a"]);
    expect(insertarInstrucciones(L, null, [x]).ruta).toEqual([2]);
    expect((L[0]!.cuerpo as Instruccion[]).length).toBe(1);
  });

  it("quitar, mover y desactivar", () => {
    expect(quitarInstruccion(L, [0, "cuerpo", 0])[0]!.cuerpo).toEqual([]);
    expect(moverInstruccion(L, [1], -1)!.lista.map((i) => i.cmd)).toEqual(["rem", "si"]);
    expect(moverInstruccion(L, [0], -1)).toBeNull();
    const d = alternarDesactivada(L, [1]);
    expect(d[1]!.desactivada).toBe(true);
    expect(alternarDesactivada(d, [1])[1]!.desactivada).toBeUndefined();
  });
});

describe("conexiones en el editor", () => {
  const pagina = Pagina.parse({
    id: "p",
    ruta: "/p",
    raiz: {
      id: "principal",
      tipo: "seccion",
      hijos: [
        { id: "nuevo", tipo: "boton", props: { texto: "N" } },
        { id: "r", tipo: "rejilla", props: { fuente: "f", columnas: ["ID"], accionesFila: [{ id: "editar", texto: "Editar" }] } },
      ],
    },
  });
  const app = (): AppCargada => validarEstructura({ modelo: "0.4", id: "x", nombre: "X", version: "1.0.0", inicio: "p", roles: [{ id: "a", nombre: "A", apiKeyEnv: "K" }] }, [{ fichero: "paginas/p.json", datos: pagina }]).cargada!;

  it("señales de cada control y nombres legibles", () => {
    expect(senalesDe(pagina, "nuevo").map((s) => s.senal.id)).toEqual(["alPulsar"]);
    expect(senalesDe(pagina, "r").map((s) => s.subcontrol ?? s.senal.id)).toEqual(["editar", "alCambiarSeleccion", "alCambiarFila", "alDobleClic", "alNuevo"]);
    expect(senalesDe(pagina, "").map((s) => s.senal.id)).toEqual(["alCargar", "alCambiarConexion", "antesDeCerrar", "alEscanear"]);
    expect(nombreConexion(pagina, { control: "r", subcontrol: "editar", senal: "alPulsar" })).toBe("r › Editar › Al pulsar la acción de fila");
    expect(nombreConexion(pagina, { control: "", senal: "alCargar" })).toBe("Página › Al cargar");
  });

  it("conectar crea manejador y conexión; renombrar arrastra conexiones y llamadas; todo se deshace", () => {
    let a = app();
    const { ops, manejador } = operacionesConectar(pagina, { control: "nuevo", senal: "alPulsar" });
    expect(manejador).toBe("NUEVO_AL_PULSAR");
    const inversas = [];
    for (const op of ops) {
      const r = aplicarOperacion(a, op);
      a = r.app;
      inversas.unshift(r.inversa);
    }
    // Editar un parámetro con su ruta exacta.
    a = aplicarOperacion(a, { op: "cambiarPagina", pagina: "p", ruta: rutaEnPagina(manejador), valor: [{ cmd: "ejecutarManejador", manejador }] }).app;
    a = aplicarOperacion(a, { op: "cambiarPagina", pagina: "p", ruta: [...rutaEnPagina(manejador, [0]), "manejador"], valor: manejador }).app;
    let p = a.paginas[0]!;
    expect(p.conexiones).toEqual([{ control: "nuevo", senal: "alPulsar", manejador: "NUEVO_AL_PULSAR" }]);
    for (const op of operacionesRenombrarManejador(p, "NUEVO_AL_PULSAR", "NUEVO")) a = aplicarOperacion(a, op).app;
    p = a.paginas[0]!;
    expect(Object.keys(p.manejadores)).toEqual(["NUEVO"]);
    expect(p.manejadores.NUEVO!.instrucciones[0]!.manejador).toBe("NUEVO");
    expect(p.conexiones[0]!.manejador).toBe("NUEVO");
    expect(() => operacionesRenombrarManejador(p, "NUEVO", "minus")).toThrow("MAYÚSCULAS");
  });
});
