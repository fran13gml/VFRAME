/**
 * Los scripts del login (velneo/FWK_LOGIN*.js, FWK_SESION_*.js) ejecutados con un Velneo de mentira: tabla de usuarios
 * en memoria, transacciones y theApp.calculateHash con los hashes de Node. Comprueba la lógica; lo que depende del
 * motor de Velneo (tipos de fecha, setVar numérico) queda marcado [VALIDAR] en los scripts.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LOGIN_VERP, procesosLoginDe, scriptsLogin, variablesProcesoLogin } from "../src/index.js";

type Fila = Record<string, unknown>;
const ALG: Record<string, string> = { Sha2_256: "sha256", Sha2_512: "sha512", Sha1: "sha1", Md5: "md5", Sha3_256: "sha3-256" };

function velneo(filas: Fila[]) {
  const vars = new Map<string, unknown>();
  let trans = 0;
  const campoDe: Record<string, string> = { NAME: "NAME", ID: "ID" };
  class Reg {
    constructor(private f: Fila) {}
    fieldToString(c: string) { const v = this.f[c]; return v === undefined || v === null ? "" : String(v); }
    fieldToInt(c: string) { return Number(this.f[c] ?? 0) | 0; }
    fieldToBool(c: string) { return !!this.f[c]; }
    fieldToDateTime(c: string) { return this.f[c] as Date; }
    isFieldEmpty(c: string) { return this.f[c] === undefined || this.f[c] === null || this.f[c] === ""; }
    setField(c: string, v: unknown) { this.f[c] = v; }
    modifyRegister() { if (!trans) throw new Error("modificar sin transacción"); return true; }
  }
  class VRegisterList {
    private res: Fila[] = [];
    setTable(t: string) { if (t !== LOGIN_VERP.tabla) throw new Error(`tabla ${t}`); return true; }
    load(indice: string, partes: unknown[]) { this.res = filas.filter((f) => f[campoDe[indice]!] === partes[0]); return true; }
    size() { return this.res.length; }
    clear() { this.res = []; }
    readAt(i: number) { return new Reg(this.res[i]!); }
    readLockingAt(i: number) { if (!trans) throw new Error("bloquear sin transacción"); return new Reg(this.res[i]!); }
  }
  const theRoot = {
    varToString: (id: string) => String(vars.get(id) ?? ""),
    setVar: (id: string, v: unknown) => vars.set(id, v),
    beginTrans: () => { trans++; },
    commitTrans: () => { trans--; },
    rollbackTrans: () => { trans--; },
    existTrans: () => trans > 0,
  };
  const theApp = { calculateHash: (alg: string, t: string) => (ALG[alg] ? createHash(ALG[alg]!).update(t, "utf8").digest("hex") : "") };
  const ejecutar = (codigo: string, entrada: Record<string, unknown>) => {
    vars.clear();
    for (const [k, v] of Object.entries(entrada)) vars.set(k, v);
    new Function("theRoot", "theApp", "VRegisterList", "VRegister", "importClass", codigo)(theRoot, theApp, VRegisterList, Reg, () => undefined);
    expect(trans).toBe(0);
    return Object.fromEntries(vars);
  };
  return { ejecutar };
}

const app = { login: {}, sesion: { variables: { EMPRESA: { tipo: "texto" }, EJERCICIO: { tipo: "numero" } } } };
const pieza = (n: string) => scriptsLogin(app).find((p) => p.nombre === n)!.contenido;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

describe("login en Velneo (scripts JS)", () => {
  it("qué procesos y variables pide cada app", () => {
    expect(procesosLoginDe({})).toEqual([]);
    expect(procesosLoginDe({ login: {} })).toEqual(["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA"]);
    expect(procesosLoginDe(app)).toEqual(["FWK_LOGIN_INICIO", "FWK_LOGIN", "FWK_SESION_VALIDA", "FWK_SESION_INICIO"]);
    expect(variablesProcesoLogin("FWK_SESION_INICIO", app.sesion.variables).map((v) => `${v.id}:${v.tipo}`)).toEqual(["ID_USUARIO:Alfa", "ROL:Alfa", "EMPRESA:Alfa", "EJERCICIO:Numérica"]);
    expect(scriptsLogin(app).map((p) => p.nombre)).toEqual(["FWK_LOGIN_INICIO.js", "FWK_LOGIN.js", "FWK_SESION_VALIDA.js", "FWK_SESION_INICIO.js"]);
  });

  it("la configuración de la app se escribe en el script", () => {
    const s = scriptsLogin({ login: {} }, { tabla: "mi_dat/USUARIOS", campoClave: "CLAVE_WEB", modoClave: "Sha2_256" })[1]!.contenido;
    expect(s).toContain('var TABLA_USUARIOS = "mi_dat/USUARIOS";');
    expect(s).toContain('var CAMPO_CLAVE = "CLAVE_WEB";');
    expect(s).toContain('var MODO_CLAVE = "Sha2_256";');
    expect(s).not.toContain("verp_dat");
    expect(pieza("FWK_SESION_INICIO.js")).toMatch(/EMPRESA: "FWK_EMPRESA",\n\s+EJERCICIO: function/);
  });

  it("contraseña en claro, en mayúsculas en USR_M, y el contador de fallos con bloqueo", () => {
    const pepe: Fila = { ID: 7, NAME: "PEPE", PWD: "Secreta1", FWK_ACTIVO: true, FWK_ROLES: "ADMIN,almacen", FWK_INTENTOS: 0 };
    const v = velneo([pepe]);
    const bien = v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "pepe", CLAVE: "Secreta1" });
    expect(bien).toMatchObject({ OK: true, ID_USUARIO: "7", NOMBRE: "PEPE", ROLES: "ADMIN,almacen", MENSAJE: "", CLAVE: "" });
    // Distingue mayúsculas; nunca devuelve la clave.
    const mal = v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "pepe", CLAVE: "secreta1" });
    expect(mal).toMatchObject({ OK: false, ID_USUARIO: "", MENSAJE: "Usuario o contraseña incorrectos", CLAVE: "" });
    expect(pepe.FWK_INTENTOS).toBe(1);
    for (let i = 0; i < 4; i++) v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "pepe", CLAVE: "mal" });
    expect(pepe.FWK_INTENTOS).toBe(0);
    expect((pepe.FWK_BLOQ_HASTA as Date).getTime()).toBeGreaterThan(Date.now() + 14 * 60000);
    expect(v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "pepe", CLAVE: "Secreta1" })).toMatchObject({ OK: false, MENSAJE: expect.stringMatching(/Demasiados intentos/) });
    expect(v.ejecutar(pieza("FWK_SESION_VALIDA.js"), { ID_USUARIO: "7" })).toMatchObject({ OK: false });
    pepe.FWK_BLOQ_HASTA = new Date(Date.now() - 1000);
    expect(v.ejecutar(pieza("FWK_SESION_VALIDA.js"), { ID_USUARIO: "7" })).toMatchObject({ OK: true });
  });

  it("contraseña con hash: se compara el hash de lo escrito; el hash tal cual no vale", () => {
    const ana: Fila = { ID: 3, NAME: "ANA", PWD: sha("clave de Ana").toUpperCase(), FWK_ACTIVO: true, FWK_ROLES: "admin" };
    const v = velneo([ana]);
    expect(v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "ANA", CLAVE: "clave de Ana" })).toMatchObject({ OK: true, ID_USUARIO: "3" });
    expect(v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "ANA", CLAVE: sha("clave de Ana") })).toMatchObject({ OK: false });
    const luis: Fila = { ID: 4, NAME: "LUIS", PWD: createHash("sha1").update("x1").digest("hex"), FWK_ACTIVO: true, FWK_ROLES: "admin" };
    expect(velneo([luis]).ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "luis", CLAVE: "x1" })).toMatchObject({ OK: true });
  });

  it("sin acceso web o sin roles no entra; un usuario que no existe responde igual que una clave mala", () => {
    const sin: Fila = { ID: 5, NAME: "BEA", PWD: "b", FWK_ACTIVO: false, FWK_ROLES: "admin" };
    const v = velneo([sin]);
    expect(v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "bea", CLAVE: "b" })).toMatchObject({ OK: false, MENSAJE: expect.stringMatching(/no tiene acceso a la web/) });
    expect(v.ejecutar(pieza("FWK_LOGIN.js"), { USUARIO: "nadie", CLAVE: "b" })).toMatchObject({ OK: false, MENSAJE: "Usuario o contraseña incorrectos" });
    expect(v.ejecutar(pieza("FWK_LOGIN_INICIO.js"), { USUARIO: "nadie" })).toMatchObject({ METODO: "velneo" });
    sin.FWK_METODO = "MICROSOFT";
    expect(v.ejecutar(pieza("FWK_LOGIN_INICIO.js"), { USUARIO: "bea" })).toMatchObject({ METODO: "microsoft" });
  });

  it("variables de sesión: del usuario y solo con un rol suyo", () => {
    const pepe: Fila = { ID: 7, NAME: "PEPE", FWK_ACTIVO: true, FWK_ROLES: "ADMIN", FWK_EMPRESA: "E01" };
    const v = velneo([pepe]);
    expect(v.ejecutar(pieza("FWK_SESION_INICIO.js"), { ID_USUARIO: "7", ROL: "admin" })).toMatchObject({ EMPRESA: "E01", EJERCICIO: new Date().getFullYear() });
    expect(v.ejecutar(pieza("FWK_SESION_INICIO.js"), { ID_USUARIO: "7", ROL: "almacen" })).toMatchObject({ EMPRESA: "", EJERCICIO: "" });
  });
});
