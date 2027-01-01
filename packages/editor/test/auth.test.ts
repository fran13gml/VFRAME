import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { claveValida, comprobarClave, hashClave, huellaTestigo, nuevoTestigo } from "../lib/auth/claves";
import { base32, codigoTotp, comprobarTotp, desdeBase32, urlOtpauth } from "../lib/auth/totp";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));
process.env.VFRAME_SCRYPT_LOGN = "10"; // rápido en las pruebas (en producción, 17)

describe("contraseñas y testigos", () => {
  it("scrypt: comprueba la buena, rechaza la mala y los formatos raros", async () => {
    const h = await hashClave("una contraseña larga");
    expect(h).toMatch(/^scrypt\$10\$8\$1\$/);
    expect(await comprobarClave("una contraseña larga", h)).toBe(true);
    expect(await comprobarClave("una contraseña LARGA", h)).toBe(false);
    expect(await comprobarClave("x", null)).toBe(false);
    expect(await comprobarClave("x", "md5$abc")).toBe(false);
    expect(await hashClave("una contraseña larga")).not.toBe(h); // sal distinta
  });
  it("reglas mínimas de la contraseña", () => {
    expect(claveValida("corta")).toMatch(/10 caracteres/);
    expect(claveValida("          ")).toMatch(/10 caracteres/);
    expect(claveValida("diez letras")).toBeNull();
  });
  it("testigos aleatorios y su huella", () => {
    const t = nuevoTestigo();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nuevoTestigo()).not.toBe(t);
    expect(huellaTestigo(t)).toHaveLength(32);
  });
});

describe("TOTP (RFC 6238)", () => {
  const secreto = Buffer.from("12345678901234567890");
  it("los vectores del RFC 6238 (SHA1, 8 cifras)", () => {
    const v: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ];
    for (const [t, c] of v) expect(codigoTotp(secreto, t, 8)).toBe(c);
  });
  it("base32 de ida y vuelta, y el periodo de antes y de después valen", () => {
    expect(base32(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(desdeBase32("MZXW6YTBOI").toString()).toBe("foobar");
    const s = base32(secreto);
    const t = 1_800_000_000;
    const codigo = codigoTotp(secreto, t);
    expect(comprobarTotp(s, codigo, t)).toBe(Math.floor(t / 30));
    expect(comprobarTotp(s, codigo, t + 30)).not.toBeNull();
    expect(comprobarTotp(s, codigo, t + 95)).toBeNull();
    expect(comprobarTotp(s, "12345", t)).toBeNull();
    expect(urlOtpauth(s, "ana@x.es")).toBe(`otpauth://totp/Velella%3Aana%40x.es?secret=${s}&issuer=Velella&algorithm=SHA1&digits=6&period=30`);
  });
});

describe.skipIf(!hayPg)("cuentas en PostgreSQL", () => {
  let borrar: () => Promise<void> = async () => undefined;
  let A = "";
  let B = "";
  beforeAll(async () => {
    ({ borrar } = await prepararPg());
    const { crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    A = randomUUID();
    B = randomUUID();
    await crearEspacio(A, "Espacio A");
    await crearEspacio(B, "Espacio B");
  });
  afterAll(() => borrar());

  it("propietario: sin contraseña hasta usar su enlace; entrar, salir; mensajes que no dicen si el email existe", async () => {
    const c = await import("../lib/auth/cuentas");
    const { testigo } = await c.crearPropietario("Ana@Empresa.es", "Ana", A);
    expect(await c.leerEnlaceClave(testigo)).toEqual({ email: "ana@empresa.es", nombre: "Ana" });
    expect((await c.entrar("ana@empresa.es", "lo que sea", "1.1.1.1")).ok).toBe(false);
    expect(await c.usarEnlaceClave(testigo, "corta")).toEqual({ ok: false, mensaje: expect.stringMatching(/10 caracteres/) });
    expect((await c.usarEnlaceClave(testigo, "la clave de Ana 1")).ok).toBe(true);
    expect((await c.usarEnlaceClave(testigo, "otra clave larga")).ok).toBe(false); // un solo uso
    const mal = await c.entrar("ana@empresa.es", "no es esa", "1.1.1.2");
    const noExiste = await c.entrar("nadie@empresa.es", "no es esa", "1.1.1.2");
    expect(mal).toEqual(noExiste);
    const r = await c.entrar("ANA@empresa.es ", "la clave de Ana 1", "1.1.1.2", "Pruebas");
    expect(r.ok).toBe(true);
    const s = await c.leerSesion((r as { testigo: string }).testigo);
    expect(s).toMatchObject({ cuenta: { email: "ana@empresa.es", nombre: "Ana" }, espacio: { id: A, nombre: "Espacio A" }, permiso: "propietario", faltaTotp: false });
    await c.salir((r as { testigo: string }).testigo);
    expect(await c.leerSesion((r as { testigo: string }).testigo)).toBeNull();
    expect(await c.leerSesion("inventado-pero-largo-de-sobra-123")).toBeNull();
  });

  it("límite de intentos: tras 5 fallos, ni con la buena hasta que pase el rato", async () => {
    const c = await import("../lib/auth/cuentas");
    const { testigo } = await c.crearPropietario("luis@empresa.es", "Luis", B);
    await c.usarEnlaceClave(testigo, "la clave de Luis");
    for (let i = 0; i < 5; i++) expect((await c.entrar("luis@empresa.es", "mal", `2.2.2.${i}`)).ok).toBe(false);
    expect(await c.entrar("luis@empresa.es", "la clave de Luis", "2.2.2.9")).toEqual({ ok: false, mensaje: expect.stringMatching(/Demasiados intentos/) });
  });

  it("invitación: crea la cuenta con su permiso; un solo uso; lectura en su espacio y nada en otro", async () => {
    const c = await import("../lib/auth/cuentas");
    const ana = (await c.buscarCuenta("ana@empresa.es"))!;
    const t = await c.crearInvitacion(A, ana.id, "lectura", "Para Marta");
    expect(await c.leerInvitacion(t)).toMatchObject({ espacioNombre: "Espacio A", permiso: "lectura", invita: "Ana", estado: "valida" });
    expect((await c.aceptarInvitacion(t, { email: "ana@empresa.es", nombre: "Otra", clave: "la de alguien más" })).ok).toBe(false); // ese email ya tiene cuenta
    const r = await c.aceptarInvitacion(t, { email: "marta@empresa.es", nombre: "Marta", clave: "la clave de Marta" });
    expect(r.ok).toBe(true);
    expect((await c.aceptarInvitacion(t, { email: "otro@empresa.es", nombre: "Otro", clave: "la clave de otro" })).ok).toBe(false);
    const s = await c.leerSesion((r as { testigo: string }).testigo);
    expect(s).toMatchObject({ espacio: { id: A }, permiso: "lectura" });
    const marta = (await c.buscarCuenta("marta@empresa.es"))!;
    expect((await c.espaciosDe(marta.id)).map((e) => e.nombre)).toEqual(["Espacio A"]);
    expect(await c.elegirEspacio((r as { testigo: string }).testigo, marta.id, B)).toBe(false);
    expect((await c.miembrosDe(A)).map((m) => [m.nombre, m.permiso])).toEqual([
      ["Ana", "propietario"],
      ["Marta", "lectura"],
    ]);
  });

  it("miembros: no se queda sin propietario; al quitar a alguien, su sesión deja de valer en ese espacio", async () => {
    const c = await import("../lib/auth/cuentas");
    const ana = (await c.buscarCuenta("ana@empresa.es"))!;
    const marta = (await c.buscarCuenta("marta@empresa.es"))!;
    expect(await c.cambiarPermiso(A, ana.id, ana.id, "editor")).toEqual({ ok: false, mensaje: "El espacio se quedaría sin propietario" });
    expect(await c.quitarMiembro(A, ana.id, ana.id)).toEqual({ ok: false, mensaje: "El espacio se quedaría sin propietario" });
    expect((await c.cambiarPermiso(A, ana.id, marta.id, "editor")).ok).toBe(true);
    const r = await c.entrar("marta@empresa.es", "la clave de Marta", "3.3.3.3");
    const testigo = (r as { testigo: string }).testigo;
    expect((await c.leerSesion(testigo))?.permiso).toBe("editor");
    expect((await c.quitarMiembro(A, ana.id, marta.id)).ok).toBe(true);
    expect(await c.leerSesion(testigo)).toMatchObject({ espacio: null, permiso: null });
  });

  it("segundo factor: activar con un código, entrar pide código, el mismo código no vale dos veces, quitar pide la contraseña", async () => {
    const c = await import("../lib/auth/cuentas");
    const { testigo } = await c.crearPropietario("pepe@empresa.es", "Pepe", B);
    await c.usarEnlaceClave(testigo, "la clave de Pepe");
    const pepe = (await c.buscarCuenta("pepe@empresa.es"))!;
    const { secreto } = await c.iniciarTotp(pepe.id, pepe.email);
    expect((await c.activarTotp(pepe.id, "000000")).ok).toBe(false);
    const ahora = () => codigoTotp(desdeBase32(secreto), Date.now() / 1000);
    const alActivar = ahora();
    expect((await c.activarTotp(pepe.id, alActivar)).ok).toBe(true);
    const r = await c.entrar("pepe@empresa.es", "la clave de Pepe", "4.4.4.4");
    expect(r).toMatchObject({ ok: true, faltaTotp: true });
    const t = (r as { testigo: string }).testigo;
    expect((await c.leerSesion(t))?.faltaTotp).toBe(true);
    // El código que se usó al activar ya no vale.
    expect((await c.completarTotp(t, alActivar, "4.4.4.4")).ok).toBe(false);
    // Con el del periodo siguiente sí (simulado: el reloj del móvil va 30 s por delante, se admite).
    const siguiente = codigoTotp(desdeBase32(secreto), Date.now() / 1000 + 30);
    expect((await c.completarTotp(t, siguiente, "4.4.4.4")).ok).toBe(true);
    expect((await c.leerSesion(t))?.faltaTotp).toBe(false);
    expect((await c.quitarTotp(pepe.id, "no es")).ok).toBe(false);
    expect((await c.quitarTotp(pepe.id, "la clave de Pepe")).ok).toBe(true);
  });

  it("cambiar la contraseña cierra las otras sesiones; el enlace del propietario solo vale para miembros de su espacio", async () => {
    const c = await import("../lib/auth/cuentas");
    const r1 = await c.entrar("luis@empresa.es", "la clave de Luis", "5.5.5.1").catch(() => null);
    // Luis está bloqueado por los fallos de antes: su propietario (él mismo, en B) le da un enlace.
    expect(r1?.ok).toBe(false);
    const ana = (await c.buscarCuenta("ana@empresa.es"))!;
    const luis = (await c.buscarCuenta("luis@empresa.es"))!;
    expect((await c.crearEnlaceClaveEnEspacio(A, ana.id, luis.id)).ok).toBe(false); // Luis no es de A
    const pepe = (await c.buscarCuenta("pepe@empresa.es"))!;
    const e = await c.crearEnlaceClaveEnEspacio(B, pepe.id, luis.id);
    expect(e.ok).toBe(true);
    const a1 = (await c.entrar("pepe@empresa.es", "la clave de Pepe", "6.6.6.1")) as { testigo: string };
    const a2 = (await c.entrar("pepe@empresa.es", "la clave de Pepe", "6.6.6.2")) as { testigo: string };
    expect((await c.cambiarClave(pepe.id, a1.testigo, "no es", "la nueva de Pepe")).ok).toBe(false);
    expect((await c.cambiarClave(pepe.id, a1.testigo, "la clave de Pepe", "la nueva de Pepe")).ok).toBe(true);
    expect(await c.leerSesion(a1.testigo)).not.toBeNull();
    expect(await c.leerSesion(a2.testigo)).toBeNull();
  });
});
