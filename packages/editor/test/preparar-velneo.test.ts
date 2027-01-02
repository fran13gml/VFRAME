import { describe, expect, it, vi } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import type { DiagnosticoApp } from "../lib/conexion";

vi.mock("server-only", () => ({}));

const diag = (extra: Partial<DiagnosticoApp> = {}): DiagnosticoApp => ({
  ok: true,
  conexion: { ok: true, pasos: [{ id: "ruta", titulo: "Ruta", estado: "ok", mensaje: "responde" }] } as unknown as DiagnosticoApp["conexion"],
  certificadoSinComprobar: false,
  roles: [{ id: "admin", nombre: "Administración", estado: "ok", mensaje: "3 tablas", perdidos: [] }],
  login: null,
  ...extra,
});
const esquema = (extra: Partial<EsquemaLock> = {}) => ({ generado: "2027-01-01T10:00:00Z", tablas: [], procesos: [], inspector: null, ...extra }) as unknown as EsquemaLock;
const app = { roles: [{ id: "admin", nombre: "Administración", apiKeyEnv: "VELNEO_KEY" }] };

describe("Preparar Velneo: los pasos", () => {
  it("app sin login ni documentos: conexión, roles e inspector", async () => {
    const { pasosPreparar } = await import("../lib/preparar-velneo");
    const p = pasosPreparar(app, esquema(), diag());
    expect(p.map((x) => `${x.id}:${x.estado}`)).toEqual(["conexion:ok", "rol-admin:ok", "inspector:pendiente"]);
    expect(p[2]!.ficheros![0]!.nombre).toBe("FWK_INSPECTOR.js");
    const con = pasosPreparar(app, esquema({ inspector: { contrato: "1.2", huella: "x", generado: "y" } }), diag());
    expect(con.at(-1)).toMatchObject({ estado: "ok" });
    expect(con.at(-1)!.ficheros).toBeUndefined();
  });

  it("sin conexión: el primer paso lo dice y trae qué hacer", async () => {
    const { pasosPreparar } = await import("../lib/preparar-velneo");
    const p = pasosPreparar(app, null, { ...diag(), ok: false, sinEmpezar: "Falta VELNEO_URL en el .env de la app", conexion: null, roles: [] });
    expect(p[0]).toMatchObject({ id: "conexion", estado: "error", mensaje: "Falta VELNEO_URL en el .env de la app" });
  });

  it("login: campos en USR_M, cada proceso con sus variables y su permiso, y los scripts con la tabla del inspector", async () => {
    const { pasosPreparar } = await import("../lib/preparar-velneo");
    const conLogin = { ...app, login: {}, sesion: { variables: { EMPRESA: { tipo: "texto" } } } };
    // Nada hecho todavía; USR_M la ve el esquema (con su idRef del inspector) pero sin campos FWK_*.
    const usr = { id: "USR_M", idRef: "velneo_verp_2_dat/USR_M", campos: [{ id: "ID" }, { id: "NAME" }, { id: "PWD" }], indices: [] };
    let p = pasosPreparar(conLogin, esquema({ tablas: [usr] as never }), diag({ login: { estado: "error", mensaje: "x", faltan: ["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA", "FWK_SESION_INICIO"] } }));
    expect(p.filter((x) => x.grupo === "Login").map((x) => `${x.id}:${x.estado}`)).toEqual([
      "campos-usuarios:pendiente",
      "login-FWK_LOGIN_INICIO:pendiente",
      "login-FWK_LOGIN:pendiente",
      "login-FWK_SESION_VALIDA:pendiente",
      "login-FWK_SESION_INICIO:pendiente",
    ]);
    expect(p.find((x) => x.id === "campos-usuarios")!.campos!.map((c) => c.id)).toContain("FWK_BLOQ_HASTA");
    const script = p.find((x) => x.id === "login-FWK_LOGIN")!.ficheros![0]!;
    expect(script.nombre).toBe("FWK_LOGIN.js");
    expect(script.contenido).toContain('var TABLA_USUARIOS = "velneo_verp_2_dat/USR_M";');

    // Campos hechos; FWK_LOGIN creado sin CLAVE (o privada); los demás bien pero sin permiso uno de ellos.
    const campos = ["ID", "NAME", "PWD", "FWK_ACTIVO", "FWK_METODO", "FWK_ROLES", "FWK_EMPRESA", "FWK_SUJETO", "FWK_INTENTOS", "FWK_BLOQ_HASTA"].map((id) => ({ id }));
    const v = (...ids: string[]) => ids.map((id) => ({ id }));
    const procesos = [
      { id: "FWK_LOGIN_INICIO", variables: v("USUARIO", "METODO") },
      { id: "FWK_LOGIN", variables: v("USUARIO", "OK", "ID_USUARIO", "NOMBRE", "ROLES", "MENSAJE") },
      { id: "FWK_SESION_VALIDA", variables: v("ID_USUARIO", "OK") },
      { id: "FWK_SESION_INICIO", variables: v("ID_USUARIO", "ROL", "EMPRESA") },
    ];
    p = pasosPreparar(conLogin, esquema({ tablas: [{ ...usr, campos }] as never, procesos: procesos as never }), diag({ login: { estado: "error", mensaje: "x", faltan: ["FWK_SESION_VALIDA"] } }));
    const login = Object.fromEntries(p.filter((x) => x.grupo === "Login").map((x) => [x.id, x]));
    expect(login["campos-usuarios"]!.estado).toBe("ok");
    expect(login["login-FWK_LOGIN_INICIO"]!.estado).toBe("ok");
    expect(login["login-FWK_LOGIN"]).toMatchObject({ estado: "error", mensaje: expect.stringContaining("CLAVE") });
    expect(login["login-FWK_SESION_VALIDA"]).toMatchObject({ estado: "error", mensaje: expect.stringMatching(/no lo puede ejecutar/) });
    expect(login["login-FWK_SESION_INICIO"]!.estado).toBe("ok");
  });

  it("USR_M fuera del esquema: aviso (no se puede comprobar) y los pasos igualmente", async () => {
    const { pasosPreparar } = await import("../lib/preparar-velneo");
    const p = pasosPreparar({ ...app, login: {} }, esquema(), diag({ login: { estado: "ok", mensaje: "", faltan: [] } }));
    expect(p.find((x) => x.id === "campos-usuarios")).toMatchObject({ estado: "aviso", mensaje: expect.stringMatching(/no ve la tabla USR_M/) });
    expect(p.find((x) => x.id === "login-FWK_LOGIN")!.ficheros![0]!.contenido).toContain('var TABLA_USUARIOS = "verp_dat/USR_M";');
  });

  it("correos: la bandeja de salida campo a campo y FWK_CORREO.js con el idRef de la bandeja", async () => {
    const { pasosPreparar } = await import("../lib/preparar-velneo");
    const conCorreos = { ...app, id: "pedidos", correos: { plantillas: { x: {} } } };
    let p = pasosPreparar(conCorreos, esquema(), diag());
    const cola = p.find((x) => x.id === "cola-correo")!;
    expect(cola).toMatchObject({ estado: "pendiente", grupo: "Correos" });
    expect(cola.campos!.map((c) => c.id)).toContain("PROX_TIM");
    expect(cola.pasos![0]).toMatch(/nueva tabla FWK_CORREO_COLA/);
    expect(p.find((x) => x.id === "fwk-correo")).toMatchObject({ estado: "aviso" });
    const campos = ["ID", "APP", "PLANTILLA", "PARA", "CC", "CCO", "TABLA", "CLAVE", "DATOS", "ESTADO", "INTENTOS", "PROX_TIM", "ERROR", "ORIGEN", "ALT_TIM", "ENV_TIM"].map((id) => ({ id }));
    p = pasosPreparar(conCorreos, esquema({ tablas: [{ id: "FWK_CORREO_COLA", idRef: "ped_dat/FWK_CORREO_COLA", campos }] as never }), diag());
    expect(p.find((x) => x.id === "cola-correo")).toMatchObject({ estado: "ok" });
    const js = p.find((x) => x.id === "fwk-correo")!.ficheros![0]!;
    expect(js.nombre).toBe("FWK_CORREO.js");
    expect(js.contenido).toContain('var TABLA_COLA = "ped_dat/FWK_CORREO_COLA";');
    expect(p.find((x) => x.id === "fwk-correo")!.pasos!.join(" ")).toContain('APP = "pedidos"');
    // Sin plantillas de correo, nada de esto.
    expect(pasosPreparar(app, esquema(), diag()).some((x) => x.grupo === "Correos")).toBe(false);
  });
});
