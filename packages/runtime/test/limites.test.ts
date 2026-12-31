import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ClienteVelneo } from "@velneo-builder/conector";
import { conAuditoria, type EntradaAuditoria } from "../lib/auditoria";
import { direccionDe, Intentos, LimiteSuperado, textoEspera, Ventana } from "../lib/limites";

describe("Ventana (límite por minuto)", () => {
  it("deja pasar hasta el máximo y dice cuánto esperar", () => {
    let t = 0;
    const v = new Ventana(3, 60_000, () => t);
    expect([v.intentar("a"), v.intentar("a"), v.intentar("a")].every((p) => p.ok)).toBe(true);
    expect(v.intentar("a")).toEqual({ ok: false, esperaSegundos: 60 });
    expect(v.intentar("b").ok).toBe(true); // otra llave, otra cuenta
    t = 60_000;
    expect(v.intentar("a").ok).toBe(true); // ventana deslizante
  });
});

describe("Intentos (login)", () => {
  const op = { gratis: 3, esperaInicial: 30, esperaMaxima: 900, olvidoMs: 15 * 60_000 };
  it("tras los fallos gratis, la espera se dobla hasta el máximo", () => {
    let t = 0;
    const i = new Intentos(op, () => t);
    for (let n = 0; n < 3; n++) i.fallo("u");
    expect(i.puede("u").ok).toBe(true);
    i.fallo("u");
    expect(i.puede("u")).toEqual({ ok: false, esperaSegundos: 30 });
    t += 30_000;
    expect(i.puede("u").ok).toBe(true);
    i.fallo("u");
    expect(i.puede("u")).toEqual({ ok: false, esperaSegundos: 60 });
    for (let n = 0; n < 10; n++) i.fallo("u");
    expect(i.puede("u")).toEqual({ ok: false, esperaSegundos: 900 });
  });
  it("entrar bien borra los fallos; los viejos se olvidan", () => {
    let t = 0;
    const i = new Intentos(op, () => t);
    for (let n = 0; n < 4; n++) i.fallo("u");
    i.acierto("u");
    expect(i.puede("u").ok).toBe(true);
    for (let n = 0; n < 3; n++) i.fallo("v");
    t += 16 * 60_000;
    i.fallo("v"); // los tres anteriores ya no cuentan
    expect(i.puede("v").ok).toBe(true);
  });
  it("textos y dirección", () => {
    expect(textoEspera(45)).toBe("45 segundos");
    expect(textoEspera(60)).toBe("1 minuto");
    expect(textoEspera(125)).toBe("3 minutos");
    const h = (o: Record<string, string>) => ({ get: (n: string) => o[n] ?? null });
    expect(direccionDe(h({ "x-forwarded-for": "10.0.0.1, 192.168.1.1" }))).toBe("10.0.0.1");
    expect(direccionDe(h({}))).toBe("local");
  });
});

describe("Auditoría", () => {
  const falso = () => {
    const tablas = {
      crear: vi.fn(async () => ({ registro: { _dir: 9 } })),
      crearVarios: vi.fn(async () => []),
      modificar: vi.fn(async () => undefined),
      eliminar: vi.fn(async () => {
        throw new Error("No existe o no está en tu ámbito de datos");
      }),
      listar: vi.fn(async () => ({ registros: [] })),
    };
    const procesos = { ejecutar: vi.fn(async () => ({ variables: {} })) };
    return { tablas, procesos } as unknown as ClienteVelneo;
  };
  const quien = { app: "art", usuario: "7", rol: "comercial" };

  it("apunta cada escritura con nombres de campos, nunca valores, y también los fallos", async () => {
    const apuntadas: EntradaAuditoria[] = [];
    const c = conAuditoria(falso(), quien, { apuntar: (e) => apuntadas.push(e) }, { escrituras: new Ventana(100, 60_000), procesos: new Ventana(100, 60_000) });
    await c.tablas.crear("ART_M", { NAME: "Secreto", PVP: 10 });
    await c.tablas.modificar("ART_M", { partes: { ID: 3 } }, { PVP: 11 });
    await expect(c.tablas.eliminar("ART_M", { partes: { ID: 4 } })).rejects.toThrow("ámbito");
    await c.procesos.ejecutar("FWK_PRUEBA", { IMPORTE: 987654 });
    await c.tablas.listar("ART_M"); // las lecturas no se apuntan
    expect(apuntadas.map((e) => [e.op, e.objeto, e.ok])).toEqual([
      ["alta", "ART_M", true],
      ["modificacion", "ART_M", true],
      ["baja", "ART_M", false],
      ["proceso", "FWK_PRUEBA", true],
    ]);
    expect(apuntadas[0]).toMatchObject({ app: "art", usuario: "7", rol: "comercial", campos: ["NAME", "PVP"] });
    expect(apuntadas[1]!.clave).toEqual({ partes: { ID: 3 } });
    expect(apuntadas[3]!.campos).toEqual(["IMPORTE"]);
    // Sin la fecha: una hora como «…05.299Z» podía contener por casualidad el valor buscado.
    const sinFecha = apuntadas.map(({ fecha: _f, ...resto }) => resto);
    expect(JSON.stringify(sinFecha)).not.toMatch(/Secreto|987654/);
  });

  it("frena al pasar el límite de escrituras sin llegar a Velneo", async () => {
    const base = falso();
    const c = conAuditoria(base, quien, null, { escrituras: new Ventana(2, 60_000), procesos: new Ventana(1, 60_000) });
    await c.tablas.modificar("ART_M", { dir: 1 }, { PVP: 1 });
    await c.tablas.modificar("ART_M", { dir: 1 }, { PVP: 2 });
    expect(() => c.tablas.modificar("ART_M", { dir: 1 }, { PVP: 3 })).toThrow(LimiteSuperado);
    expect(base.tablas.modificar).toHaveBeenCalledTimes(2);
    await c.procesos.ejecutar("P");
    expect(() => c.procesos.ejecutar("P")).toThrow(/Demasiadas operaciones/);
  });
});
