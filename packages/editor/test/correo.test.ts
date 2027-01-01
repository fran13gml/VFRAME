import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));

describe("correo saliente", () => {
  const antes = { ...process.env };
  afterEach(() => {
    for (const k of ["VFRAME_CORREO", "VFRAME_CORREO_CARPETA", "VFRAME_SMTP_HOST"]) if (antes[k] === undefined) delete process.env[k];
  });

  it("apagado por defecto y si falta lo que necesita cada modo", async () => {
    const { modoCorreo, enviarCorreo } = await import("../lib/correo/correo");
    delete process.env.VFRAME_CORREO;
    expect(modoCorreo()).toBe("apagado");
    process.env.VFRAME_CORREO = "smtp";
    expect(modoCorreo()).toBe("apagado"); // sin VFRAME_SMTP_HOST
    process.env.VFRAME_CORREO = "fichero";
    expect(modoCorreo()).toBe("apagado"); // sin carpeta
    expect(await enviarCorreo({ para: "a@b.es", asunto: "x", parrafos: ["y"] })).toBe(false);
  });

  it("modo fichero: un .json por correo, con texto y HTML escapado; direcciones raras no se envían", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vf-correo-"));
    process.env.VFRAME_CORREO = "fichero";
    process.env.VFRAME_CORREO_CARPETA = dir;
    const { enviarCorreo } = await import("../lib/correo/correo");
    expect(await enviarCorreo({ para: "ana@x.es", asunto: "Hola", parrafos: ["<b>uno</b> & dos"], enlace: { texto: "Ir", url: "https://x.es/a?b=1&c=2" }, pie: "pie" })).toBe(true);
    expect(await enviarCorreo({ para: "no es un correo", asunto: "x", parrafos: [] })).toBe(false);
    expect(await enviarCorreo({ para: "a@b.es>\nBcc: otro@x.es", asunto: "x", parrafos: [] })).toBe(false);
    const fs = readdirSync(dir);
    expect(fs).toHaveLength(1);
    const c = JSON.parse(readFileSync(join(dir, fs[0]!), "utf8"));
    expect(c).toMatchObject({ para: "ana@x.es", asunto: "Hola", enlace: "https://x.es/a?b=1&c=2" });
    expect(c.texto).toContain("Ir: https://x.es/a?b=1&c=2");
    expect(c.html).toContain("&lt;b&gt;uno&lt;/b&gt; &amp; dos");
    expect(c.html).not.toContain("<b>uno</b>");
    rmSync(dir, { recursive: true, force: true });
  });
});

describe.skipIf(!hayPg)("correo: cuentas en PostgreSQL", () => {
  let borrar: () => Promise<void> = async () => undefined;
  let A = "";
  beforeAll(async () => {
    ({ borrar } = await prepararPg());
    const { crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    A = randomUUID();
    await crearEspacio(A, "Espacio A");
  });
  afterAll(() => borrar());

  it("contraseña olvidada: enlace solo si hay cuenta y con límite de peticiones", async () => {
    const c = await import("../lib/auth/cuentas");
    const { testigo } = await c.crearPropietario("ana@a.es", "Ana", A);
    await c.usarEnlaceClave(testigo, "la clave de Ana 1");
    expect(await c.pedirEnlaceClave("nadie@a.es", "9.9.9.1")).toBeNull();
    const r = await c.pedirEnlaceClave(" ANA@a.es ", "9.9.9.1");
    expect(r).toMatchObject({ email: "ana@a.es", nombre: "Ana" });
    expect(await c.leerEnlaceClave(r!.testigo)).toEqual({ email: "ana@a.es", nombre: "Ana" });
    // El mismo límite que entrar: tras 5 peticiones para ese email, nada (desde otra IP también).
    for (let i = 0; i < 4; i++) await c.pedirEnlaceClave("ana@a.es", `9.9.8.${i}`);
    expect(await c.pedirEnlaceClave("ana@a.es", "9.9.7.1")).toBeNull();
  });

  it("avisos de soporte: editores y propietarios que los quieren; la asignada sola", async () => {
    const c = await import("../lib/auth/cuentas");
    const ana = (await c.buscarCuenta("ana@a.es"))!;
    const t = await c.crearInvitacion(A, ana.id, "editor");
    await c.aceptarInvitacion(t, { email: "luis@a.es", nombre: "Luis", clave: "la clave de Luis" });
    const t2 = await c.crearInvitacion(A, ana.id, "lectura");
    await c.aceptarInvitacion(t2, { email: "bea@a.es", nombre: "Bea", clave: "la clave de Bea!" });
    expect((await c.destinatariosSoporte(A)).map((d) => d.email)).toEqual(["ana@a.es", "luis@a.es"]);
    const luis = (await c.buscarCuenta("luis@a.es"))!;
    expect((await c.destinatariosSoporte(A, luis.id)).map((d) => d.email)).toEqual(["luis@a.es"]);
    await c.ponerAvisosSoporte(luis.id, false);
    expect(await c.avisosSoporte(luis.id)).toBe(false);
    expect((await c.destinatariosSoporte(A)).map((d) => d.email)).toEqual(["ana@a.es"]);
    expect(await c.destinatariosSoporte(A, luis.id)).toEqual([]);
  });
});
