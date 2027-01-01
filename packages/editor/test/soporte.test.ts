import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { caduca, metricas, sePublica, sinDatos, trasCliente, trasCrearPropuesta, trasPedirRevision } from "../lib/soporte/reglas";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));

describe("soporte: reglas del tablero", () => {
  it("pasos automáticos", () => {
    expect(trasCrearPropuesta("nueva")).toBe("curso");
    expect(trasCrearPropuesta("analisis")).toBe("curso");
    expect(trasCrearPropuesta("revision")).toBe("revision");
    expect(trasPedirRevision("curso")).toBe("revision");
    expect(trasPedirRevision("publicada")).toBe("publicada");
    expect(sePublica("revision", true)).toBe(true);
    expect(sePublica("revision", false)).toBe(false);
    expect(sePublica("cerrada", true)).toBe(false);
  });
  it("lo que hace el cliente", () => {
    expect(trasCliente("publicada", "resuelto")).toEqual({ estado: "cerrada", reabre: false });
    expect(trasCliente("publicada", "sigue")).toEqual({ estado: "analisis", reabre: true });
    expect(trasCliente("cerrada", "mensaje")).toEqual({ estado: "analisis", reabre: true });
    expect(trasCliente("curso", "mensaje")).toEqual({ estado: "curso", reabre: false });
  });
  it("cierre a los 7 días sin respuesta, no si el cliente contestó después", () => {
    const pub = new Date("2027-01-01T10:00:00Z");
    expect(caduca("publicada", pub, null, new Date("2027-01-09T10:00:00Z"))).toBe(true);
    expect(caduca("publicada", pub, null, new Date("2027-01-05T10:00:00Z"))).toBe(false);
    expect(caduca("publicada", pub, new Date("2027-01-02T10:00:00Z"), new Date("2027-01-09T10:00:00Z"))).toBe(false);
    expect(caduca("curso", pub, null, new Date("2027-02-01T10:00:00Z"))).toBe(false);
  });
  it("los errores se limpian de datos", () => {
    const t = sinDatos('No existe el cliente "Pérez S.L." de ana@pe.es con NIF 12345678Z importe 1.234,50');
    expect(t).not.toMatch(/Pérez|ana@|12345678|1\.234/);
    expect(t).toContain("«correo»");
  });
  it("métricas del servicio", () => {
    const d = (h: number) => new Date(Date.UTC(2027, 0, 1) + h * 3600_000);
    const m = metricas([
      { estado: "cerrada", tipo: "fallo-app", app: "a", creada: d(0), primeraRespuesta: d(2), publicada: d(48), reaperturas: 1 },
      { estado: "nueva", tipo: "duda", app: "b", creada: d(0), primeraRespuesta: null, publicada: null, reaperturas: 0 },
    ]);
    expect(m).toMatchObject({ abiertas: 1, primeraRespuestaHoras: 2, resolucionDias: 2, reaperturas: 1, porTipo: { "fallo-app": 1, duda: 1 }, porApp: { a: 1, b: 1 } });
  });
});

describe.skipIf(!hayPg)("soporte en PostgreSQL", () => {
  let borrar: () => Promise<void> = async () => undefined;
  let A = "";
  let B = "";
  let ana = "";
  beforeAll(async () => {
    ({ borrar } = await prepararPg());
    const { crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    A = randomUUID();
    B = randomUUID();
    await crearEspacio(A, "Espacio A");
    await crearEspacio(B, "Espacio B");
    ana = (await (await import("../lib/auth/cuentas")).crearPropietario("ana@a.es", "Ana", A)).cuenta;
  });
  afterAll(() => borrar());

  it("el ciclo completo: canal, crear, responder, propuesta, revisión, publicar, confirmar", async () => {
    const s = await import("../lib/soporte/almacen");
    const token = s.nuevoTokenSoporte();
    await s.ponerCanal(A, "pedidos", "produccion", token);
    const canal = (await s.canalDeToken(token))!;
    expect(canal).toEqual({ espacio: A, app: "pedidos", destino: "produccion" });
    expect(await s.canalDeToken("x".repeat(43))).toBeNull();

    const yo = { id: "u1", nombre: "Pepe" };
    const n1 = await s.crearDesdeCliente(canal, { motivo: "no-funciona", texto: "No puedo guardar el pedido\nSale un error", usuario: yo, rol: "ventas", contexto: { pagina: "/pedidos" } });
    const n2 = await s.crearDesdeCliente(canal, { motivo: "duda", texto: "¿Cómo exporto?", usuario: { id: "u2", nombre: "Otra" }, rol: "ventas", contexto: {} });
    expect([n1, n2]).toEqual([1, 2]);
    // Cada usuario ve solo las suyas.
    expect((await s.listarDeUsuario(canal, "u1")).map((i) => i.numero)).toEqual([1]);
    expect(await s.verDeUsuario(canal, "u1", 2)).toBeNull();

    let t = await s.tablero(A);
    expect(t.find((i) => i.numero === 1)).toMatchObject({ titulo: "No puedo guardar el pedido", estado: "nueva", tipo: "sin-clasificar", pendiente: true });
    expect(t.find((i) => i.numero === 2)!.tipo).toBe("duda");
    expect(await s.pendientesDe(A)).toBe(2);

    // Nota interna: el cliente no la ve. Respuesta: sí, y cuenta como primera respuesta.
    await s.responder(A, 1, { id: ana, nombre: "Ana" }, "Mirar el proceso de guardado", true);
    await s.responder(A, 1, { id: ana, nombre: "Ana" }, "Lo estamos mirando", false);
    const visto = (await s.verDeUsuario(canal, "u1", 1))!;
    expect(visto.mensajes.map((m) => m.texto)).toEqual(["No puedo guardar el pedido\nSale un error", "Lo estamos mirando"]);
    expect(visto.estado).toBe("analisis");
    expect((await s.listarDeUsuario(canal, "u1"))[0]!.respuesta).toBe(true);
    expect((await s.detalle(A, 1))!.mensajes).toHaveLength(3);

    expect(await s.cambiar(A, 1, { asignado: ana, tipo: "fallo-app" })).toBe(true);
    expect(await s.cambiar(A, 1, { asignado: randomUUID() })).toBe(false); // no es del espacio
    await s.enlazarPropuesta(A, 1, "p-1", { id: ana, nombre: "Ana" });
    expect((await s.detalle(A, 1))!.incidencia).toMatchObject({ estado: "curso", propuesta: "p-1", asignado: { id: ana, nombre: "Ana" }, tipo: "fallo-app" });
    expect(await s.pedirRevision(A, "pedidos", "p-1")).toEqual([1]);

    // Publicar sin fusionar no la marca; con la propuesta fusionada, sí, y el cliente recibe el aviso.
    expect(await s.alPublicar(A, "pedidos", "produccion", 4, new Set())).toEqual([]);
    expect(await s.alPublicar(A, "pedidos", "produccion", 5, new Set(["p-1"]))).toEqual([1]);
    const pub = (await s.verDeUsuario(canal, "u1", 1))!;
    expect(pub).toMatchObject({ estado: "publicada", version: 5 });
    expect(pub.mensajes.at(-1)!.texto).toMatch(/versión 5/);

    // Sigue pasando → reabre; luego resuelto → cerrada.
    expect(await s.escribirCliente(canal, yo, 1, "", "sigue")).toMatchObject({ ok: true, estado: "analisis" });
    expect((await s.detalle(A, 1))!.incidencia.reaperturas).toBe(1);
    expect(await s.escribirCliente(canal, yo, 1, "", "resuelto")).toMatchObject({ ok: true, estado: "analisis" }); // solo cierra si está publicada
    await s.cambiar(A, 1, { estado: "revision" });
    expect(await s.alPublicar(A, "pedidos", "produccion", 6, new Set(["p-1"]))).toEqual([1]);
    expect(await s.escribirCliente(canal, yo, 1, "", "resuelto")).toMatchObject({ ok: true, estado: "cerrada" });
    expect(await s.escribirCliente(canal, { id: "u2", nombre: "Otra" }, 1, "hola", "mensaje")).toEqual({ ok: false });

    const m = await s.metricasDe(A);
    expect(m.reaperturas).toBe(1);
    expect(m.abiertas).toBe(1);
  });

  it("el token cambia al volver a publicar; apagado no vale; otro espacio no ve nada", async () => {
    const s = await import("../lib/soporte/almacen");
    const viejo = s.nuevoTokenSoporte();
    await s.ponerCanal(A, "almacen", "produccion", viejo);
    const nuevo = s.nuevoTokenSoporte();
    await s.ponerCanal(A, "almacen", "produccion", nuevo);
    expect(await s.canalDeToken(viejo)).toBeNull();
    expect(await s.canalDeToken(nuevo)).not.toBeNull();
    await s.activarCanal(A, "almacen", "produccion", false);
    expect(await s.canalDeToken(nuevo)).toBeNull();
    expect(await s.canalesDe(A, "almacen")).toEqual([{ destino: "produccion", activo: false, usado: expect.any(String) }]);
    expect(await s.tablero(B)).toEqual([]);
    expect(await s.detalle(B, 1)).toBeNull();
  });
});
