/**
 * Datos de muestra del lienzo (modo diseño): un cliente con la misma forma que el de Velneo que se inventa los
 * registros a partir del esquema (tipo, longitud y decimales de cada campo). No llama a Velneo, así que no hay
 * datos de negocio en el lienzo y todo lo demás (fuentes, filtros, rejillas, fichas) funciona igual que de verdad.
 */
import "server-only";
import type { CampoEsquema, ClienteVelneo, Registro, TablaEsquema } from "@velneo-builder/conector";
import type { AppEnEjecucion, DatosDiseno } from "./app";

const TOTAL = 128;
const PALABRAS = ["Norte", "Atlántico", "Sierra", "Delta", "Mediterráneo", "Ribera", "Central", "Horizonte", "Vega", "Cumbre", "Puerto", "Valle"];
const FRASES = ["Producto de muestra", "Servicio técnico anual", "Material de oficina", "Repuesto original", "Envase industrial", "Kit de mantenimiento", "Pieza de recambio", "Lote de prueba"];

/** Un valor creíble para el campo en la fila `i` (siempre el mismo para la misma fila). */
export function valorMuestra(c: CampoEsquema, i: number): unknown {
  const n = i + 1;
  const lon = c.velneo?.longitud || 40;
  switch (c.tipo) {
    case "numero": {
      if (c.id === "ID") return n;
      const d = c.velneo?.decimales ?? 0;
      const v = ((n * 7919) % 100000) / (d ? 100 : 10);
      return d ? Number(v.toFixed(Math.min(d, 2))) : Math.round(v);
    }
    case "fecha":
      return `2026-${String(((n * 5) % 12) + 1).padStart(2, "0")}-${String(((n * 7) % 28) + 1).padStart(2, "0")}`;
    case "hora":
      return `${String((8 + n) % 24).padStart(2, "0")}:${String((n * 13) % 60).padStart(2, "0")}:00`;
    case "fechaHora":
      return `2026-${String(((n * 5) % 12) + 1).padStart(2, "0")}-${String(((n * 7) % 28) + 1).padStart(2, "0")}T${String((8 + n) % 24).padStart(2, "0")}:30:00`;
    case "booleano":
      return n % 3 !== 0;
    case "objeto":
    case "imagen":
    case "binario":
      return null;
    case "textoLargo":
    case "textoEnriquecido":
      return `${FRASES[n % FRASES.length]}. Texto de muestra del lienzo de diseño.`;
    default: {
      // Códigos cortos como códigos; textos largos como nombres.
      if (lon <= 8) return `${c.id.slice(0, 3)}${String(n).padStart(Math.max(1, Math.min(lon - 3, 4)), "0")}`.slice(0, lon);
      const t = lon <= 20 ? `${PALABRAS[n % PALABRAS.length]} ${n}` : `${FRASES[n % FRASES.length]} ${PALABRAS[(n * 3) % PALABRAS.length]}`;
      return t.slice(0, lon);
    }
  }
}

function fila(t: TablaEsquema | undefined, i: number, campos?: readonly string[]): Registro {
  const r: Record<string, unknown> = { _dir: i + 1 };
  for (const c of t?.campos ?? []) if (!campos || campos.includes(c.id) || c.id === "ID") r[c.id] = valorMuestra(c, i);
  return r as Registro;
}

/** Cliente de muestra para el lienzo. «vacio»: sin registros; «error»: todas las lecturas fallan. */
export function clienteMuestra(app: AppEnEjecucion, modo: Exclude<DatosDiseno, "reales">): ClienteVelneo {
  const tabla = (id: string) => app.esquema?.tablas.find((t) => t.id === id);
  const fallo = () => {
    throw new Error("Error de muestra (lienzo de diseño): así se ve la página cuando Velneo falla");
  };
  const lista = (t: TablaEsquema | undefined, op: { campos?: readonly string[]; limite?: number; offset?: number }) => {
    if (modo === "error") fallo();
    const total = modo === "vacio" ? 0 : TOTAL;
    const limite = op.limite ?? 50;
    const offset = op.offset ?? 0;
    const n = Math.max(0, Math.min(limite, total - offset));
    return { registros: Array.from({ length: n }, (_, k) => fila(t, offset + k, op.campos)), total, offset, limite, hayMas: offset + n < total, totalExacto: true };
  };
  const noDisponible = async () => {
    throw new Error("En el lienzo de diseño no se guarda nada en Velneo");
  };
  return {
    tablas: {
      listar: async (t: string, op: { campos?: readonly string[]; limite?: number; offset?: number } = {}) => lista(tabla(t), op),
      leer: async (t: string, clave: unknown, op: { campos?: readonly string[] } = {}) => {
        if (modo === "error") fallo();
        if (modo === "vacio") throw Object.assign(new Error("No existe el registro (muestra vacía)"), { status: 404 });
        const n = Number(clave);
        return fila(tabla(t), Number.isFinite(n) && n > 0 ? n - 1 : 0, op.campos);
      },
      crear: noDisponible,
      modificar: noDisponible,
      eliminar: noDisponible,
    },
    busquedas: {
      ejecutar: async (b: string, _v: unknown, op: { limite?: number; offset?: number } = {}) => {
        // La API no dice de qué tabla es una búsqueda: la dice la fuente que la usa (FuenteBusqueda.tabla).
        const f = app.paginas.flatMap((p) => Object.values(p.fuentes)).find((x) => x.tipo === "busqueda" && x.busqueda === b && x.tabla) as { tabla?: string } | undefined;
        return { ...lista(f?.tabla ? tabla(f.tabla) : undefined, op), idBusqueda: b, nombreBusqueda: b };
      },
    },
    procesos: { ejecutar: noDisponible },
    objetos: {},
    estaticas: {},
    http: {},
  } as unknown as ClienteVelneo;
}
