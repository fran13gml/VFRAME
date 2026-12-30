import type { CampoEsquema, TablaEsquema } from "@velneo-builder/conector";
import { RAIZ, type Nodo } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { camposDeFormulario, convertir, grabacionConcurrente, prepararGrabacion, valorControl } from "../lib/fichas";

const def = (id: string, tipo: CampoEsquema["tipo"], extra: Partial<CampoEsquema> = {}): CampoEsquema => ({
  id,
  nombre: id,
  tipo,
  velneo: { tipo: 0, longitud: tipo === "texto" ? 10 : 6, decimales: tipo === "numero" ? 2 : 0 },
  calculado: false,
  punteroCompuesto: null,
  enlace: null,
  ...extra,
});

const tabla: TablaEsquema = {
  id: "ART_M",
  nombre: "Artículos",
  indiceLista: "ID",
  tieneIndiceId: true,
  indices: [],
  campos: [
    def("ID", "numero"),
    def("NAME", "texto"),
    def("PVP", "numero"),
    def("OFF", "booleano"),
    def("FCH", "fecha"),
    def("ALT_TIM", "fechaHora"),
    def("EXS_DIS", "formula", { calculado: true }),
    def("IMG", "objeto"),
  ],
};

const formulario: Nodo = {
  id: "ficha",
  tipo: "formulario",
  props: { fuente: "art" },
  hijos: [
    { id: "c_id", tipo: "campo", soloLecturaSi: "true", props: { campo: "ID" } },
    { id: "c_name", tipo: "campo", obligatorioSi: "true", props: { campo: "NAME", etiqueta: "Nombre" } },
    { id: "c_pvp", tipo: "campo", soloLecturaSi: "#OFF", props: { campo: "PVP" } },
    { id: "c_off", tipo: "campo", props: { campo: "OFF" } },
    { id: "c_fch", tipo: "campo", props: { campo: "FCH" } },
    { id: "c_exs", tipo: "campo", props: { campo: "EXS_DIS" } },
    { id: "c_img", tipo: "campo", props: { campo: "IMG" } },
    { id: "c_admin", tipo: "campo", roles: ["admin"], props: { campo: "ALT_TIM" } },
    { id: "grupo", tipo: "seccion", visibleSi: "false", hijos: [{ id: "c_oculto", tipo: "campo", props: { campo: "PVP" } }] },
  ],
};

const ctx = (fila: Record<string, unknown>, rol = "almacen") => ({ usuario: { rol }, fila });
const valores = (v: Record<string, string>) => ({
  leer: (c: string) => v[c] ?? null,
  presente: (c: string) => c in v || v[`p:${c}`] !== undefined,
});

describe("campos de una ficha", () => {
  it("qué ve y qué puede editar cada usuario", () => {
    const campos = camposDeFormulario(formulario, RAIZ, tabla, ctx({ OFF: true }));
    const resumen = Object.fromEntries(campos.map((c) => [c.nodo.id, c.editable]));
    expect(resumen).toEqual({ c_id: false, c_name: true, c_pvp: false, c_off: true, c_fch: true, c_exs: false, c_img: false });
    expect(campos.find((c) => c.campo === "NAME")!.estado.obligatorio).toBe(true);
    expect(camposDeFormulario(formulario, RAIZ, tabla, ctx({}, "admin")).some((c) => c.nodo.id === "c_admin")).toBe(true);
  });

  it("dentro de una ficha de solo lectura nada es editable", () => {
    const campos = camposDeFormulario(formulario, { ...RAIZ, soloLectura: true }, tabla, ctx({}));
    expect(campos.every((c) => !c.editable)).toBe(true);
  });
});

describe("conversión de valores", () => {
  it("números, sí/no, fechas y textos", () => {
    expect(convertir(def("PVP", "numero"), "12,345")).toEqual({ ok: true, valor: 12.35 });
    expect(convertir(def("PVP", "numero"), "")).toEqual({ ok: true, valor: 0 });
    expect(convertir(def("PVP", "numero"), "abc")).toEqual({ ok: false, mensaje: "no es un número" });
    expect(convertir(def("ID", "numero", { velneo: { tipo: 0, longitud: 3, decimales: 0 } }), "4.6")).toEqual({ ok: true, valor: 5 });
    expect(convertir(def("OFF", "booleano"), "1")).toEqual({ ok: true, valor: true });
    expect(convertir(def("OFF", "booleano"), null)).toEqual({ ok: true, valor: false });
    expect(convertir(def("FCH", "fecha"), "2026-12-08")).toEqual({ ok: true, valor: "2026-12-08" });
    expect(convertir(def("FCH", "fecha"), "08/12/2026").ok).toBe(false);
    expect(convertir(def("T", "fechaHora"), "2026-12-08T09:30")).toEqual({ ok: true, valor: "2026-12-08T09:30:00" });
    expect(convertir(def("H", "hora"), "09:30")).toEqual({ ok: true, valor: "09:30:00" });
    expect(convertir(def("NAME", "texto"), "  hola ")).toEqual({ ok: true, valor: "hola" });
    expect(convertir(def("NAME", "texto"), "12345678901")).toEqual({ ok: false, mensaje: "máximo 10 caracteres" });
  });

  it("valor de Velneo en los controles", () => {
    expect(valorControl(def("FCH", "fecha"), "2026-12-08T00:00:00.000")).toBe("2026-12-08");
    expect(valorControl(def("T", "fechaHora"), "2026-12-07T23:26:06.000")).toBe("2026-12-07T23:26");
    expect(valorControl(def("NAME", "texto"), null)).toBe("");
  });
});

describe("preparar la grabación", () => {
  it("alta: solo lo que tiene valor y lo editable; lo que manda el navegador de más se ignora", () => {
    const campos = camposDeFormulario(formulario, RAIZ, tabla, ctx({}));
    const v = valores({ ID: "99", NAME: "Tornillo", PVP: "1,5", "p:OFF": "1", FCH: "", EXS_DIS: "7", OTRO: "x" });
    const g = prepararGrabacion(campos, v.leer, (c) => c === "OFF", null);
    expect(g).toEqual({ cambios: { NAME: "Tornillo", PVP: 1.5 }, errores: [], porCampo: [] });
  });

  it("modificación: solo lo que cambia (el check desmarcado sí cuenta)", () => {
    const actual = { _dir: 5, ID: 5, NAME: "Tornillo", PVP: 1.5, OFF: true, FCH: "2026-12-08T00:00:00.000" };
    const campos = camposDeFormulario(formulario, RAIZ, tabla, ctx(actual));
    const v = valores({ NAME: "Tornillo", FCH: "2026-12-08" });
    const g = prepararGrabacion(campos, v.leer, (c) => c === "OFF", actual);
    expect(g).toEqual({ cambios: { OFF: false }, errores: [], porCampo: [] });
  });

  it("obligatorios y valores no válidos", () => {
    const campos = camposDeFormulario(formulario, RAIZ, tabla, ctx({}));
    const g = prepararGrabacion(campos, valores({ NAME: " ", FCH: "mal" }).leer, () => false, null);
    expect(g.errores).toEqual(["Nombre: es obligatorio", "FCH: fecha no válida"]);
  });

  it("un campo que no vino no se toca", () => {
    const actual = { _dir: 5, ID: 5, NAME: "Tornillo", PVP: 2, OFF: false };
    const campos = camposDeFormulario(formulario, RAIZ, tabla, ctx(actual));
    expect(prepararGrabacion(campos, () => null, () => false, actual)).toEqual({ cambios: {}, errores: [], porCampo: [] });
  });
});

describe("concurrencia: dos personas en el mismo registro", () => {
  // Lo que el usuario vio al abrir la ficha:
  const original = { _dir: 5, ID: 5, NAME: "Tornillo", PVP: 1.5, OFF: false, FCH: "2026-12-08T00:00:00.000" };
  const campos = camposDeFormulario(formulario, RAIZ, tabla, ctx(original));

  it("un campo que el usuario no tocó NO se envía aunque otra persona lo haya cambiado (antes se pisaba)", () => {
    const actual = { ...original, PVP: 9 }; // otra persona cambió el precio
    const v = valores({ NAME: "Tuerca", PVP: "1,5", FCH: "2026-12-08" });
    const g = grabacionConcurrente(campos, v.leer, () => false, actual, original);
    expect(g.cambios).toEqual({ NAME: "Tuerca" });
    expect(g.conflictos).toEqual([]);
  });

  it("el mismo campo cambiado por los dos (a cosas distintas): conflicto, no se graba", () => {
    const actual = { ...original, PVP: 9 };
    const g = grabacionConcurrente(campos, valores({ NAME: "Tornillo", PVP: "2", FCH: "2026-12-08" }).leer, () => false, actual, original);
    expect(g.conflictos).toEqual([{ campo: "PVP", etiqueta: "PVP", antes: 1.5, suyo: 9, tuyo: 2 }]);
  });

  it("los dos pusieron lo mismo: nada que enviar ni preguntar", () => {
    const actual = { ...original, PVP: 2 };
    const g = grabacionConcurrente(campos, valores({ NAME: "Tornillo", PVP: "2", FCH: "2026-12-08" }).leer, () => false, actual, original);
    expect(g).toMatchObject({ cambios: {}, conflictos: [] });
  });

  it("«Guardar lo mío»: el campo forzado se graba", () => {
    const actual = { ...original, PVP: 9 };
    const g = grabacionConcurrente(campos, valores({ NAME: "Tornillo", PVP: "2", FCH: "2026-12-08" }).leer, () => false, actual, original, new Set(["PVP"]));
    expect(g).toMatchObject({ cambios: { PVP: 2 }, conflictos: [] });
  });

  it("sin lo que se vio (navegador antiguo): como antes, se compara con lo que hay", () => {
    const actual = { ...original, PVP: 9 };
    const g = grabacionConcurrente(campos, valores({ NAME: "Tornillo", PVP: "1,5", FCH: "2026-12-08" }).leer, () => false, actual, null);
    expect(g).toMatchObject({ cambios: { PVP: 1.5 }, conflictos: [] });
  });
});

describe("valores que pone el servidor", () => {
  const t: TablaEsquema = { ...tabla, campos: [...tabla.campos, def("ALT_USR", "numero"), def("EMP", "texto"), def("WEB", "booleano")] };
  const ctxUsuario = (id: string) => ({ usuario: { rol: "admin", id, nombre: "Juanjo" }, sesion: { EMPRESA: "01" }, fila: {} });

  it("usuario, variables de sesión y tipos del campo", async () => {
    const { valoresFijos } = await import("../lib/fichas");
    expect(valoresFijos({ ALT_USR: "usuario.id", EMP: "$EMPRESA", WEB: "true" }, t, ctxUsuario("12"))).toEqual({
      cambios: { ALT_USR: 12, EMP: "01", WEB: true },
      errores: [],
    });
  });

  it("vacío no se envía (sin login) y un tipo que no encaja es un error claro", async () => {
    const { valoresFijos } = await import("../lib/fichas");
    expect(valoresFijos({ ALT_USR: "usuario.id" }, t, ctxUsuario(""))).toEqual({ cambios: {}, errores: [] });
    expect(valoresFijos({ ALT_USR: "usuario.id" }, t, ctxUsuario("JUANJO")).errores).toEqual([
      'Valor fijo de ALT_USR: "JUANJO" no es un número (revisa la definición de la ficha)',
    ]);
  });
});
