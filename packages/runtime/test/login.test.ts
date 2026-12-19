import type { App } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { comprobarCredenciales, destinoSeguro, empresasDe, empresaValida, rolesDeApp, sigueActiva, variablesSesion, type LlamarProceso } from "../lib/login";
import { AlmacenSesiones } from "../lib/sesiones";

const app = {
  roles: [
    { id: "admin", nombre: "Administración", apiKeyEnv: "K1" },
    { id: "almacen", nombre: "Almacén", apiKeyEnv: "K2" },
  ],
  sesion: { variables: { EMPRESA: { tipo: "texto", opcional: false } }, inicio: "FWK_SESION_INICIO" },
} as unknown as App;

/** Velneo falso: un usuario FRAN / 1234 con roles "admin, otro". */
function velneo(roles = "admin, otro", metodo = "velneo") {
  const llamadas: [string, Record<string, unknown>][] = [];
  const llamar: LlamarProceso = async (proceso, args) => {
    llamadas.push([proceso, args]);
    if (proceso === "FWK_LOGIN_INICIO") return { USUARIO: args.USUARIO, METODO: metodo };
    if (proceso === "FWK_LOGIN") {
      const ok = args.USUARIO === "FRAN" && args.CLAVE === "1234";
      return ok
        ? { OK: true, ID_USUARIO: "FRAN", NOMBRE: "Fran García", ROLES: roles, MENSAJE: "", CLAVE: "" }
        : { OK: false, ID_USUARIO: "", MENSAJE: "Usuario o contraseña incorrectos", CLAVE: "" };
    }
    if (proceso === "FWK_SESION_INICIO") return { EMPRESA: "01", EJERCICIO: 2026, OTRA: "no declarada" };
    if (proceso === "FWK_SESION_EMPRESAS") return { EMPRESAS: args.ROL === "admin" ? '[{"id":"01","nombre":"Granja Norte"},{"id":"02","nombre":"Granja Sur"},{"id":"01","nombre":"repetida"}]' : "" };
    if (proceso === "FWK_SESION_VALIDA") return { OK: args.ID_USUARIO === "FRAN" ? 1 : 0 };
    throw new Error(`proceso inesperado ${proceso}`);
  };
  return { llamar, llamadas };
}

describe("login con Velneo", () => {
  it("usuario y contraseña correctos: id, nombre y solo los roles que existen en la app", async () => {
    const v = velneo();
    const r = await comprobarCredenciales(app, " FRAN ", "1234", v.llamar);
    expect(r).toEqual({ ok: true, usuario: { id: "FRAN", nombre: "Fran García", roles: ["admin"] } });
    expect(v.llamadas.map((l) => l[0])).toEqual(["FWK_LOGIN_INICIO", "FWK_LOGIN"]);
  });

  it("el método no distingue mayúsculas (campos alfabéticos de Velneo en mayúsculas)", async () => {
    expect((await comprobarCredenciales(app, "FRAN", "1234", velneo("admin", "VELNEO ").llamar)).ok).toBe(true);
  });

  it("contraseña mal: el mensaje de Velneo", async () => {
    expect(await comprobarCredenciales(app, "FRAN", "mal", velneo().llamar)).toEqual({ ok: false, mensaje: "Usuario o contraseña incorrectos" });
  });

  it("sin datos no se llama a Velneo", async () => {
    const v = velneo();
    expect((await comprobarCredenciales(app, "", "", v.llamar)).ok).toBe(false);
    expect(v.llamadas).toEqual([]);
  });

  it("sin ningún rol de la app no entra", async () => {
    expect(await comprobarCredenciales(app, "FRAN", "1234", velneo("ventas").llamar)).toEqual({ ok: false, mensaje: "Tu usuario no tiene ningún rol de esta app" });
  });

  it("método externo: aún no disponible y no se envía la contraseña", async () => {
    const v = velneo("admin", "microsoft");
    const r = await comprobarCredenciales(app, "FRAN", "1234", v.llamar);
    expect(r.ok).toBe(false);
    expect(v.llamadas.map((l) => l[0])).toEqual(["FWK_LOGIN_INICIO"]);
  });

  it("variables de sesión: solo las declaradas en app.json", async () => {
    const v = velneo();
    expect(await variablesSesion(app, "FRAN", "admin", v.llamar)).toEqual({ EMPRESA: "01" });
    expect(v.llamadas[0]).toEqual(["FWK_SESION_INICIO", { ID_USUARIO: "FRAN", ROL: "admin" }]);
    const sinSesion = { ...app, sesion: undefined } as App;
    expect(await variablesSesion(sinSesion, "FRAN", "admin", v.llamar)).toEqual({});
  });

  it("empresas: Velneo da la lista; la elegida va a FWK_SESION_INICIO y la variable vale siempre la elegida", async () => {
    const conEmp = { ...app, sesion: { ...app.sesion!, empresas: { proceso: "FWK_SESION_EMPRESAS", variable: "EMPRESA" } } } as App;
    const v = velneo();
    const lista = await empresasDe(conEmp, "FRAN", "admin", v.llamar);
    expect(lista).toEqual([
      { id: "01", nombre: "Granja Norte" },
      { id: "02", nombre: "Granja Sur" },
    ]);
    expect(v.llamadas[0]).toEqual(["FWK_SESION_EMPRESAS", { ID_USUARIO: "FRAN", ROL: "admin" }]);
    expect(await empresasDe(conEmp, "FRAN", "almacen", v.llamar)).toEqual([]);
    expect(await empresasDe(app, "FRAN", "admin", v.llamar)).toBeNull();
    // FWK_SESION_INICIO devuelve EMPRESA 01, pero se eligió la 02: manda la elegida (y comprobada).
    expect(await variablesSesion(conEmp, "FRAN", "admin", v.llamar, "02")).toEqual({ EMPRESA: "02" });
    expect(v.llamadas.at(-1)).toEqual(["FWK_SESION_INICIO", { ID_USUARIO: "FRAN", ROL: "admin", EMPRESA: "02" }]);
    expect(empresaValida(lista!, "02")?.nombre).toBe("Granja Sur");
    expect(empresaValida(lista!, "99")).toBeNull();
    expect(empresaValida(lista!, ["01"])).toBeNull();
  });

  it("FWK_SESION_VALIDA", async () => {
    const v = velneo();
    expect(await sigueActiva("FRAN", v.llamar)).toBe(true);
    expect(await sigueActiva("OTRO", v.llamar)).toBe(false);
  });

  it("roles y destino seguro", () => {
    expect(rolesDeApp(app, "almacen;admin, admin ,x")).toEqual(["almacen", "admin"]);
    expect(rolesDeApp(app, "ADMIN,Almacen")).toEqual(["admin", "almacen"]);
    expect(destinoSeguro("/articulos?p=2", "/")).toBe("/articulos?p=2");
    expect(destinoSeguro("//malo.com", "/")).toBe("/");
    expect(destinoSeguro("https://malo.com", "/")).toBe("/");
    expect(destinoSeguro("/entrar", "/inicio")).toBe("/inicio");
    expect(destinoSeguro(null, "/inicio")).toBe("/inicio");
  });
});

describe("almacén de sesiones", () => {
  it("caduca por falta de uso y el uso la renueva", () => {
    let t = 0;
    const a = new AlmacenSesiones(() => t);
    const s = a.crear({ id: "FRAN", nombre: "Fran", roles: ["admin"], rol: "admin" }, {});
    expect(s.id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    t = 7 * 3600_000;
    expect(a.obtener(s.id, 8)).not.toBeNull();
    t += 7 * 3600_000;
    expect(a.obtener(s.id, 8)).not.toBeNull();
    t += 9 * 3600_000;
    expect(a.obtener(s.id, 8)).toBeNull();
    expect(a.obtener("inventado", 8)).toBeNull();
  });

  it("validación periódica", () => {
    let t = 0;
    const a = new AlmacenSesiones(() => t);
    const s = a.crear({ id: "FRAN", nombre: "Fran", roles: ["admin"], rol: "admin" }, {});
    expect(a.necesitaValidacion(s, 5)).toBe(false);
    t = 5 * 60_000;
    expect(a.necesitaValidacion(s, 5)).toBe(true);
    a.validada(s);
    expect(a.necesitaValidacion(s, 5)).toBe(false);
  });

  it("el paso de elegir rol solo se puede usar una vez y caduca en 5 minutos", () => {
    let t = 0;
    const a = new AlmacenSesiones(() => t);
    const p = a.crearPendiente({ id: "FRAN", nombre: "Fran", roles: ["admin", "almacen"] });
    expect(a.tomarPendiente(p.id)?.usuario.id).toBe("FRAN");
    expect(a.tomarPendiente(p.id)).toBeNull();
    const p2 = a.crearPendiente({ id: "FRAN", nombre: "Fran", roles: ["admin"] });
    t = 6 * 60_000;
    expect(a.tomarPendiente(p2.id)).toBeNull();
  });
});
