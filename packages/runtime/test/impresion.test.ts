/** Pases de impresión: un solo uso, atados a app, informe y consulta, caducan; la consulta se normaliza. */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { consultaDe, crearPase, usarPase } = await import("../lib/impresion");

const sesion = { usuario: { id: "7", nombre: "PEPE", rol: "admin", roles: ["admin"] }, variables: { EMPRESA: 1 }, conLogin: true } as never;

describe("pases de impresión", () => {
  afterEach(() => vi.useRealTimers());

  it("la consulta se normaliza: ordenada, sin claves internas ni formato, con los lotes repetidos", () => {
    expect(consultaDe({ b: "2", a: "1", _vf_impresion: "x", formato: "pdf", descargar: "1", p: ["3", "4"] })).toBe("a=1&b=2&p=3&p=4");
  });

  it("vale una vez, para esa app, ese informe y esa consulta", () => {
    const t = crearPase("app1", "albaran", "pedido=1", sesion);
    expect(usarPase(t, "app1", "albaran", "pedido=1")).toMatchObject({ usuario: { rol: "admin" }, variables: { EMPRESA: 1 } });
    expect(usarPase(t, "app1", "albaran", "pedido=1")).toBeNull(); // gastado
    for (const [app, inf, q] of [["app2", "albaran", "pedido=1"], ["app1", "otro", "pedido=1"], ["app1", "albaran", "pedido=2"]] as const) {
      const x = crearPase("app1", "albaran", "pedido=1", sesion);
      expect(usarPase(x, app, inf, q)).toBeNull();
      expect(usarPase(x, "app1", "albaran", "pedido=1")).toBeNull(); // un intento fallido también lo gasta
    }
    expect(usarPase("no-es-un-pase", "app1", "albaran", "pedido=1")).toBeNull();
  });

  it("caduca a los dos minutos", () => {
    vi.useFakeTimers();
    const t = crearPase("app1", "albaran", "", sesion);
    vi.advanceTimersByTime(2 * 60_000 + 1);
    expect(usarPase(t, "app1", "albaran", "")).toBeNull();
  });
});
