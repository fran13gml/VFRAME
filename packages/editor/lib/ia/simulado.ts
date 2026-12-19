/**
 * Proveedor simulado para las pruebas (`VFRAME_IA=simulado`): respuestas fijas según la petición, sin red. Recorre
 * el mismo bucle que Claude: consulta una tabla, propone, recibe problemas y corrige.
 *  - «pregunta…» → devuelve preguntas.
 *  - «…mal…» → primera propuesta con un campo que no existe; corrige al recibir el problema.
 *  - «botón…» con página abierta → retoque: inserta un botón en la página abierta.
 *  - «proceso…» → página que usa un proceso que falta y lo describe en procesosNecesarios.
 *  - lo demás → página nueva con rejilla de artículos y menú.
 */
import "server-only";
import type { BloqueIA, MensajeIA, PeticionIA, ProveedorIA, RespuestaIA } from "./proveedor";

const uso = { entrada: 100, salida: 50, cache: 0 };
const texto = (m: MensajeIA) => m.bloques.flatMap((b) => (b.tipo === "texto" ? [b.texto] : [])).join(" ");

function paginaArticulos(campo: string, proceso?: string) {
  return {
    id: "ia_articulos",
    ruta: "/ia-articulos",
    titulo: "Artículos (IA)",
    carpeta: "Almacén",
    fuentes: { arts: { tipo: "lista", tabla: "ART_M", orden: ["NAME"] } },
    contenido: [
      { tipo: "rejilla", id: "rejIa", props: { fuente: "arts", columnas: ["NAME", campo] } },
      {
        tipo: "boton",
        id: "bIa",
        props: { texto: proceso ? "Recalcular" : "Saludar" },
        eventos: { alPulsar: { instrucciones: proceso ? [{ cmd: "ejecutarProceso", proceso, argumentos: {} }] : [{ cmd: "mensaje", texto: "'Hola desde la IA'" }] } },
      },
    ],
    navegacion: { menu: { grupo: "Almacén", icono: "sparkles" } },
  };
}

export class ProveedorSimulado implements ProveedorIA {
  readonly nombre = "IA simulada (pruebas)";

  async conversar(p: PeticionIA): Promise<RespuestaIA> {
    const ultima = p.mensajes.at(-1)!;
    const peticion = texto([...p.mensajes].reverse().find((m) => m.rol === "usuario" && m.bloques.some((b) => b.tipo === "texto"))!).toLowerCase();
    const abierta = /PÁGINA ABIERTA EN EL EDITOR: (\S+)/.exec(p.sistema.map((s) => s.texto).join("\n"))?.[1];
    const resultados = ultima.bloques.filter((b): b is Extract<BloqueIA, { tipo: "resultado" }> => b.tipo === "resultado");
    const llamar = (nombre: string, entrada: Record<string, unknown>): RespuestaIA => ({
      bloques: [{ tipo: "herramienta", id: `t${p.mensajes.length}`, nombre, entrada }],
      parada: "herramienta",
      uso,
    });
    await new Promise((ok) => setTimeout(ok, 50));

    if (peticion.includes("pregunta")) return llamar("proponer", { esbozo: { resumen: "Necesito saber más", preguntas: ["¿De qué tabla salen los datos?", "¿Quién la usa?"] } });
    // Primer paso: mirar la tabla (como haría Claude).
    if (!resultados.length) return llamar("ver_tablas", { tablas: ["ART_M"] });
    const r = resultados[0]!;
    if (r.contenido.startsWith("ART_M")) {
      if (peticion.includes("botón") && abierta)
        return llamar("proponer", {
          esbozo: {
            resumen: `Añado un botón «Avisar» arriba en ${abierta}.`,
            retoques: [{ tipo: "insertar", pagina: abierta, dentroDe: "principal", posicion: 0, nodo: { tipo: "boton", id: "bAvisarIa", props: { texto: "Avisar" }, eventos: { alPulsar: { instrucciones: [{ cmd: "notificar", texto: "'Aviso'" }] } } } }],
          },
        });
      if (peticion.includes("proceso"))
        return llamar("proponer", {
          esbozo: {
            resumen: "Página de artículos con un botón que recalcula precios con un proceso nuevo.",
            paginas: [paginaArticulos("PVP", "ART_RECALCULAR_IA")],
            procesosNecesarios: [{ id: "ART_RECALCULAR_IA", objetivo: "Recalcular los precios de venta", tabla: "ART_M", entradas: [], salidas: [{ nombre: "CUANTOS", tipo: "numero" }], pasos: ["Cargar lista ( ART_M, ID )", "Recorrer lista lectura/escritura", "   Modificar campo ( PVP, #PVP * 1.02 )"] }],
          },
        });
      return llamar("proponer", { esbozo: { resumen: "Página con la lista de artículos y su precio, en el menú de Almacén.", paginas: [paginaArticulos(peticion.includes("mal") ? "PRECIO_INVENTADO" : "PVP")] } });
    }
    // Problemas del validador: corregir (el campo inventado por PVP).
    if (r.error) return llamar("proponer", { esbozo: { resumen: "Corregido: el precio es el campo PVP.", paginas: [paginaArticulos("PVP")] } });
    return { bloques: [{ tipo: "texto", texto: "Hecho." }], parada: "fin", uso };
  }
}
