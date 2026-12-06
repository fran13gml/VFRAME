/** Traducción de tipos crudos de Velneo (schema) y del OpenAPI de la instancia al esquema del framework. */
import type { EsquemaTablaVelneo } from "../tipos.js";
import type { BusquedaEsquema, CampoEsquema, PermisosRol, ProcesoEsquema, TablaEsquema, TipoIndice, TipoSemantico, VariableEsquema, Verbo } from "./tipos.js";

/** VTableInfo.fieldType → tipo semántico (confirmado con el schema real, sondeo 1). */
export function tipoSemantico(tipo: number): TipoSemantico {
  if (tipo >= 0 && tipo <= 5) return "texto";
  switch (tipo) {
    case 6:
      return "numero";
    case 7:
      return "fecha";
    case 8:
      return "hora";
    case 9:
      return "fechaHora";
    case 10:
      return "booleano";
    case 11:
      return "objeto";
    case 12:
    case 13:
    case 14:
    case 15:
      return "formula";
    case 18:
      return "punteroVirtual";
    default:
      return "desconocido";
  }
}

const TIPOS_INDICE: Record<number, TipoIndice> = {
  0: "clave_unica",
  1: "palabras",
  2: "multiples_claves",
  3: "acepta_repetidas",
  4: "trozos_palabras",
};

export function tipoIndice(tipo: number): TipoIndice {
  return TIPOS_INDICE[tipo] ?? "desconocido";
}

export function traducirTabla(s: EsquemaTablaVelneo, nombreCatalogo: string): TablaEsquema {
  const campos: CampoEsquema[] = [...(s.fields ?? [])]
    .sort((a, b) => a.index - b.index)
    .map((f) => {
      const tipo = tipoSemantico(f.type);
      return {
        id: f.id,
        nombre: f.name,
        tipo,
        velneo: { tipo: f.type, longitud: f.length, decimales: f.decimals },
        calculado: tipo === "formula" || tipo === "punteroVirtual",
        punteroCompuesto: f.pointerKey ? f.pointerKey.components.map((c) => ({ id: c.id, tipo: tipoSemantico(c.type) })) : null,
        enlace: null,
      };
    });
  return {
    id: s.id,
    nombre: s.name || nombreCatalogo,
    indiceLista: s.listIndex,
    tieneIndiceId: s.hasIdIndex,
    campos,
    indices: (s.indices ?? []).map((i) => ({ id: i.id, nombre: i.name, tipo: tipoIndice(i.type), velneo: { tipo: i.type } })),
  };
}

// ---------------------------------------------------------------- OpenAPI

interface ParametroOA {
  name: string;
  in: string;
  schema?: { type?: string };
}
type OperacionOA = { parameters?: ParametroOA[] };
type RutaOA = Partial<Record<"get" | "head" | "post" | "put" | "patch" | "delete", OperacionOA>> & { parameters?: unknown };

export interface OpenApiInstancia {
  info?: { title?: string; version?: string };
  paths?: Record<string, RutaOA>;
}

const METODOS: readonly (keyof RutaOA & string)[] = ["get", "head", "post", "put", "patch", "delete"];
const RESERVADOS = new Set(["scope", "limit", "offset", "fields", "sort", "filter"]);

function variables(op: OperacionOA | undefined): VariableEsquema[] {
  return (op?.parameters ?? [])
    .filter((p) => p.in === "query" && !RESERVADOS.has(p.name))
    .map((p) => ({ id: p.name, tipo: p.schema?.type ?? "string" }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

const RE_TABLA = /^\/data\/tables\/([A-Za-z0-9_]+)\/records(\/\{code\})?$/;
const RE_PROCESO = /^\/data\/processes\/([A-Za-z0-9_]+)$/;
const RE_BUSQUEDA = /^\/data\/queries\/([A-Za-z0-9_]+)$/;
const RE_ESTATICA = /^\/data\/static-tables\/([A-Za-z0-9_]+)\/items$/;

/** Extrae del openapi.json de una credencial qué puede usar y las variables de procesos y búsquedas. */
export function leerOpenApi(oa: OpenApiInstancia): {
  permisos: Omit<PermisosRol, "etag">;
  procesos: ProcesoEsquema[];
  busquedas: BusquedaEsquema[];
} {
  const tablas: Record<string, Set<Verbo>> = {};
  const procesos: ProcesoEsquema[] = [];
  const busquedas: BusquedaEsquema[] = [];
  const estaticas: string[] = [];

  for (const [ruta, def] of Object.entries(oa.paths ?? {})) {
    let m = RE_TABLA.exec(ruta);
    if (m) {
      const set = (tablas[m[1]!] ??= new Set());
      for (const metodo of METODOS) if (def[metodo]) set.add(metodo.toUpperCase() as Verbo);
      continue;
    }
    m = RE_PROCESO.exec(ruta);
    if (m) {
      procesos.push({ id: m[1]!, variables: variables(def.get) });
      continue;
    }
    m = RE_BUSQUEDA.exec(ruta);
    if (m) {
      busquedas.push({ id: m[1]!, variables: variables(def.get) });
      continue;
    }
    m = RE_ESTATICA.exec(ruta);
    if (m) estaticas.push(m[1]!);
  }

  const orden: Verbo[] = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
  const porId = <T extends { id: string }>(a: T, b: T) => a.id.localeCompare(b.id);
  return {
    permisos: {
      tablas: Object.fromEntries(
        Object.keys(tablas)
          .sort()
          .map((t) => [t, orden.filter((v) => tablas[t]!.has(v))]),
      ),
      procesos: procesos.map((p) => p.id).sort(),
      busquedas: busquedas.map((b) => b.id).sort(),
      tablasEstaticas: estaticas.sort(),
    },
    procesos: procesos.sort(porId),
    busquedas: busquedas.sort(porId),
  };
}
