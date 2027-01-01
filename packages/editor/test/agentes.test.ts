import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));

describe.skipIf(!hayPg)("agentes en PostgreSQL", () => {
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
    const { enEspacio } = await import("../lib/postgres/bd");
    await enEspacio(A, (c) => c.query("INSERT INTO apps (espacio, id, nombre) VALUES ($1, 'pedidos', 'Pedidos'), ($1, 'almacen', 'Almacén')", [A]));
  });
  afterAll(() => borrar());

  it("emparejar: código de un solo uso, credencial por huella; quitar el agente la anula", async () => {
    const s = await import("../lib/agentes/almacen");
    const codigo = await s.crearCodigo(A, "Granja Navarro", null);
    expect(codigo).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(await s.emparejar("AAAA-BBBB-CCCC", "1.0")).toBeNull();
    // Sin guiones y en minúsculas también vale (se dicta).
    const r = (await s.emparejar(codigo.replace(/-/g, "").toLowerCase(), "1.2.3"))!;
    expect(r).toMatchObject({ espacio: A, espacioNombre: "Espacio A", nombre: "Granja Navarro" });
    expect(await s.emparejar(codigo, "1.2.3")).toBeNull(); // una sola vez
    expect(await s.agenteDeCredencial(r.credencial)).toEqual({ espacio: A, agente: r.agente });
    expect(await s.agenteDeCredencial("x".repeat(43))).toBeNull();
    const lista = await s.listarAgentes(A);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ nombre: "Granja Navarro", runtime: "1.2.3", despliegues: [] });
    expect(await s.listarAgentes(B)).toEqual([]);

    // Despliegues: subdominio válido y único por agente; fijar la versión; lo que informa.
    expect(await s.ponerDespliegue(A, r.agente, "pedidos", "no vale", null)).toMatchObject({ ok: false });
    expect(await s.ponerDespliegue(A, r.agente, "pedidos", "Pedidos.Navarro.es", null)).toEqual({ ok: true });
    expect(await s.ponerDespliegue(A, r.agente, "almacen", "pedidos.navarro.es", null)).toMatchObject({ ok: false, mensaje: expect.stringMatching(/ya lo usa «pedidos»/) });
    expect(await s.ponerDespliegue(A, r.agente, "almacen", "almacen.navarro.es", 3)).toEqual({ ok: true });
    expect(await s.ponerDespliegue(B, r.agente, "pedidos", "b.navarro.es", null)).toMatchObject({ ok: false, mensaje: "Ese agente no existe" });
    expect(await s.fijarVersion(A, "pedidos", 5)).toEqual([r.agente]);
    expect(await s.desplieguesDeAgente(A, r.agente)).toEqual([
      { app: "almacen", host: "almacen.navarro.es", version: 3 },
      { app: "pedidos", host: "pedidos.navarro.es", version: 5 },
    ]);
    await s.guardarInforme(A, r.agente, "1.2.4", [{ app: "pedidos", actual: 5, guardadas: [4, 5], sinEnv: false, error: null }]);
    expect((await s.listarAgentes(A))[0]).toMatchObject({ runtime: "1.2.4", informe: [{ app: "pedidos", actual: 5 }], visto: expect.any(String) });

    // El token de «Ayuda» se calcula y cambia con la versión.
    process.env.VFRAME_CLAVE_MAESTRA ??= "x";
    const t5 = s.tokenSoporteAgente(A, r.agente, "pedidos", 5);
    expect(t5).toBe(s.tokenSoporteAgente(A, r.agente, "pedidos", 5));
    expect(t5).not.toBe(s.tokenSoporteAgente(A, r.agente, "pedidos", 6));

    expect(await s.quitarAgente(B, r.agente)).toBe(false); // otro espacio no puede
    expect(await s.quitarAgente(A, r.agente)).toBe(true);
    expect(await s.agenteDeCredencial(r.credencial)).toBeNull();
  });
});
