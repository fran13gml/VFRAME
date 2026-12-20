import { describe, expect, it } from "vitest";
import { ejecutarManejador, ErrorManejador, type Anfitrion, type Instruccion } from "../src/index.js";

/** Regla de los flujos (AUDITORIA-COMANDOS.md §1): Si falla en todo lo que puede fallar, y sigue como Velneo. */

function correr(instrucciones: Instruccion[], extra: Partial<Anfitrion> = {}) {
  const log: string[] = [];
  const a = {
    mensaje: async (t: string) => void log.push(`mensaje: ${t}`),
    notificar: (t: string) => void log.push(`notificar: ${t}`),
    preguntar: async () => true,
    cargando: async (_t: string, f: () => Promise<unknown>) => f(),
    control: () => {},
    soloLectura: () => {},
    refrescar: async () => {},
    navegar: () => {},
    volver: () => {},
    abrirUrl: () => {},
    copiar: async () => {
      throw new Error("El navegador no deja usar el portapapeles");
    },
    esperar: async () => {},
    ejecutarProceso: async () => ({ valor: null, variables: {} }),
    setSesion: async () => {},
    cerrarSesion: async () => {},
    posicion: async () => {
      throw new ErrorManejador("Sin permiso de ubicación", "cancelado");
    },
    datos: async () => ({ existe: false }),
    preferencias: { leer: () => undefined, guardar: () => {} },
    ...extra,
  } as unknown as Anfitrion;
  return ejecutarManejador("M", null, { manejadores: { M: { lenguaje: "velneo", variables: { P: { tipo: "objeto" }, E: { tipo: "booleano" }, V: { tipo: "texto" } } as never, instrucciones } }, variablesPagina: {}, valores: { usuario: { rol: "admin" } }, anfitrion: a }).then((r) => ({ ...r, log }));
}

describe("flujos uniformes", () => {
  it("un comando que no trata sus fallos (Copiar) los manda a su «Si falla» y el manejador sigue", async () => {
    const r = await correr([{ cmd: "copiar", texto: "'x'", siError: [{ cmd: "mensaje", texto: "error.mensaje" }] }, { cmd: "notificar", texto: "'sigue'" }]);
    expect(r.log).toEqual(["mensaje: El navegador no deja usar el portapapeles", "notificar: sigue"]);
    expect(r.error).toBeNull();
    const r2 = await correr([{ cmd: "copiar", texto: "'x'" }, { cmd: "notificar", texto: "'no llega'" }]);
    expect(r2.error?.mensaje).toMatch(/portapapeles/);
    expect(r2.log).not.toContain("notificar: no llega");
  });
  it("un error dentro de «Si va bien» no va al «Si falla» del mismo comando", async () => {
    const r = await correr([{ cmd: "existeRegistro", tabla: "T", filtros: [], siNo: [{ cmd: "lanzarError", mensaje: "'de la rama'" }], siError: [{ cmd: "mensaje", texto: "'no debe salir'" }] }]);
    expect(r.error?.mensaje).toBe("de la rama");
    expect(r.log).not.toContain("mensaje: no debe salir");
  });
  it("¿Ya existe? con «Si existe / Si no existe»; GPS con permiso negado va a «Si no da permiso»", async () => {
    const r = await correr([
      { cmd: "existeRegistro", tabla: "T", filtros: [], variable: "E", siOk: [{ cmd: "mensaje", texto: "'existe'" }], siNo: [{ cmd: "mensaje", texto: "'no existe ' + E" }] },
      { cmd: "posicion", variable: "P", siOk: [{ cmd: "mensaje", texto: "'ok'" }], siCancela: [{ cmd: "mensaje", texto: "'sin permiso'" }], siError: [{ cmd: "mensaje", texto: "'falla'" }] },
      { cmd: "leerPreferencia", clave: "k", variable: "V", siOk: [{ cmd: "mensaje", texto: "'hay'" }], siNo: [{ cmd: "mensaje", texto: "'no hay'" }] },
    ]);
    expect(r.log).toEqual(["mensaje: no existe 0", "mensaje: sin permiso", "mensaje: no hay"]);
  });
});

describe("tanda 2: Velneo de uso diario", () => {
  it("Modificar campo en la ficha abierta, texto y aspecto de controles, estado, pegar sin permiso", async () => {
    const puestos: unknown[] = [];
    const aspecto: unknown[] = [];
    const r = await correr(
      [
        { cmd: "modificarCampo", valores: { DTO: "5", NAME: "'x'" } },
        { cmd: "cambiarTexto", control: "b", texto: "'Guardar y salir'" },
        { cmd: "destacarControl", control: "pvp", estilo: "peligro" },
        { cmd: "destacarControl", control: "pvp", estilo: "normal" },
        { cmd: "estadoControl", control: "b", variable: "P" },
        { cmd: "mensaje", texto: "P.texto" },
        { cmd: "pegar", variable: "V", siCancela: [{ cmd: "mensaje", texto: "'sin permiso'" }] },
      ],
      {
        ponerEnFicha: (v: Record<string, unknown>) => void puestos.push(v),
        aspectoControl: (id: string, c: unknown) => void aspecto.push([id, c]),
        estadoControl: () => ({ visible: true, texto: "Guardar y salir" }),
        pegar: async () => {
          throw new ErrorManejador("No hay permiso para leer el portapapeles", "cancelado");
        },
      } as never,
    );
    expect(r.error).toBeNull();
    expect(puestos).toEqual([{ DTO: 5, NAME: "x" }]);
    expect(aspecto).toEqual([
      ["b", { texto: "Guardar y salir" }],
      ["pvp", { estilo: "peligro" }],
      ["pvp", { estilo: null }],
    ]);
    expect(r.log).toEqual(["mensaje: Guardar y salir", "mensaje: sin permiso"]);
  });
  it("Disparar señal: su error va a «Si falla»; Cambiar de empresa termina el manejador", async () => {
    const empresas: string[] = [];
    const r = await correr(
      [
        { cmd: "dispararSenal", control: "b", siError: [{ cmd: "mensaje", texto: "'falló: ' + error.mensaje" }] },
        { cmd: "cambiarEmpresa", empresa: "'02'" },
        { cmd: "mensaje", texto: "'no llega'" },
      ],
      {
        dispararSenal: async () => ({ error: { mensaje: "sin stock" } }),
        cambiarEmpresa: async (e: string) => void empresas.push(e),
      } as never,
    );
    expect(r.log).toEqual(["mensaje: falló: sin stock"]);
    expect(empresas).toEqual(["02"]);
  });
});
