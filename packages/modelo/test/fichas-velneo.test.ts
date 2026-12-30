import { describe, expect, it } from "vitest";
import type { EsquemaLock } from "@velneo-builder/conector";
import { alcanceRoles, envDeRol, idRolDeNombre, paginasDePlantilla, usosDelRol, validarApp, validarEstructura, valoresIniciales } from "../src/index.js";

const campo = (id: string, tipo = "texto", extra: object = {}) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 0, decimales: 2 }, calculado: false, punteroCompuesto: null, enlace: null, ...extra });
const E = {
  tablas: [
    {
      id: "PED_M",
      nombre: "Pedidos",
      indiceLista: "ID",
      tieneIndiceId: true,
      campos: [campo("ID", "numero"), campo("FCH", "fecha", { contenidoInicial: "currentDate()" }), campo("CLT", "numero", { enlace: { tipo: "maestro", tabla: "CLI_M" } }), campo("EST", "texto", { enlace: { tipo: "estatica", tabla: "EST_PED" } }), campo("OBS", "texto", { contenidoInicial: '"Sin notas"' }), campo("RAR", "texto", { contenidoInicial: "$EMP@vERP_2_dat.dat" })],
      indices: [],
      plurales: [
        { id: "LOTES", nombre: "Lotes", tabla: "LOT_G", indice: "PED" },
        { id: "LINEAS", nombre: "Líneas", tabla: "PED_LIN_G", indice: "PED" },
      ],
    },
    { id: "CLI_M", nombre: "Clientes", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("NAME")], indices: [] },
    { id: "ART_M", nombre: "Artículos", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("NAME")], indices: [] },
    {
      id: "PED_LIN_G",
      nombre: "Líneas de pedido",
      indiceLista: "ID",
      tieneIndiceId: true,
      campos: [campo("ID", "numero"), campo("PED", "numero", { enlace: { tipo: "maestro", tabla: "PED_M" } }), campo("ART", "numero", { enlace: { tipo: "maestro", tabla: "ART_M" } }), campo("CAN", "numero"), campo("IMP", "numero"), campo("CAN_SRV", "numero", { rellenaVelneo: "acumula la actualización desde MOV_G" })],
      indices: [],
    },
    { id: "LOT_G", nombre: "Lotes", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID", "numero"), campo("PED", "numero", { enlace: { tipo: "maestro", tabla: "PED_M" } }), campo("LOT")], indices: [] },
  ],
  tablasEstaticas: [{ id: "EST_PED", nombre: "Estados", items: [{ id: "P", nombre: "Pendiente" }, { id: "S", nombre: "Servido" }] }],
  procesos: [],
  busquedas: [],
  roles: { admin: { etag: "", tablas: Object.fromEntries(["PED_M", "CLI_M", "ART_M", "PED_LIN_G", "LOT_G"].map((t) => [t, ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]])), procesos: [], busquedas: [] } },
} as unknown as EsquemaLock;

describe("fichas como en Velneo", () => {
  const [ficha] = paginasDePlantilla({ tipo: "ficha", titulo: "Pedido", id: "pedido", ruta: "/pedido/:clave?", tabla: E.tablas[0]!, esquema: E }, []);
  const form = ficha!.raiz.hijos!.find((h) => h.tipo === "formulario")!;
  const hijo = (id: string) => form.hijos!.find((h) => h.id === id)!;

  it("punteros con buscador de maestro y estáticas con opciones", () => {
    expect(hijo("campo_clt")).toMatchObject({ tipo: "buscadorMaestro", props: { campo: "CLT", tabla: "CLI_M" } });
    expect(hijo("campo_est")).toMatchObject({ tipo: "opciones", props: { campo: "EST", origen: "estatica", estatica: "EST_PED" } });
    expect(hijo("campo_fch")).toMatchObject({ tipo: "campo" });
  });

  it("las líneas (plural) debajo, primero las de «líneas», cuando el registro existe", () => {
    const lineas = form.hijos!.filter((h) => h.tipo === "subrejilla");
    expect(lineas.map((l) => l.id)).toEqual(["lineas_lineas", "lineas_lotes"]);
    expect(lineas[0]).toMatchObject({
      visibleSi: "!isEmpty(#ID)",
      props: {
        tabla: "PED_LIN_G",
        campoEnlace: "PED",
        valorEnlace: "#ID",
        columnas: [{ campo: "ART", editable: true, buscarEn: { tabla: "ART_M" } }, { campo: "CAN", editable: true }, { campo: "IMP", editable: true, total: "suma" }, { campo: "CAN_SRV" }],
      },
    });
  });

  it("la página generada es válida", () => {
    const r = validarEstructura({ modelo: "0.5", id: "x", version: "1.0.0", nombre: "x", inicio: "pedido", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], menu: [] }, [{ fichero: "paginas/pedido.json", datos: ficha }]);
    expect(r.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    expect(validarApp(r.cargada!, E).filter((p) => p.nivel === "error")).toEqual([]);
  });

  it("contenido inicial: lo que se sabe evaluar; lo demás para Velneo", () => {
    const v = valoresIniciales(E.tablas[0], { fila: {}, sesion: {}, variables: {}, param: {}, usuario: { id: 1 } } as never);
    expect(Object.keys(v).sort()).toEqual(["FCH", "OBS"]);
    expect(v.OBS).toBe("Sin notas");
    expect(String(v.FCH)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("alcance de los roles", () => {
  it("cada rol: páginas y menú que ve, lo que necesita y lo que falta en Velneo", () => {
    const [ficha] = paginasDePlantilla({ tipo: "ficha", titulo: "Pedido", id: "pedido", ruta: "/pedido/:clave?", tabla: E.tablas[0]!, esquema: E }, []);
    const app = {
      modelo: "0.5",
      id: "x",
      version: "1.0.0",
      nombre: "x",
      inicio: "pedido",
      login: {},
      roles: [
        { id: "admin", nombre: "Admin", apiKeyEnv: "VELNEO_KEY_ADMIN" },
        { id: "almacen", nombre: "Almacén", apiKeyEnv: "VELNEO_KEY_ALMACEN" },
      ],
      navegacion: { menu: [{ id: "m1", texto: "Pedidos", pagina: "pedido" }] },
    };
    const r = validarEstructura(app, [{ fichero: "paginas/pedido.json", datos: { ...ficha, roles: ["admin"] } }]);
    expect(r.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    const [admin, almacen] = alcanceRoles(r.cargada!, E);
    expect(admin!.paginas.map((p) => p.id)).toEqual(["pedido"]);
    expect(admin!.menu.map((m) => m.texto)).toEqual(["Pedidos"]);
    expect(admin!.tablas.find((t) => t.id === "PED_M")).toMatchObject({ necesita: ["GET", "POST", "PATCH", "DELETE"], faltan: [] });
    expect(admin!.tablas.map((t) => t.id)).toContain("PED_LIN_G");
    expect(admin!.pendientes).toEqual([expect.stringContaining("FWK_ROLES")]);
    expect(almacen!.paginas).toEqual([]);
    expect(almacen!.ocultas.map((p) => p.id)).toEqual(["pedido"]);
    expect(almacen!.menu).toEqual([]);
    expect(almacen!.permisos).toBeNull();
    expect(almacen!.pendientes[0]).toContain("crea un perfil de seguridad para «Almacén»");
    expect(almacen!.pendientes[1]).toContain("VELNEO_KEY_ALMACEN");
    // El rol que no ve la página no necesita sus tablas: no hay error de permisos por ello.
    expect(validarApp(r.cargada!, E).filter((p) => p.donde.includes("almacen") && p.nivel === "error")).toEqual([]);
    expect(idRolDeNombre("Jefe de almacén", ["jefe_de_almacen"])).toBe("jefe_de_almacen_2");
    expect(envDeRol("jefe_de_almacen")).toBe("VELNEO_KEY_JEFE_DE_ALMACEN");
    expect(usosDelRol(r.cargada!, "admin")).toEqual(["página Pedido"]);
  });
});
