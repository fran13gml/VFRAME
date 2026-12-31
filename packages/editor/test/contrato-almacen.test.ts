import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { nuevaPropuesta, paqueteDePrueba } from "./apoyo-contrato";
import { hayPg, prepararPg } from "./apoyo-pg";

vi.mock("server-only", () => ({}));

/**
 * Prueba de contrato (NUBE-MINIMA.md §7.3): los dos almacenes (ficheros y PostgreSQL) se comportan igual. Lo que
 * solo tiene PostgreSQL (aislamiento entre espacios, concurrencia, cifrado) va al final.
 */
type Fabrica = () => Promise<import("../lib/almacenes").Almacenes>;

const app = (nombre: string) => ({ modelo: "0.5", id: "x", nombre, version: "1.0.0", inicio: "a", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "VELNEO_KEY" }] });
const pag = (id: string, titulo: string) => ({ id, titulo, ruta: `/${id}`, raiz: { id: "principal", tipo: "seccion" } });

function contrato(nombre: string, fabrica: Fabrica) {
  describe(`almacén ${nombre}`, () => {
    let a: import("../lib/almacenes").Almacenes;
    beforeAll(async () => {
      a = await fabrica();
      await a.apps.crear("demo", { app: app("Demo"), paginas: [{ fichero: "paginas/a.json", datos: pag("a", "A") }], esquema: null, secretos: { VELNEO_URL: "https://v.es/fwk_api", VELNEO_KEY: "k1" } });
    });

    it("apps: crear, listar, existe; no se crea dos veces", async () => {
      expect(await a.apps.existe("demo")).toBe(true);
      expect(await a.apps.existe("otra")).toBe(false);
      expect((await a.apps.listar()).map((x) => [x.id, x.nombre, x.paginas, x.conClave])).toEqual([["demo", "Demo", 1, true]]);
      await expect(a.apps.crear("demo", { app: app("Otra"), paginas: [], esquema: null, secretos: {} })).rejects.toThrow();
    });

    it("definición: cargar y guardar solo lo que cambia, con cómo estaba; borrar páginas", async () => {
      const d = a.app("demo").definicion;
      const c = await d.cargar();
      expect(c.app.nombre).toBe("Demo");
      expect(c.paginas.map((p) => p.id)).toEqual(["a"]);
      const r1 = await d.guardar(c.app, [pag("a", "A"), pag("b", "B")]);
      expect(r1.escritos).toBe(1);
      const r2 = await d.guardar({ ...c.app, nombre: "Demo 2" }, [pag("a", "A2"), pag("b", "B")]);
      expect(r2.escritos).toBe(2);
      expect(r2.antes?.paginas.find((p) => p.id === "a")?.titulo).toBe("A");
      expect(r2.antes?.app.nombre).toBe("Demo");
      const r3 = await d.guardar({ ...c.app, nombre: "Demo 2" }, [pag("a", "A2")]);
      expect(r3.escritos).toBe(1);
      expect((await d.cargar()).paginas.map((p) => p.id)).toEqual(["a"]);
      expect((await a.apps.listar())[0]!.nombre).toBe("Demo 2");
    });

    it("esquema y secretos (los secretos solo en el servidor)", async () => {
      const x = a.app("demo");
      expect(await x.esquema.leer()).toBeNull();
      await x.esquema.guardar({ huella: "h1", origen: { url: "https://v.es", titulo: "Pruebas" } } as never);
      expect(((await x.esquema.leer()) as { huella: string }).huella).toBe("h1");
      expect(await x.secretos.leer()).toMatchObject({ VELNEO_URL: "https://v.es/fwk_api", VELNEO_KEY: "k1" });
      await x.secretos.poner("VFRAME_DESTINO_PRO_TOKEN", "t1");
      await x.secretos.poner("VELNEO_KEY", null);
      const s = await x.secretos.leer();
      expect(s?.VFRAME_DESTINO_PRO_TOKEN).toBe("t1");
      expect(s?.VELNEO_KEY).toBeUndefined();
    });

    it("destinos y versiones", async () => {
      const x = a.app("demo");
      await x.destinos.guardar([{ id: "pro", nombre: "Producción", url: "https://p.es" }, { id: "pre", nombre: "Pruebas", url: "https://q.es" }]);
      expect((await x.destinos.leer()).map((d) => d.id)).toEqual(["pro", "pre"]);
      const privada = await a.clavePrivada();
      expect(await a.clavePrivada()).toBe(privada);
      for (const v of [1, 2]) await x.versiones.guardar(await paqueteDePrueba(v, privada));
      expect((await x.versiones.listar()).map((p) => p.version)).toEqual([2, 1]);
      expect((await x.versiones.leer(1))?.nota).toBe("v1");
      expect(await x.versiones.leer(9)).toBeNull();
      expect(await x.recursos.listar()).toEqual([]);
    });

    it("diario, historial, IA y gasto por persona", async () => {
      const x = a.app("demo");
      const ahora = new Date().toISOString();
      await x.diario.anotar({ v: 1, cuando: ahora, autor: "ana", cambios: [{ accion: "cambia", texto: "Cambia algo" }] } as never);
      expect((await x.diario.leer()).map((e) => e.autor)).toEqual(["ana"]);
      await x.historial.anotar({ v: 1, cuando: "2026-01-05T10:00:00.000Z", autor: "ana", docs: [{ doc: "app", antes: { n: 1 }, despues: { n: 2 } }] });
      await x.historial.anotar({ v: 1, cuando: ahora, autor: "luis", docs: [] });
      expect((await x.historial.leer()).map((g) => g.autor)).toEqual(["ana", "luis"]);
      expect((await x.historial.leer("2026-06-01T00:00:00.000Z")).map((g) => g.autor)).toEqual(["luis"]);
      expect(await x.historial.inicio()).toBe("2026-01-05T10:00:00.000Z");
      const ia = (costeUSD: number, autor: string, cuando = ahora) => ({ cuando, autor, agente: "generador", modelo: "m", llamadas: 1, entrada: 1, salida: 1, cache: 0, cacheEscrita: 0, costeUSD, ms: 1, resultado: "texto" as const });
      await x.ia.anotar(ia(0.25, "ana"));
      await x.ia.anotar(ia(0.5, "ana", "2020-01-01T00:00:00.000Z"));
      await x.ia.anotar(ia(0.1, "luis"));
      expect((await x.ia.leer(30)).length).toBe(2);
      expect(await a.gastoDeHoyPersona("ana")).toBeCloseTo(0.25, 6);
    });

    it("propuestas, equipo y temas", async () => {
      const x = a.app("demo");
      expect(await x.propuestas.listar()).toEqual([]);
      const p1 = nuevaPropuesta("p-uno", "Uno", "ana", "2026-12-01T10:00:00.000Z");
      const p2 = nuevaPropuesta("p-dos", "Dos", "luis", "2026-12-02T10:00:00.000Z");
      await x.propuestas.guardar(p1);
      await x.propuestas.guardar(p2);
      expect((await x.propuestas.listar()).map((p) => p.id)).toEqual(["p-dos", "p-uno"]);
      await x.propuestas.guardar({ ...p1, estado: "descartada", actualizada: "2026-12-03T10:00:00.000Z" });
      expect((await x.propuestas.leer("p-uno"))?.estado).toBe("descartada");
      expect(await x.propuestas.leer("p-tres")).toBeNull();
      expect(await x.equipo.leer()).toEqual({ proteger: false });
      await x.equipo.guardar({ proteger: true });
      expect(await x.equipo.leer()).toEqual({ proteger: true });
      expect(await a.temas.listar()).toEqual([]);
      await a.temas.guardar({ id: "navarro", nombre: "Navarro", colores: { claro: { principal: "#123456" } } } as never);
      expect((await a.temas.leer("navarro"))?.nombre).toBe("Navarro");
      expect((await a.temas.listar()).map((t) => t.id)).toEqual(["navarro"]);
    });
  });
}

contrato("en ficheros", async () => {
  process.env.VFRAME_APPS = mkdtempSync(join(tmpdir(), "vframe-contrato-"));
  const { almacenesFicheros } = await import("../lib/ficheros");
  return almacenesFicheros();
});

describe.skipIf(!hayPg)("PostgreSQL", () => {
  let borrar: () => Promise<void> = async () => undefined;
  let urlDueno = "";
  beforeAll(async () => {
    ({ borrar, urlDueno } = await prepararPg());
  });
  afterAll(() => borrar());

  contrato("en PostgreSQL", async () => {
    const { almacenesPostgres, crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const id = randomUUID();
    await crearEspacio(id, "Pruebas");
    return almacenesPostgres(id);
  });

  it("aislamiento: desde un espacio no se ve ni se toca otro (lo impide la base de datos)", async () => {
    const { almacenesPostgres, crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const { enEspacio, poolBd } = await import("../lib/postgres/bd");
    const [A, B] = [randomUUID(), randomUUID()];
    await crearEspacio(A, "A");
    await crearEspacio(B, "B");
    const a = almacenesPostgres(A);
    const b = almacenesPostgres(B);
    await a.apps.crear("secreta", { app: app("Secreta"), paginas: [], esquema: null, secretos: { VELNEO_KEY: "clave-de-A" } });
    expect(await b.apps.listar()).toEqual([]);
    expect(await b.apps.existe("secreta")).toBe(false);
    await expect(b.app("secreta").definicion.cargar()).rejects.toThrow(/No hay ninguna app/);
    expect(await b.app("secreta").secretos.leer()).toBeNull();
    // B crea una app con el mismo id: es otra, la de A no cambia.
    await b.apps.crear("secreta", { app: app("De B"), paginas: [], esquema: null, secretos: {} });
    expect((await a.app("secreta").definicion.cargar()).app.nombre).toBe("Secreta");
    // Ni con SQL a mano: sin espacio no se ve nada, y no se puede escribir en el de A desde el de B.
    const sinEspacio = await poolBd().query("SELECT count(*)::int AS n FROM apps");
    expect(sinEspacio.rows[0].n).toBe(0);
    await expect(enEspacio(B, (c) => c.query("INSERT INTO documentos (espacio, app, doc, contenido) VALUES ($1, 'secreta', 'pagina:intrusa', '{}')", [A]))).rejects.toThrow(/row-level security/);
    await expect(enEspacio(B, (c) => c.query("UPDATE documentos SET espacio = $1", [A]))).rejects.toThrow(/row-level security/);
    // Y el usuario del editor no puede quitarse la seguridad.
    await expect(poolBd().query("ALTER TABLE apps DISABLE ROW LEVEL SECURITY")).rejects.toThrow();
    await expect(poolBd().query("ALTER TABLE apps NO FORCE ROW LEVEL SECURITY")).rejects.toThrow();
    await expect(poolBd().query("DROP POLICY por_espacio ON apps")).rejects.toThrow();
    expect(urlDueno).not.toBe("");
  });

  it("concurrencia: si otra persona guardó la misma página, no se pisa; páginas distintas, sí", async () => {
    const { almacenesPostgres, crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const { ConflictoGuardado } = await import("../lib/almacen");
    const E = randomUUID();
    await crearEspacio(E, "E");
    const a = almacenesPostgres(E);
    await a.apps.crear("c", { app: app("C"), paginas: [{ fichero: "paginas/a.json", datos: pag("a", "A") }, { fichero: "paginas/b.json", datos: pag("b", "B") }], esquema: null, secretos: {} });
    const d = a.app("c").definicion;
    const ana = await d.cargar();
    const luis = await d.cargar();
    const g1 = await d.guardar(ana.app, [pag("a", "A de Ana"), pag("b", "B")], { revisiones: ana.revisiones!, autor: "ana" });
    expect(g1.revisiones?.["pagina:a"]).toBe(2);
    // Luis cambia la misma página sobre la revisión vieja: conflicto, no se escribe nada.
    const e = await d.guardar(luis.app, [pag("a", "A de Luis"), pag("b", "B")], { revisiones: luis.revisiones!, autor: "luis" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ConflictoGuardado);
    expect((e as InstanceType<typeof ConflictoGuardado>).docs).toEqual(["pagina:a"]);
    expect((e as InstanceType<typeof ConflictoGuardado>).autores["pagina:a"]).toBe("ana");
    expect((await d.cargar()).paginas.find((p) => p.id === "a")?.titulo).toBe("A de Ana");
    // Luis cambia otra página: entra (lo de Ana se queda).
    await d.guardar(luis.app, [pag("a", "A de Ana"), pag("b", "B de Luis")], { revisiones: luis.revisiones!, autor: "luis" });
    const fin = await d.cargar();
    expect(fin.paginas.map((p) => p.titulo)).toEqual(["A de Ana", "B de Luis"]);
  });

  it("importar: una app de la carpeta de trabajo pasa entera a un espacio (y se ve igual)", async () => {
    const { almacenesPostgres, crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const { almacenesFicheros } = await import("../lib/ficheros");
    const { importarApp, importarTemas } = await import("../lib/importar");
    const { cpSync } = await import("node:fs");
    process.env.VFRAME_APPS = mkdtempSync(join(tmpdir(), "vframe-importar-"));
    cpSync(new URL("../../../pruebas/app-e2e/", import.meta.url), join(process.env.VFRAME_APPS, "art"), { recursive: true });
    const f = almacenesFicheros();
    await f.app("art").secretos.poner("VELNEO_KEY", "k");
    await f.app("art").diario.anotar({ v: 1, cuando: "2026-11-02T10:00:00.000Z", autor: "ana", cambios: [] } as never);
    await f.app("art").propuestas.guardar(nuevaPropuesta("p-imp", "Importada", "ana", "2026-12-01T10:00:00.000Z"));
    const E = randomUUID();
    await crearEspacio(E, "Importado");
    const pgs = almacenesPostgres(E);
    const r = await importarApp(f, pgs, "art");
    await importarTemas(f, pgs);
    expect(r.paginas).toBeGreaterThan(10);
    const [a, b] = [await f.app("art").definicion.cargar(), await pgs.app("art").definicion.cargar()];
    const { igualContenido } = await import("@velneo-builder/modelo");
    expect(igualContenido(a.app, b.app)).toBe(true);
    expect(b.paginas.map((p) => p.id)).toEqual(a.paginas.map((p) => p.id));
    expect(igualContenido(a.paginas, b.paginas)).toBe(true);
    expect(igualContenido(a.esquema, b.esquema)).toBe(true);
    expect((await pgs.app("art").secretos.leer())?.VELNEO_KEY).toBe("k");
    expect((await pgs.app("art").propuestas.leer("p-imp"))?.titulo).toBe("Importada");
    expect((await pgs.app("art").recursos.listar()).map((x) => x.ruta)).toEqual((await f.app("art").recursos.listar()).map((x) => x.ruta));
    await expect(importarApp(f, pgs, "art")).rejects.toThrow(/ya tiene/);
  });

  it("secretos cifrados: en la base de datos no está el valor, y no se pueden mover de sitio", async () => {
    const { almacenesPostgres, crearEspacio } = await import("../lib/postgres/almacenes-postgres");
    const { enEspacio } = await import("../lib/postgres/bd");
    const E = randomUUID();
    await crearEspacio(E, "E");
    const a = almacenesPostgres(E);
    await a.apps.crear("s", { app: app("S"), paginas: [], esquema: null, secretos: { VELNEO_KEY: "super-secreta-123", OTRA: "x" } });
    const filas = await enEspacio(E, (c) => c.query<{ nombre: string; valor: Buffer }>("SELECT nombre, valor FROM secretos"));
    for (const f of filas.rows) expect(f.valor.toString("latin1")).not.toContain("super-secreta");
    // Copiar el valor cifrado de VELNEO_KEY a OTRA: ya no se puede descifrar (va ligado a su sitio).
    await enEspacio(E, (c) => c.query("UPDATE secretos SET valor = (SELECT valor FROM secretos WHERE nombre = 'VELNEO_KEY') WHERE nombre = 'OTRA'"));
    await expect(a.app("s").secretos.leer()).rejects.toThrow();
  });
});
