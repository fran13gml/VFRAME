import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));
/** La cookie de la «petición» de cada prueba. */
let cookie: string | undefined;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "vframe_sesion" && cookie ? { value: cookie } : undefined) }) }));
vi.mock("next/navigation", () => ({
  redirect: (a: string) => {
    throw new Error(`REDIRECT ${a}`);
  },
}));
process.env.VFRAME_SCRYPT_LOGN = "10";

describe("modo ficheros: todo como siempre", () => {
  it("sin cookie se ejecuta, con permiso de propietario", async () => {
    delete process.env.VFRAME_ALMACEN;
    const { accion, contextoActual } = await import("../lib/sesion");
    const f = accion("propietario", async (x: number) => [x, contextoActual()?.permiso, contextoActual()?.modo]);
    expect(await f(1)).toEqual([1, "propietario", "ficheros"]);
  });
});

describe.skipIf(!hayPg)("en la nube: sesión y permiso antes de nada", () => {
  let borrar: () => Promise<void> = async () => undefined;
  const A = randomUUID();
  const B = randomUUID();
  const t: Record<string, string> = {};
  beforeAll(async () => {
    ({ borrar } = await prepararPg());
    process.env.VFRAME_ALMACEN = "postgres";
    const { crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const c = await import("../lib/auth/cuentas");
    await crearEspacio(A, "A");
    await crearEspacio(B, "B");
    for (const [quien, espacio] of [["ana", A], ["bea", B]] as const) {
      const { testigo } = await c.crearPropietario(`${quien}@x.es`, quien, espacio);
      await c.usarEnlaceClave(testigo, `la clave de ${quien}`);
      t[quien] = ((await c.entrar(`${quien}@x.es`, `la clave de ${quien}`, "9.9.9.9")) as { testigo: string }).testigo;
    }
    const ana = (await c.buscarCuenta("ana@x.es"))!;
    const inv = await c.crearInvitacion(A, ana.id, "lectura");
    t.lola = ((await c.aceptarInvitacion(inv, { email: "lola@x.es", nombre: "Lola", clave: "la clave de lola" })) as { testigo: string }).testigo;
  });
  afterAll(async () => {
    delete process.env.VFRAME_ALMACEN;
    await borrar();
  });

  it("sin sesión no se ejecuta nada (ni las de lectura)", async () => {
    const { accion, SinPermiso } = await import("../lib/sesion");
    let ejecutada = false;
    const f = accion("lectura", async () => (ejecutada = true));
    cookie = undefined;
    await expect(f()).rejects.toBeInstanceOf(SinPermiso);
    cookie = "inventada-pero-suficientemente-larga";
    await expect(f()).rejects.toThrow(/sesión ha caducado/);
    expect(ejecutada).toBe(false);
  });

  it("lectura no guarda; el propietario sí; dentro, almacenes() es SU espacio", async () => {
    const { accion } = await import("../lib/sesion");
    const { almacenes } = await import("../lib/almacenes");
    const crear = accion("editor", async (id: string) => {
      await almacenes().apps.crear(id, { app: { modelo: "0.5", id, nombre: id }, paginas: [], esquema: null, secretos: {} });
      return (await almacenes().apps.listar()).map((a) => a.id);
    });
    const listar = accion("lectura", async () => (await almacenes().apps.listar()).map((a) => a.id));
    cookie = t.lola;
    await expect(crear("de-lola")).rejects.toThrow(/solo lectura/);
    cookie = t.ana;
    expect(await crear("de-ana")).toEqual(["de-ana"]);
    cookie = t.lola;
    expect(await listar()).toEqual(["de-ana"]); // Lola ve lo de su espacio
    cookie = t.bea;
    expect(await listar()).toEqual([]); // Bea, de otro espacio, no ve nada
    expect(() => almacenes()).toThrow(/Sin espacio/); // fuera de una acción comprobada, nada
  });

  it("propietario: solo el propietario; con el segundo factor pendiente, nada; la cuenta sin espacio, solo lo de la cuenta", async () => {
    const { accion } = await import("../lib/sesion");
    const c = await import("../lib/auth/cuentas");
    const soloPropietario = accion("propietario", async () => "hecho");
    const deLaCuenta = accion("cuenta", async () => "cuenta");
    cookie = t.lola;
    await expect(soloPropietario()).rejects.toThrow(/Solo el propietario/);
    cookie = t.ana;
    expect(await soloPropietario()).toBe("hecho");
    // Ana activa el segundo factor: una sesión nueva no vale hasta el código.
    const ana = (await c.buscarCuenta("ana@x.es"))!;
    const { secreto } = await c.iniciarTotp(ana.id, ana.email);
    const { codigoTotp, desdeBase32 } = await import("../lib/auth/totp");
    await c.activarTotp(ana.id, codigoTotp(desdeBase32(secreto), Date.now() / 1000));
    cookie = ((await c.entrar("ana@x.es", "la clave de ana", "9.9.9.8")) as { testigo: string }).testigo;
    await expect(accion("lectura", async () => 1)()).rejects.toThrow(/segundo factor/);
    await expect(deLaCuenta()).rejects.toThrow(/segundo factor/);
    // Quitada del espacio: lo de la cuenta sí (para elegir otro), lo del espacio no.
    const lola = (await c.buscarCuenta("lola@x.es"))!;
    await c.quitarMiembro(A, ana.id, lola.id);
    cookie = t.lola;
    expect(await deLaCuenta()).toBe("cuenta");
    await expect(accion("lectura", async () => 1)()).rejects.toThrow(/ningún espacio/);
  });

  it("las páginas mandan a entrar, al código o a elegir espacio", async () => {
    const { exigirPagina } = await import("../lib/sesion");
    cookie = undefined;
    await expect(exigirPagina("lectura", async () => "x")).rejects.toThrow("REDIRECT /entrar");
    cookie = t.lola;
    await expect(exigirPagina("lectura", async () => "x")).rejects.toThrow("REDIRECT /espacios");
    cookie = t.bea;
    expect(await exigirPagina("lectura", async (ctx) => ctx.espacio?.nombre)).toBe("B");
  });
});
