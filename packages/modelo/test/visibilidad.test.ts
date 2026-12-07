import { describe, expect, it } from "vitest";
import { caminoA, estadoAccionFila, estadoNodo, fuentesPermitidas, RAIZ, rolesDelCamino, type Nodo, type Pagina } from "../src/index.js";

const admin = { usuario: { rol: "admin" } };
const comercial = { usuario: { rol: "comercial" } };

describe("roles (seguridad)", () => {
  it("sin roles lo ve cualquiera; con roles solo esos", () => {
    expect(estadoNodo({}, RAIZ, comercial).permitido).toBe(true);
    expect(estadoNodo({ roles: ["admin"] }, RAIZ, comercial).permitido).toBe(false);
    expect(estadoNodo({ roles: ["admin"] }, RAIZ, admin).permitido).toBe(true);
  });

  it("se heredan del padre y el hijo puede fijar los suyos", () => {
    const padre = estadoNodo({ roles: ["admin"] }, RAIZ, admin);
    expect(estadoNodo({}, padre, comercial).permitido).toBe(false);
    expect(estadoNodo({ roles: ["comercial"] }, padre, comercial).permitido).toBe(true);
  });

  it("rolesEdicion: el resto lo ve en solo lectura", () => {
    expect(estadoNodo({ rolesEdicion: ["admin"] }, RAIZ, comercial)).toMatchObject({ permitido: true, soloLectura: true });
    expect(estadoNodo({ rolesEdicion: ["admin"] }, RAIZ, admin).soloLectura).toBe(false);
  });

  it("camino y roles efectivos desde la página", () => {
    const raiz: Nodo = { id: "a", tipo: "seccion", hijos: [{ id: "b", tipo: "seccion", roles: ["admin"], hijos: [{ id: "c", tipo: "texto" }] }] };
    const pagina = { id: "p", ruta: "/p", fuentes: {}, raiz, roles: ["admin", "comercial"] } as Pagina;
    const camino = caminoA(raiz, "c")!;
    expect(camino.map((n) => n.id)).toEqual(["a", "b", "c"]);
    expect(rolesDelCamino(pagina, camino)).toEqual(["admin"]);
    expect(rolesDelCamino(pagina, caminoA(raiz, "a")!)).toEqual(["admin", "comercial"]);
    expect(caminoA(raiz, "x")).toBeNull();
  });

  it("no se piden las fuentes que solo usan nodos prohibidos", () => {
    const pagina = {
      id: "p",
      ruta: "/p",
      fuentes: { publica: {}, secreta: {}, libre: {} },
      raiz: {
        id: "a",
        tipo: "seccion",
        hijos: [
          { id: "r1", tipo: "rejilla", props: { fuente: "publica" } },
          { id: "r2", tipo: "rejilla", roles: ["admin"], props: { fuente: "secreta" } },
        ],
      },
    } as unknown as Pagina;
    expect([...fuentesPermitidas(pagina, "comercial")].sort()).toEqual(["libre", "publica"]);
    expect([...fuentesPermitidas(pagina, "admin")].sort()).toEqual(["libre", "publica", "secreta"]);
  });
});

describe("condiciones (pantalla)", () => {
  it("visibleSi, activoSi, soloLecturaSi, obligatorioSi", () => {
    const ctx = { ...admin, param: { modo: "ver" } };
    const e = estadoNodo(
      { visibleSi: "param.modo = 'ver'", activoSi: "param.modo = 'editar'", soloLecturaSi: "true", obligatorioSi: "usuario.rol = 'admin'" },
      RAIZ,
      ctx,
    );
    expect(e).toMatchObject({ visible: true, activo: false, soloLectura: true, obligatorio: true });
  });

  it("lo inactivo y de solo lectura se hereda", () => {
    const padre = estadoNodo({ activoSi: "false", soloLecturaSi: "true" }, RAIZ, admin);
    expect(estadoNodo({}, padre, admin)).toMatchObject({ activo: false, soloLectura: true });
  });

  it("estiloSi: gana la primera condición que se cumple", () => {
    const n = { estiloSi: [{ condicion: "param.n > 10", variante: "error" as const }, { condicion: "param.n > 5", variante: "aviso" as const }] };
    expect(estadoNodo(n, RAIZ, { ...admin, param: { n: 20 } }).variante).toBe("error");
    expect(estadoNodo(n, RAIZ, { ...admin, param: { n: 7 } }).variante).toBe("aviso");
    expect(estadoNodo(n, RAIZ, { ...admin, param: { n: 1 } }).variante).toBeNull();
  });

  it("una fórmula rota no oculta ni bloquea nada", () => {
    expect(estadoNodo({ visibleSi: "1 +", activoSi: "(" }, RAIZ, admin)).toMatchObject({ visible: true, activo: true });
  });

  it("acciones de fila: se evalúan con el registro", () => {
    const a = { id: "x", texto: "X", alPulsar: [], visibleSi: "!isEmpty(#NAME)", activoSi: "#PVP > 0" };
    expect(estadoAccionFila(a, undefined, { ...admin, fila: { NAME: "A", PVP: 0 } })).toEqual({ permitido: true, visible: true, activo: false });
    expect(estadoAccionFila(a, undefined, { ...admin, fila: { NAME: "", PVP: 5 } })).toEqual({ permitido: true, visible: false, activo: true });
    expect(estadoAccionFila({ ...a, roles: ["comercial"] }, undefined, { ...admin, fila: {} }).permitido).toBe(false);
    expect(estadoAccionFila(a, ["comercial"], { ...admin, fila: { NAME: "A", PVP: 1 } }).permitido).toBe(false);
  });
});
