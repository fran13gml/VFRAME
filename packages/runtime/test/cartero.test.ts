import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

/** Bandeja de salida en memoria, con los filtros que usa el cartero (eq y lte sobre texto ISO). */
let filas: Record<string, unknown>[] = [];
const lecturas: unknown[] = [];
const cliente = {
  tablas: {
    listar: vi.fn(async (_t: string, op: { filtros?: { campo: string; op: string; valor: unknown }[]; limite?: number; orden?: string[] }) => {
      let rs = filas.filter((f) => (op.filtros ?? []).every((x) => (x.op === "eq" ? String(f[x.campo]) === String(x.valor) : String(f[x.campo]) <= String(x.valor))));
      if (op.orden?.[0]) rs = [...rs].sort((a, b) => String(a[op.orden![0]!]).localeCompare(String(b[op.orden![0]!])));
      rs = rs.slice(0, op.limite ?? 50);
      return { registros: rs.map((r) => ({ ...r })), total: rs.length, offset: 0, limite: op.limite ?? 50, hayMas: false, totalExacto: true };
    }),
    modificar: vi.fn(async (_t: string, c: { dir: number }, campos: Record<string, unknown>) => {
      Object.assign(filas.find((f) => f._dir === c.dir)!, campos);
      return { dir: c.dir, camposIgnorados: [] };
    }),
    leer: vi.fn(async (t: string, c: unknown) => {
      lecturas.push([t, c]);
      return { _dir: 1, ID: 7, NAME: "Tornillo", PVP: 12.5 };
    }),
    crear: vi.fn(async (_t: string, campos: Record<string, unknown>) => {
      const r = { _dir: filas.length + 1, ID: filas.length + 1, ...campos };
      filas.push(r);
      return { dir: r._dir, clave: { ID: r.ID }, registro: r, camposIgnorados: [] };
    }),
  },
};
vi.mock("../lib/velneo", () => ({ clienteSistema: () => cliente, campoClave: () => "ID", tablaEsquema: () => ({ id: "ART_M", campos: [{ id: "ID", tipo: "numero" }] }) }));

const { vueltaCartero, ponerEnCola, estadoCorreos } = await import("../lib/cartero");
const { ErrorEnvio } = await import("../lib/correo-transporte");
const { validarEstructura } = await import("@velneo-builder/modelo");

const DIR = new URL("../../../pruebas/app-e2e/", import.meta.url);
const leer = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), "utf8"));
function app(porMinuto = 30) {
  const a = leer("app.json");
  a.correos = {
    remitente: "Pedidos ACME",
    porMinuto,
    plantillas: {
      ficha: { nombre: "Ficha", tabla: "ART_M", asunto: "Artículo {{ #ID }}", cuerpo: "Hola {{ datos.quien }}: **{{ #NAME }}** a {{ #PVP | moneda }}", adjunto: { informe: "articulos", parametros: { minimo: "#PVP" }, nombre: "Ficha {{ #ID }}" } },
      simple: { nombre: "Simple", asunto: "Hola", cuerpo: "Texto" },
    },
  };
  const paginas = ["paginas", "formularios"].flatMap((c) => readdirSync(new URL(c, DIR)).map((f) => ({ fichero: `${c}/${f}`, datos: leer(`${c}/${f}`) })));
  const c = validarEstructura(a, paginas).cargada!;
  return { dir: "/apps/art", carpeta: "/apps/art", env: { CORREO_DE: "pedidos@acme.es", CORREO_MODO: "smtp", CORREO_SMTP_HOST: "smtp.acme.es" }, app: c.app, paginas: c.paginas, entradasIncluidas: new Map(), esquema: null } as never;
}
const ahora = new Date("2027-01-02T10:00:00Z");
let sig = 0;
const fila = (x: Record<string, unknown>) => ({ _dir: ++sig, ID: sig, APP: "ejemplo-articulos", PLANTILLA: "simple", PARA: "ana@x.es", CC: "", CCO: "", TABLA: "", CLAVE: "", DATOS: "", ESTADO: "PENDIENTE", INTENTOS: 0, PROX_TIM: "2027-01-02T10:59:00", ERROR: "", ...x });

beforeEach(() => {
  const g = (globalThis as unknown as { __vfCartero?: { estado: Map<string, unknown>; ventana: Map<string, unknown> } }).__vfCartero;
  g?.estado.clear();
  g?.ventana.clear();
  filas = [];
  sig = 0;
  lecturas.length = 0;
  vi.clearAllMocks();
});

describe("cartero", () => {
  it("compone con el registro y los datos, adjunta el informe y deja la fila ENVIADO", async () => {
    filas.push(fila({ PLANTILLA: "ficha", TABLA: "ART_M", CLAVE: "7", DATOS: '{"quien":"Ana"}', CC: "jefe@x.es" }));
    const enviados: unknown[] = [];
    const pdf = vi.fn(async () => Buffer.from("%PDF-1.4"));
    const r = await vueltaCartero(app(), { ahora: () => ahora, transporte: { modo: "smtp", enviar: async (m) => void enviados.push(m) }, pdf });
    expect(r).toEqual({ enviados: 1, errores: 0, reintentos: 0 });
    expect(filas[0]).toMatchObject({ ESTADO: "ENVIADO", INTENTOS: 1, ERROR: "", ENV_TIM: "2027-01-02T11:00:00" });
    expect(lecturas[0]).toEqual(["ART_M", { partes: { ID: 7 } }]);
    expect(pdf).toHaveBeenCalledWith(expect.anything(), "articulos", { minimo: 12.5 }, "admin");
    const m = enviados[0] as { de: string; para: string[]; cc: string[]; asunto: string; html: string; adjuntos: { nombre: string }[]; referencia: string };
    expect(m.de).toBe('"Pedidos ACME" <pedidos@acme.es>');
    expect(m.para).toEqual(["ana@x.es"]);
    expect(m.cc).toEqual(["jefe@x.es"]);
    expect(m.asunto).toBe("Artículo 7");
    expect(m.html).toContain("<strong>Tornillo</strong> a 12,50 €");
    expect(m.adjuntos.map((a) => a.nombre)).toEqual(["Ficha 7.pdf"]);
    expect(m.referencia).toBe("ejemplo-articulos-1");
    // Con el cerrojo puesto antes de enviar.
    expect(cliente.tablas.modificar.mock.calls[0]![2]).toEqual({ ESTADO: "ENVIANDO", PROX_TIM: "2027-01-02T11:10:00" });
  });

  it("lo que reintentar no arregla va a ERROR; un fallo pasajero se reintenta a 1 minuto, un 5xx no", async () => {
    filas.push(fila({ PLANTILLA: "fantasma" }), fila({ PARA: "esto no" }), fila({}), fila({ PARA: "b@x.es" }));
    let n = 0;
    const transporte = {
      modo: "smtp" as const,
      enviar: async () => {
        throw new ErrorEnvio(n++ === 0 ? "421 Too busy" : "550 No such user", n > 1);
      },
    };
    const r = await vueltaCartero(app(), { ahora: () => ahora, transporte });
    expect(r).toEqual({ enviados: 0, errores: 3, reintentos: 1 });
    expect(filas.map((f) => [f.ESTADO, f.INTENTOS])).toEqual([
      ["ERROR", 1],
      ["ERROR", 1],
      ["PENDIENTE", 1],
      ["ERROR", 1],
    ]);
    expect(filas[0]!.ERROR).toMatch(/no tiene la plantilla «fantasma»/);
    expect(filas[2]!.PROX_TIM).toBe("2027-01-02T11:01:00");
    expect(estadoCorreos("ejemplo-articulos")!.ultimoError).toBe("servidor");
  });

  it("tras el último reintento, ERROR", async () => {
    filas.push(fila({ INTENTOS: 5 }));
    await vueltaCartero(app(), { ahora: () => ahora, transporte: { modo: "smtp", enviar: async () => Promise.reject(new ErrorEnvio("421", false)) } });
    expect(filas[0]).toMatchObject({ ESTADO: "ERROR", INTENTOS: 6 });
  });

  it("solo lo de su app y a lo que ya le toca; lo colgado en ENVIANDO vuelve a la cola; límite por minuto", async () => {
    filas.push(fila({ APP: "otra" }), fila({ PROX_TIM: "2027-01-02T12:00:00" }), fila({ ESTADO: "ENVIANDO", PROX_TIM: "2027-01-02T10:50:00" }), fila({}), fila({}));
    const enviar = vi.fn(async () => undefined);
    const r = await vueltaCartero(app(2), { ahora: () => ahora, transporte: { modo: "smtp", enviar } });
    expect(r.enviados).toBe(2);
    // La colgada vuelve a la cola detrás de las que esperaban (su PROX_TIM pasa a ahora); con el límite de 2, esperará.
    expect(filas.map((f) => f.ESTADO)).toEqual(["PENDIENTE", "PENDIENTE", "PENDIENTE", "ENVIADO", "ENVIADO"]);
    expect(filas[2]!.PROX_TIM).toBe("2027-01-02T11:00:00");
  });

  it("sin servidor de correo no toca nada y dice qué falta", async () => {
    filas.push(fila({}));
    const a = app() as { env: Record<string, string> };
    a.env = { CORREO_DE: "x@y.es" };
    await vueltaCartero(a as never, { ahora: () => ahora });
    expect(filas[0]!.ESTADO).toBe("PENDIENTE");
    expect(cliente.tablas.listar).not.toHaveBeenCalled();
    expect(estadoCorreos("ejemplo-articulos")!.falta).toMatch(/CORREO_MODO/);
  });

  it("«Enviar correo» de la web pone la fila PENDIENTE con origen WEB", async () => {
    const id = await ponerEnCola(app(), { plantilla: "simple", para: "a@x.es", cc: "", cco: "", tabla: "", clave: "", datos: "" });
    expect(id).toBe("1");
    expect(filas[0]).toMatchObject({ APP: "ejemplo-articulos", PLANTILLA: "simple", ESTADO: "PENDIENTE", ORIGEN: "WEB", INTENTOS: 0 });
  });
});
