import { describe, expect, it } from "vitest";
import { enriquecerConInspector, momentoTrigger, type CampoInspector } from "../src/esquema/inspector.js";
import type { AvisoEsquema, TablaEsquema } from "../src/index.js";

const campo = (id: string) => ({ id, nombre: id, tipo: "numero" as const, velneo: { tipo: 6, longitud: 0, decimales: 0 }, calculado: false, punteroCompuesto: null, enlace: null });
const tabla = (id: string, campos: string[]): TablaEsquema => ({ id, nombre: id, indiceLista: "ID", tieneIndiceId: true, campos: campos.map(campo), indices: [] });
const campoIns = (id: string, enlace?: string): CampoInspector => ({ id, nombre: id, tipo: "numero", velneo: { tipo: 6, subtipoObjeto: null, enlace: enlace ? 1 : 0 }, calculado: false, privado: false, enlace: enlace ? { tipo: "maestro", tabla: `dat/${enlace}` } : null });
const tablaIns = (id: string, campos: ReturnType<typeof campoIns>[], extra: object = {}) => ({ idRef: `dat/${id}`, id, proyecto: "dat", nombre: id, nombreSingular: id, tipo: "maestra", privada: false, clave: ["ID"], campos, indices: [], plurales: [], ...extra });

describe("lógica de Velneo del inspector 1.1 (sondeo 11)", () => {
  it("momento del trigger a partir de la propiedad «Tipo»", () => {
    expect(momentoTrigger("Modificación: Anterior a una modificación de ficha")).toEqual({ operacion: "modificacion", cuando: "antes" });
    expect(momentoTrigger("Alta: Interno a un alta de ficha")).toEqual({ operacion: "alta", cuando: "interno" });
    expect(momentoTrigger("Baja: Posterior a una baja de ficha")).toEqual({ operacion: "baja", cuando: "despues" });
    expect(momentoTrigger("raro")).toBeNull();
  });

  it("triggers, actualizaciones y campos que rellena Velneo", () => {
    const tablas = [tabla("MOV_G", ["ID", "EXS", "CAN_EXS", "MOD_TIM", "OBS_FCH", "NOTA"]), tabla("EXS_G", ["ID", "EXS", "PDT_SRV"])];
    const avisos: AvisoEsquema[] = [];
    enriquecerConInspector(
      tablas,
      {
        contrato: "1.1",
        generado: "",
        huella: "",
        avisos: [],
        tablas: [
          tablaIns("MOV_G", [campoIns("ID"), campoIns("EXS", "EXS_G"), campoIns("CAN_EXS"), campoIns("MOD_TIM"), campoIns("OBS_FCH"), { ...campoIns("NOTA"), contenidoInicial: " currentDate() " }], {
            triggers: [
              {
                id: "M1",
                tipo: "Modificación: Anterior a una modificación de ficha",
                rems: ["Guardar usuario y fecha de modificación"],
                lineas: [
                  { n: 0, t: "Modificar campo ( MOD_TIM, currentDateTime() )" },
                  { n: 0, t: "If ( #NOTA = \"\" )" },
                  { n: 1, t: "Modificar campo ( OBS_FCH, currentDate() )" },
                  { n: 0, t: "Ejecutar proceso ( MOV_G_LOG_TRN@vERP_2_dat, 1º plano: Local (síncrono), , ,  )" },
                  { n: 0, t: "Set ( OK, fun:EXS_ALT@vERP_2_dat.dat( #ALM ) )" },
                ],
              },
              { id: "X", tipo: "desconocido", rems: [], lineas: [] },
            ],
            actualizaciones: [{ id: "EXS", nombre: "Existencias", campoEnlazado: "EXS", componentes: [{ campo: "EXS", modo: "0", formula: "#CAN_EXS", condicion: "(#NO_INV = 0)" }, { campo: "PDT_SRV", modo: "1", formula: "0", condicion: "" }] }],
          }),
          tablaIns("EXS_G", [campoIns("ID"), campoIns("EXS"), campoIns("PDT_SRV")]),
        ],
      },
      avisos,
    );
    const mov = tablas[0]!;
    expect(mov.triggers).toEqual([
      {
        id: "M1",
        operacion: "modificacion",
        cuando: "antes",
        intencion: ["Guardar usuario y fecha de modificación"],
        lineas: ["Modificar campo ( MOD_TIM, currentDateTime() )", 'If ( #NOTA = "" )', "  Modificar campo ( OBS_FCH, currentDate() )", "Ejecutar proceso ( MOV_G_LOG_TRN@vERP_2_dat, 1º plano: Local (síncrono), , ,  )", "Set ( OK, fun:EXS_ALT@vERP_2_dat.dat( #ALM ) )"],
        procesos: ["MOV_G_LOG_TRN", "EXS_ALT"],
      },
    ]);
    expect(mov.actualizaciones).toEqual([{ id: "EXS", nombre: "Existencias", campoEnlazado: "EXS", tabla: "EXS_G", componentes: [{ campo: "EXS", modo: "acumulado", formula: "#CAN_EXS", condicion: "(#NO_INV = 0)" }, { campo: "PDT_SRV", modo: "absoluto", formula: "0", condicion: "" }] }]);
    const c = (t: TablaEsquema, id: string) => t.campos.find((x) => x.id === id)!.rellenaVelneo;
    expect(c(mov, "MOD_TIM")).toBe("lo rellena el trigger anterior a la modificación");
    expect(c(mov, "OBS_FCH")).toBeUndefined(); // dentro de un If: valor por defecto, se puede editar
    expect(c(tablas[1]!, "EXS")).toBe("acumula la actualización desde MOV_G (si (#NO_INV = 0))");
    expect(c(tablas[1]!, "PDT_SRV")).toBe("lo pone la actualización desde MOV_G");
    expect(mov.campos.find((x) => x.id === "NOTA")!.contenidoInicial).toBe("currentDate()");
    expect(mov.campos.find((x) => x.id === "OBS_FCH")!.contenidoInicial).toBeUndefined();
  });
});
