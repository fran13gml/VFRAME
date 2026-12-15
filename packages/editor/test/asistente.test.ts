import { readFileSync } from "node:fs";
import type { EsquemaLock, TablaEsquema } from "@velneo-builder/conector";
import { aplicarOperaciones, planInicial, validarApp, validarEstructura, type AppCargada, type Pagina } from "@velneo-builder/modelo";
import { describe, expect, it } from "vitest";
import { operacionesAsistente } from "../lib/asistente";

const campo = (id: string, tipo = "texto", calculado = false, longitud = 30) => ({ id, nombre: id, tipo, velneo: { tipo: 0, longitud, decimales: 0 }, calculado, punteroCompuesto: null, enlace: null });
const CLI = {
  id: "CLT_M",
  nombre: "Clientes",
  indiceLista: "ID",
  tieneIndiceId: true,
  indices: [],
  campos: [campo("ID", "numero"), campo("NAME", "texto", false, 80), campo("NIF", "texto", false, 12), campo("DIR_CALLE"), campo("DIR_CP", "texto", false, 5), campo("DIR_CIUDAD"), campo("SALDO", "numero", true), campo("ACTIVO", "booleano"), campo("ALT_USR", "numero"), campo("MOD_USR", "numero")],
} as unknown as TablaEsquema;
const esquema = { tablas: [CLI], procesos: [], busquedas: [], tablasEstaticas: [], roles: { diseno: { etag: null, tablas: { CLT_M: ["GET", "POST", "PATCH", "DELETE"] }, procesos: [], busquedas: [], tablasEstaticas: [] } } } as unknown as EsquemaLock;
const appBase = JSON.parse(readFileSync(new URL("../../../ejemplos/articulos/app.json", import.meta.url), "utf8"));

const fichaExistente = {
  id: "clientes",
  ruta: "/clientes/:clave?",
  fuentes: { registro: { tipo: "registro", tabla: "CLT_M", clave: "param.clave", campoClave: "ID" } },
  variables: {},
  manejadores: {},
  conexiones: [],
  raiz: { id: "principal", tipo: "seccion", hijos: [{ id: "ficha", tipo: "formulario", props: { fuente: "registro" }, hijos: [{ id: "campo_name", tipo: "campo", props: { campo: "NAME" } }] }] },
};

function aplicar(r: { ops: unknown[] }) {
  const v = validarEstructura({ ...appBase, inicio: "clientes", navegacion: undefined }, [{ fichero: "paginas/clientes.json", datos: fichaExistente }]);
  const app = aplicarOperaciones(v.cargada!, r.ops as never).app as AppCargada;
  const errores = validarApp(app, esquema).filter((p) => p.nivel === "error").map((p) => `${p.donde}: ${p.mensaje}`);
  return { app, errores };
}
const paginas = () => validarEstructura({ ...appBase, inicio: "clientes", navegacion: undefined }, [{ fichero: "paginas/clientes.json", datos: fichaExistente }]).cargada!.paginas;
const botones = { textoGuardar: "Guardar", permitirEliminar: true, volver: true };

describe("asistente del editor: destinos", () => {
  it("formulario reutilizable por pasos (propuesta por prefijo): válido, con tabla y ids únicos en la app", () => {
    const plan = planInicial(CLI, esquema, "pasos", "prefijo");
    const r = operacionesAsistente(paginas(), esquema, plan, { tipo: "formulario", titulo: "Alta de cliente" }, botones);
    const { app, errores } = aplicar(r);
    expect(errores).toEqual([]);
    const f = app.paginas.find((p) => p.id === "alta_de_cliente")!;
    expect(f).toMatchObject({ tipo: "formulario", tabla: "CLT_M" });
    const pasos = f.raiz.hijos![0]!;
    expect(pasos.hijos!.map((h) => h.props?.titulo)).toEqual(["Datos generales", "Dirección", "Resumen y confirmar"]);
    expect(JSON.stringify(f.raiz)).not.toContain('"id":"campo_name"'); // ya existe en otra página
  });
  it("página nueva en pestañas: registro, ficha con Eliminar, Volver y Al guardar", () => {
    const plan = planInicial(CLI, esquema, "pestanas", "tipo");
    const r = operacionesAsistente(paginas(), esquema, plan, { tipo: "pagina", titulo: "Ficha de cliente" }, botones);
    const { app, errores } = aplicar(r);
    expect(errores).toEqual([]);
    const p = app.paginas.find((x) => x.id === r.seleccionar.pagina) as Pagina;
    expect(p.ruta).toBe("/ficha-de-cliente/:clave?");
    expect(p.raiz.hijos!.map((h) => h.id)).toEqual(["volver", "ficha"]);
    expect(p.raiz.hijos![1]!.props).toMatchObject({ permitirEliminar: true, valoresAlta: { ALT_USR: "usuario.id" } });
    expect(p.conexiones.map((c) => c.manejador)).toEqual(["VOLVER_AL_PULSAR", "FICHA_AL_GUARDAR"]);
  });
  it("solo alta y solo consulta: ruta y fuente según el uso", () => {
    const alta = operacionesAsistente(paginas(), esquema, planInicial(CLI, esquema, "ficha", "tipo", "alta"), { tipo: "pagina", titulo: "Nuevo cliente" }, botones);
    expect(aplicar(alta).errores).toEqual([]);
    expect(alta.pagina!.ruta).toBe("/nuevo-cliente");
    const cons = operacionesAsistente(paginas(), esquema, planInicial(CLI, esquema, "grupos", "tipo", "consulta"), { tipo: "pagina", titulo: "Ver cliente" }, botones);
    expect(aplicar(cons).errores).toEqual([]);
    expect(cons.pagina!.ruta).toBe("/ver-cliente/:clave");
    expect(JSON.stringify(cons.pagina)).not.toContain('"tipo":"campo"');
  });
  it("dentro de una ficha existente: al final, sin repetir ids", () => {
    const plan = planInicial(CLI, esquema, "acordeon", "tipo");
    const r = operacionesAsistente(paginas(), esquema, plan, { tipo: "ficha", pagina: "clientes", nodo: "ficha" }, botones);
    const { app, errores } = aplicar(r);
    expect(errores).toEqual([]);
    const ficha = app.paginas[0]!.raiz.hijos![0]!;
    expect(ficha.hijos!.map((h) => h.tipo)).toEqual(["campo", "acordeon"]);
    expect(ficha.props?.permitirEliminar).toBe(true);
  });
});
