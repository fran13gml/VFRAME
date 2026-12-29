import { describe, expect, it } from "vitest";
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { candidatosClasificador, deducirContexto, dominiosDe, jsMarcarContexto, paginaClasificar, perfilCampos, pistaDeTexto, plantilla, validarApp, validarEstructura, type Contexto } from "../src/index.js";

const campo = (id: string, tipo = "texto", extra: object = {}) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud: 40, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null, ...extra });
const ART = (extra: object[] = []) =>
  ({
    id: "ART_M",
    nombre: "Artículos",
    singular: "Artículo",
    indiceLista: "ID",
    tieneIndiceId: true,
    campos: [
      campo("ID", "numero"),
      campo("NAME"),
      campo("REF"),
      campo("FAM", "texto", { enlace: { tipo: "maestro", tabla: "FAM_M" } }),
      campo("PVP", "numero"),
      campo("TAR", "numero"),
      campo("REG_IVA_VTA", "texto", { enlace: { tipo: "estatica", tabla: "REG_IVA" } }),
      campo("NOM_TPV"),
      campo("TALLA", "texto", { velneo: { tipo: 0, longitud: 5, decimales: 0 } }),
      campo("NORMA_EN"),
      campo("CADUCIDAD", "fecha"),
      campo("OBS", "textoLargo"),
      campo("ALT_USR"),
      ...extra,
    ],
    indices: [{ id: "ID", tipo: "clave_unica", partes: ["ID"] }, { id: "FAM", tipo: "acepta_repetidas", partes: ["FAM"] }],
  }) as unknown as TablaEsquema;
const esquema = (t: TablaEsquema, busquedas: object[] = []) =>
  ({
    tablas: [t, { id: "FAM_M", nombre: "Familias", singular: "Familia", indiceLista: "ID", tieneIndiceId: true, campos: [campo("ID"), campo("NAME")], indices: [] }],
    tablasEstaticas: [{ id: "REG_IVA", nombre: "Régimen de IVA", items: [{ id: "G", nombre: "General" }] }],
    procesos: [],
    busquedas,
    roles: { admin: { etag: "", tablas: { ART_M: ["GET", "POST", "PATCH", "DELETE"], FAM_M: ["GET"] }, procesos: [], busquedas: [] } },
  }) as unknown as EsquemaLock;

describe("contextos de datos: deducir de los nombres", () => {
  it("la pista sale del texto sin las palabras vacías ni el nombre de la tabla", () => {
    expect(pistaDeTexto("Artículos de EPIS", ART())).toEqual(["EPI"]);
    expect(dominiosDe(["EPI"])).toEqual(["epi"]);
  });

  it("sin clasificador (el caso de Frankie): propone crear ES_EPI y deja la familia como alternativa", () => {
    const t = ART();
    const d = deducirContexto(t, "artículos de EPIS", esquema(t))!;
    expect(d.id).toBe("articulos_de_epi");
    expect(d.contexto.nombre).toBe("Artículos de EPI");
    expect(d.candidatos[0]).toMatchObject({ tipo: "campoNuevo", campo: "ES_EPI" });
    expect(d.contexto.filtros).toEqual([{ campo: "ES_EPI", op: "eq", valor: true }]);
    expect(d.contexto.revisar).toEqual([{ tipo: "campoNuevo", campo: "ES_EPI", indice: "ES_EPI_NAME" }]);
    expect(d.candidatos.find((c) => c.tipo === "puntero")).toMatchObject({ campo: "FAM", revisar: [{ tipo: "valor", campo: "FAM", tabla: "FAM_M", buscar: "EPI" }] });
    // Perfil: importan talla, norma y caducidad; sobran PVP, tarifa, IVA de venta y TPV.
    expect(d.contexto.campos.importan).toEqual(expect.arrayContaining(["ID", "NAME", "REF", "TALLA", "NORMA_EN", "CADUCIDAD"]));
    expect(d.contexto.campos.sobran).toEqual(expect.arrayContaining(["PVP", "TAR", "REG_IVA_VTA", "NOM_TPV"]));
    expect(d.contexto.campos.motivos.TALLA).toMatch(/EPI/);
  });

  it("con un booleano o una búsqueda de Velneo, no hay nada que revisar", () => {
    const t = ART([campo("ES_EPI", "booleano")]);
    expect(candidatosClasificador(t, ["EPI"], esquema(t), ["epi"])[0]).toMatchObject({ tipo: "booleano", campo: "ES_EPI", puntos: 90 });
    const b = deducirContexto(t, "EPIS", esquema(t, [{ id: "ART_EPI", variables: [] }]))!;
    expect(b.candidatos[0]).toMatchObject({ tipo: "busqueda", busqueda: "ART_EPI" });
    expect(b.contexto.carga).toEqual({ busqueda: "ART_EPI" });
    expect(b.contexto.revisar).toEqual([]);
    const con = deducirContexto(t, "EPIS", esquema(t))!;
    expect(con.contexto.revisar).toEqual([]);
    expect(con.contexto.campos.sobran).toContain("ES_EPI"); // lo pone el contexto
  });

  it("las reglas de lógica de negocio mandan sobre el vocabulario", () => {
    const t = ART();
    const p = perfilCampos(t, ["epi"], [], undefined, [{ id: "r", texto: "La talla no se usa", ambito: { tabla: "ART_M" }, activa: true, efecto: { tipo: "camposSobran", campos: ["TALLA"] } }]);
    expect(p.sobran).toContain("TALLA");
    expect(p.motivos.TALLA).toBe("Regla: La talla no se usa");
  });
});

describe("contextos en las páginas y las listas", () => {
  const t = ART([campo("ES_EPI", "booleano")]);
  const e = esquema(t);
  const d = deducirContexto(t, "artículos de EPIS", e)!;
  const ctx = { id: d.id, def: d.contexto as Contexto };
  const hecho = plantilla({ tipo: "listaFicha", titulo: "Artículos de EPIS", id: "epis", ruta: "/epis", tabla: t, esquema: e, contexto: ctx }, ["inicio"]);
  const app = (extra: object = {}) =>
    validarEstructura(
      { modelo: "0.4", id: "x", version: "1.0.0", nombre: "x", inicio: "epis", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], listas: hecho.listas, contextos: { [d.id]: d.contexto }, ...extra },
      hecho.paginas.map((p) => ({ fichero: `paginas/${p.id}.json`, datos: p })),
    );

  it("la ficha sale del perfil: sin PVP, tarifa ni el campo que pone el contexto; la página declara el contexto", () => {
    const [lista, ficha] = hecho.paginas;
    expect(lista!.contextos).toEqual([d.id]);
    expect(ficha!.contextos).toEqual([d.id]);
    const campos = JSON.stringify(ficha!.raiz);
    for (const c of ["TALLA", "NORMA_EN", "CADUCIDAD"]) expect(campos).toContain(`"${c}"`);
    for (const c of ["PVP", "TAR", "ES_EPI", "NOM_TPV", "ALT_USR"]) expect(campos).not.toContain(`"campo":"${c}"`);
  });

  it("la lista del contexto: carga todo (el servidor filtra), columnas y filtros de EPI y vista «Por caducar»", () => {
    const l = Object.values(hecho.listas)[0]!;
    expect(l.contexto).toBe(d.id);
    expect(l.carga).toMatchObject({ modo: "todo", explicacion: "Artículos de EPI" });
    expect(l.columnas).toEqual(expect.arrayContaining(["ID", "NAME", "TALLA"]));
    expect(l.columnas).not.toContain("PVP");
    expect(l.filtros).toContain("TALLA");
    expect(l.vistas.map((v) => v.id)).toContain("por_caducar");
  });

  it("valida sin errores; avisa del valor por elegir y da error con dos contextos de la misma tabla", () => {
    const r = app();
    expect(r.problemas.filter((p) => p.nivel === "error")).toEqual([]);
    expect(validarApp(r.cargada!, e).filter((p) => p.nivel === "error")).toEqual([]);
    const otro = { ...d.contexto, nombre: "Otro", revisar: [{ tipo: "valor", campo: "FAM" }], filtros: [{ campo: "FAM", op: "eq", valor: "" }] };
    const r2 = validarEstructura(
      { modelo: "0.4", id: "x", version: "1.0.0", nombre: "x", inicio: "epis", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], listas: hecho.listas, contextos: { [d.id]: d.contexto, otro } },
      hecho.paginas.map((p) => ({ fichero: `paginas/${p.id}.json`, datos: p.id === "epis" ? { ...p, contextos: [d.id, "otro"] } : p })),
    );
    const problemas = validarApp(r2.cargada!, e);
    expect(problemas.some((p) => p.nivel === "error" && /Dos contextos de ART_M/.test(p.mensaje))).toBe(true);
    expect(problemas.some((p) => p.nivel === "aviso" && /falta elegir el valor de FAM/.test(p.mensaje))).toBe(true);
  });

  it("lógica de negocio: firma en la ficha y campo obligatorio; los errores de las reglas se ven", () => {
    const logica = [
      { id: "firma", texto: "Toda entrega lleva firma", ambito: { tabla: "ART_M" }, activa: true, efecto: { tipo: "componente" as const, componente: "firma" as const, obligatorio: true } },
      { id: "norma", texto: "La norma es obligatoria", ambito: { tabla: "ART_M" }, activa: true, efecto: { tipo: "campoObligatorio" as const, campo: "NORMA_EN" } },
    ];
    const h = plantilla({ tipo: "ficha", titulo: "Artículo", id: "art", ruta: "/art/:clave?", tabla: t, esquema: e, logica }, []);
    const s = JSON.stringify(h.paginas[0]!.raiz);
    expect(s).toContain('"tipo":"firma"');
    expect(s).toMatch(/"campo":"NORMA_EN".*|"obligatorioSi":"true"/);
    const r = app({ logica: [...logica, { id: "mal", texto: "x", ambito: { tabla: "ART_M" }, efecto: { tipo: "camposSobran", campos: ["NO_EXISTE"] } }] });
    expect(validarApp(r.cargada!, e).some((p) => p.nivel === "error" && /NO_EXISTE no existe/.test(p.mensaje))).toBe(true);
  });

  it("página para clasificar y JS para marcar de una vez", () => {
    const sin = ART();
    const dd = deducirContexto(sin, "EPIS", esquema(sin))!;
    const p = paginaClasificar("clasificar_epis", dd.contexto, sin, "ES_EPI", ["admin"]);
    expect(p.raiz.hijos![1]!.props).toMatchObject({ seleccion: "varias", modificarEnBloque: ["ES_EPI"], filtrosUsuario: ["FAM", "ES_EPI"] });
    const js = jsMarcarContexto(dd.contexto, "ES_EPI", { indice: "FAM", campo: "FAM", valores: ["12", "13"] }, "datos/ART_M");
    expect(js).toContain('lista.load(INDICE, [VALORES[v]])');
    expect(js).toContain('setField("ES_EPI", true)');
    expect(js).toContain("commitTrans");
  });
});

describe("el plan con «de»", () => {
  it("al generar el módulo deduce el contexto, lo crea y las páginas lo declaran", async () => {
    const { generarModulo, aplicarOperaciones, validarApp: validar } = await import("../src/index.js");
    const t = ART();
    const e = esquema(t);
    const plan = { objetivo: "EPIS", personas: [], modulos: [{ id: "epis", titulo: "EPIS", roles: [], paginas: [{ id: "articulos_epi", titulo: "Artículos de EPIS", tipo: "listaFicha", tabla: "ART_M", de: "EPIS" }] }], inicios: {} };
    const r = validarEstructura({ modelo: "0.4", id: "x", version: "1.0.0", nombre: "x", inicio: "inicio", roles: [{ id: "admin", nombre: "Admin", apiKeyEnv: "K" }], plan }, [{ fichero: "paginas/inicio.json", datos: { id: "inicio", ruta: "/inicio", raiz: { id: "principal", tipo: "seccion" } } }]);
    const g = generarModulo(r.cargada!, e, "epis");
    const tras = aplicarOperaciones(r.cargada!, g.operaciones).app;
    const ids = Object.keys(tras.app.contextos ?? {});
    expect(ids).toEqual(["articulos_de_epi"]);
    expect(tras.paginas.find((p) => p.id === "articulos_epi")!.contextos).toEqual(["articulos_de_epi"]);
    // Espera el campo ES_EPI: aviso, no error.
    const problemas = validar(tras, e);
    expect(problemas.filter((p) => p.nivel === "error")).toEqual([]);
    expect(problemas.some((p) => /Espera a Velneo: falta el campo ART_M.ES_EPI/.test(p.mensaje))).toBe(true);
  });
});
