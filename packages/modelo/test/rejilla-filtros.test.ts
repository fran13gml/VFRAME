import { describe, expect, it } from "vitest";
import { filtrosDeRejilla, numeroDeTexto, rangoDeAtajo, sinTildes, hoyEn, controlPorTipo } from "../src/index.js";
import { esquema } from "./apoyo.js";

const tabla = esquema().tablas[0]!;
const tipo = (id: string) => tabla.campos.find((c) => c.id === id)?.tipo;
const opc = { zonaHoraria: "Europe/Madrid", ahora: new Date("2026-12-09T23:30:00Z") }; // en Madrid ya es día 10
const cfg = {
  busquedaRapida: ["NAME", "REF"],
  filtrosUsuario: ["PVP", { campo: "ALT_TIM", titulo: "Alta" }, "NAME"],
  ordenUsuario: ["NAME", "PVP"],
};

describe("filtros de usuario de la rejilla", () => {
  it("los campos de la ART_M real tienen el tipo esperado", () => {
    expect(tipo("PVP")).toBe("numero");
    expect(tipo("ALT_TIM")).toBe("fechaHora");
    expect(controlPorTipo("imagen")).toBeNull();
  });
  it("quita tildes pero conserva la ñ; coma decimal a punto", () => {
    expect(sinTildes("Artículo Ñandú")).toBe("Articulo Ñandu");
    expect(numeroDeTexto("1.234,5")).toBe(1234.5);
    expect(numeroDeTexto("0,5")).toBe(0.5);
    expect(numeroDeTexto("12.5")).toBe(12.5);
    expect(numeroDeTexto("abc")).toBeNull();
  });
  it("hoy en la zona de la app y atajos", () => {
    expect(hoyEn("Europe/Madrid", opc.ahora)).toBe("2026-12-10");
    expect(rangoDeAtajo("semana", "2026-12-10")).toEqual(["2026-12-07", "2026-12-13"]);
    expect(rangoDeAtajo("mes", "2024-02-10")).toEqual(["2024-02-01", "2024-02-29"]);
    expect(rangoDeAtajo("30d", "2026-12-10")).toEqual(["2026-11-11", "2026-12-10"]);
  });
  it("búsqueda rápida: contains sin tildes sobre el campo elegido, o el primero", () => {
    const r = filtrosDeRejilla(cfg, tabla, { "art.q": "Artículo" }, "art", opc);
    expect(r.filtros).toEqual([{ campo: "NAME", op: "contains", valor: "Articulo" }]);
    expect(r.activos[0]!.quitar).toEqual(["art.q"]);
    const en = filtrosDeRejilla(cfg, tabla, { "art.q": "x", "art.en": "NO_DECLARADO" }, "art", opc);
    expect(en.filtros[0]!.campo).toBe("NAME");
  });
  it("rango numérico con coma, solo desde, y valor no válido", () => {
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.PVP.d": "10,5", "art.f.PVP.h": "50" }, "art", opc).filtros).toEqual([
      { campo: "PVP", op: "between", valor: [10.5, 50] },
    ]);
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.PVP.d": "10" }, "art", opc).filtros).toEqual([{ campo: "PVP", op: "gte", valor: 10 }]);
    const mal = filtrosDeRejilla(cfg, tabla, { "art.f.PVP.d": "diez" }, "art", opc);
    expect(mal.filtros).toEqual([]);
    expect(mal.avisos.length).toBe(1);
  });
  it("fecha-hora: un día va de 00:00 a 23:59:59.999; atajos en la zona de la app", () => {
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.ALT_TIM.d": "2026-12-01", "art.f.ALT_TIM.h": "2026-12-01" }, "art", opc).filtros).toEqual([
      { campo: "ALT_TIM", op: "between", valor: ["2026-12-01T00:00:00", "2026-12-01T23:59:59.999"] },
    ]);
    const hoy = filtrosDeRejilla(cfg, tabla, { "art.f.ALT_TIM": "hoy" }, "art", opc);
    expect(hoy.filtros[0]).toEqual({ campo: "ALT_TIM", op: "between", valor: ["2026-12-10T00:00:00", "2026-12-10T23:59:59.999"] });
    expect(hoy.activos[0]!.texto).toMatch(/hoy/);
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.ALT_TIM.d": "01/12/2026" }, "art", opc).filtros).toEqual([]);
  });
  it("texto: igual sin quitar tildes, vacío, contiene por defecto", () => {
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.NAME": "Artículo", "art.f.NAME.op": "eq" }, "art", opc).filtros).toEqual([
      { campo: "NAME", op: "eq", valor: "Artículo" },
    ]);
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.NAME.op": "empty" }, "art", opc).filtros).toEqual([{ campo: "NAME", op: "empty" }]);
    expect(filtrosDeRejilla(cfg, tabla, { "art.f.NAME": "pollo" }, "art", opc).filtros).toEqual([{ campo: "NAME", op: "contains", valor: "pollo" }]);
  });
  it("seguridad: campos no declarados, otra fuente y orden no permitido se ignoran", () => {
    const r = filtrosDeRejilla(cfg, tabla, { "art.f.FAM": "VTA", "otra.q": "x", "art.o": "-FAM" }, "art", opc);
    expect(r.filtros).toEqual([]);
    expect(r.orden).toBeNull();
    expect(filtrosDeRejilla(cfg, tabla, { "art.o": "-PVP" }, "art", opc).orden).toEqual(["-PVP"]);
  });
});
