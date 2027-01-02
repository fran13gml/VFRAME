/**
 * Proveedor simulado para las pruebas (`VFRAME_IA=simulado`): respuestas fijas según la petición, sin red. Recorre
 * el mismo bucle que Claude: consulta una tabla, propone, recibe problemas y corrige.
 *  - «pregunta…» → devuelve preguntas.
 *  - «…mal…» → primera propuesta con un campo que no existe; corrige al recibir el problema.
 *  - «botón…» con página abierta → retoque: inserta un botón en la página abierta.
 *  - «proceso…» → página que usa un proceso que falta y lo describe en procesosNecesarios.
 *  - «opciones…» → preguntas con opciones para elegir.
 *  - «proponer_plan…» → mira el área de FAM_M (ver_dominio) y propone un plan; con «mal», primero uno sin formato.
 *  - «crea esta página del plan / estas N páginas del plan» → una página por id pedido, en su carpeta y menú.
 *  - «plano…» → página con un componente HTML propio nuevo (plano del almacén) declarado en componentesNuevos.
 *  - lo demás → página nueva con rejilla de artículos y menú. Al recibir el impacto (la ficha de artículo ya existe
 *    y la lista no la abre), la conecta; con «sola» explica por qué no.
 */
import "server-only";
import type { BloqueIA, MensajeIA, PeticionIA, ProveedorIA, RespuestaIA } from "./proveedor";

const uso = { entrada: 100, salida: 50, cache: 0 };
const texto = (m: MensajeIA) => m.bloques.flatMap((b) => (b.tipo === "texto" ? [b.texto] : [])).join(" ");

function paginaArticulos(campo: string, proceso?: string, conectada = false) {
  return {
    id: "ia_articulos",
    ruta: "/ia-articulos",
    titulo: "Artículos (IA)",
    carpeta: "Almacén",
    fuentes: { arts: { tipo: "lista", tabla: "ART_M", orden: ["NAME"] } },
    contenido: [
      conectada
        ? { tipo: "rejilla", id: "rejIa", props: { fuente: "arts", columnas: ["NAME", campo], accionesFila: [{ id: "abrir", texto: "Abrir" }] }, eventos: { "abrir.alPulsar": { instrucciones: [{ cmd: "navegar", pagina: "ficha_articulo", parametros: { clave: "#ID" } }] } } }
        : { tipo: "rejilla", id: "rejIa", props: { fuente: "arts", columnas: ["NAME", campo] } },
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

const PROCESO = [{ id: "ART_RECALCULAR_IA", objetivo: "Recalcular los precios de venta", tabla: "ART_M", entradas: [], salidas: [{ nombre: "CUANTOS", tipo: "numero" }], pasos: ["Cargar lista ( ART_M, ID )", "Recorrer lista lectura/escritura", "   Modificar campo ( PVP, #PVP * 1.02 )"], doc: ["https://doc.velneo.com/velneo-vdevelop/proyectos-objetos-y-editores/de-aplicacion-y-datos/proceso/base-de-datos/listas.md"] }];

export class ProveedorSimulado implements ProveedorIA {
  readonly nombre = "IA simulada (pruebas)";
  /** Con el precio de Sonnet, para probar el coste y el registro (los tokens son de mentira). */
  readonly modelo = "claude-sonnet-5-5";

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
    // «Tema con IA»: un primer intento con un principal ilegible (para probar la corrección) y luego uno bueno.
    if (p.herramientas.some((h) => h.nombre === "proponer_informe")) {
      // IA de informes: «por qué…» contesta con texto; «mal…» propone primero un campo que no existe y corrige;
      // con un informe abierto, le añade un subtítulo; si no, un listado de artículos con total.
      if (/por qu[eé]|pregunta/.test(peticion)) return { bloques: [{ tipo: "texto", texto: "Sale en blanco porque el filtro deja fuera todas las filas: revisa el parámetro «desde»." }], parada: "fin", uso };
      const previo = /# INFORME QUE HAY AHORA\n(\{.*\})\n\n# PETICIÓN/s.exec(texto(p.mensajes[0]!))?.[1];
      const campo = /\bmal\b/.test(peticion) && !resultados.length ? "#NOEXISTE" : "#PVP";
      if (previo) {
        const inf = JSON.parse(previo) as { bandas?: { titulo?: { alto: number; elementos: unknown[] } } };
        inf.bandas ??= {};
        const t = (inf.bandas.titulo ??= { alto: 14, elementos: [] });
        t.alto = Math.max(t.alto, 20);
        t.elementos.push({ tipo: "texto", id: "subtitulo_ia", x: 0, y: 14, ancho: 150, alto: 5, texto: "Subtítulo de la IA", estiloPropio: { tamano: 9, color: "#5b6472" } });
        return llamar("proponer_informe", { informe: inf, explicacion: "He añadido un subtítulo debajo del título." });
      }
      return llamar("proponer_informe", {
        informe: {
          nombre: "Listado de artículos (IA)",
          datos: { arts: { tipo: "lista", tabla: "ART_M", orden: ["NAME"], pagina: 500 } },
          recorre: "arts",
          tabla: { columnas: [{ titulo: "Artículo", valor: "#NAME" }, { titulo: "PVP", valor: campo, ancho: 30, formato: { tipo: "numero", decimales: 2 }, total: "suma" }] },
          bandas: { titulo: { alto: 12, elementos: [{ tipo: "texto", id: "t", x: 0, y: 0, ancho: 150, alto: 9, texto: "Listado de artículos", estiloPropio: { tamano: 15, negrita: true } }] } },
        },
        explicacion: resultados.length ? "Corregido: el precio es #PVP." : "Listado de artículos por nombre con el total de precios.",
      });
    }
    // Documentación (D2): la ayuda de la página (con una nota de un componente que no existe, que el juez quita);
    // una guía que, con «mal», primero apunta a una página inventada y luego corrige.
    if (p.herramientas.some((h) => h.nombre === "proponer_ayuda")) {
      const id = /\(id (\w+)\)/.exec(texto(p.mensajes[0]!))?.[1] ?? "pagina";
      const componente = /^- (\w+) · Rejilla/m.exec(texto(p.mensajes[0]!))?.[1];
      return llamar("proponer_ayuda", { texto: `Esta pantalla (${id}) reúne la información que necesitas.\n\n- Busca con el buscador\n- Pulsa **Nuevo** para añadir`, componentes: { ...(componente ? { [componente]: "La lista: pulsa una fila para abrirla." } : {}), inventado: "no existe" } });
    }
    if (p.herramientas.some((h) => h.nombre === "proponer_guia")) {
      const pagina = /\(id (\w+)\)/.exec(texto(p.mensajes[0]!))?.[1];
      if (/\bmal\b/.test(peticion) && !resultados.length) return llamar("proponer_guia", { titulo: "Guía de la IA", pasos: [{ texto: "Abre la pantalla", pagina: "inventada" }] });
      return llamar("proponer_guia", { titulo: "Guía de la IA", resumen: "Para empezar", pasos: [{ texto: "Abre la pantalla principal", ...(pagina ? { pagina } : {}) }, { texto: "Pulsa **Nuevo** y rellena la ficha" }] });
    }
    if (p.herramientas.some((h) => h.nombre === "proponer_tema")) {
      if (!resultados.length && peticion.includes("corrige")) return llamar("proponer_tema", { colores: { claro: { principal: "#ffee88" } } });
      return llamar("proponer_tema", { colores: { claro: { principal: "#7a1f2b", acento: "#b8862e", fondo: "#f8f5f1", superficie: "#ffffff", texto: "#2a1d1a" } }, tipografia: { familia: "humanista", titulos: "serif" }, forma: { radio: 4, sombra: "suave" }, cabecera: "principal", menu: "claro" });
    }

    // IA en contexto (IA-EN-CONTEXTO): en un manejador, conserva sus líneas y añade un aviso; con «variable», además
    // crea una variable de página (fuera del ámbito, para probar que se enseña aparte).
    const sis = p.sistema.map((s) => s.texto).join("\n");
    // Explicar: texto, sin proponer nada.
    if (sis.includes("# MODO EXPLICAR")) {
      const que = /# ÁMBITO: (.+)/.exec(sis)?.[1] ?? "la app";
      return { bloques: [{ tipo: "texto", texto: `Explicación de ${que}: al pulsar, abre la ficha del artículo. No veo nada raro.` }], parada: "fin", uso };
    }
    // Fórmula: con «mal», primero una que no compila (para probar la corrección).
    if (sis.includes("# ÁMBITO: fórmula")) {
      if (peticion.includes("mal") && !resultados.length) return llamar("proponer_formula", { formula: "round(#PVP", explicacion: "x" });
      return llamar("proponer_formula", { formula: "#PVP * 1.21", explicacion: "El precio de venta con el IVA general." });
    }
    // Componente: cambia su texto (y con «variable», una variable de página: fuera del ámbito).
    const enNodo = /ÁMBITO: componente (\S+) \(\S+\) de la página (\S+)/.exec(sis);
    if (enNodo) {
      if (resultados.length) return { bloques: [{ tipo: "texto", texto: "Hecho." }], parada: "fin", uso };
      const [, nodo, pagina] = enNodo;
      return llamar("proponer", {
        esbozo: {
          resumen: `Cambio el texto de ${nodo} y lo oculto si no hay selección.`,
          retoques: [
            { tipo: "cambiar", pagina, nodo, props: { texto: "Texto de la IA" }, comunes: { visibleSi: "1 = 1" } },
            ...(peticion.includes("variable") ? [{ tipo: "variable", pagina, id: "AVISADO", variable: { tipo: "booleano" } }] : []),
          ],
        },
      });
    }
    const enManejador = /ÁMBITO: manejador (\S+) de la página (\S+)/.exec(sis);
    if (enManejador) {
      if (resultados.length) return { bloques: [{ tipo: "texto", texto: "Hecho." }], parada: "fin", uso };
      const [, manejador, pagina] = enManejador;
      const actuales = JSON.parse(/INSTRUCCIONES ACTUALES: (.*)/.exec(sis)?.[1] ?? "[]") as unknown[];
      const nuevas = [
        { cmd: "si", condicion: "1 > 0", cuerpo: [{ cmd: "notificar", texto: "'Stock bajo'", tipo: "aviso" }] },
        { cmd: "notificar", texto: "'Revisado'", tipo: "exito" },
      ];
      return llamar("proponer", {
        esbozo: {
          resumen: `Aviso de stock bajo en ${manejador}.`,
          retoques: [
            { tipo: "manejador", pagina, manejador, instrucciones: [...actuales.slice(0, 1), ...nuevas, ...actuales.slice(1)] },
            ...(peticion.includes("variable") ? [{ tipo: "variable", pagina, id: "AVISADO", variable: { tipo: "booleano" } }] : []),
          ],
        },
      });
    }
    const enPagina = /ÁMBITO: página (\S+)/.exec(sis)?.[1];
    if (enPagina) {
      if (resultados.length) return { bloques: [{ tipo: "texto", texto: "Hecho." }], parada: "fin", uso };
      return llamar("proponer", {
        esbozo: {
          resumen: `Añado un aviso arriba en ${enPagina}${peticion.includes("menú") ? " y la pongo en el menú" : ""}.`,
          retoques: [
            { tipo: "insertar", pagina: enPagina, dentroDe: "principal", posicion: 0, nodo: { tipo: "texto", id: "avisoIa", props: { texto: "Aviso de la IA" } } },
            ...(peticion.includes("menú") ? [{ tipo: "navegacion", pagina: enPagina, navegacion: { menu: { grupo: "IA" } } }] : []),
          ],
        },
      });
    }

    if (peticion.includes("pregunta")) return llamar("proponer", { esbozo: { resumen: "Necesito saber más", preguntas: ["¿De qué tabla salen los datos?", "¿Quién la usa?"] } });
    if (peticion.includes("plano") && !resultados.length)
      return llamar("proponer", {
        esbozo: {
          resumen: "Página con el plano del almacén: un componente propio, porque ningún componente de serie dibuja un plano.",
          componentesNuevos: {
            planoAlmacen: {
              porQue: "Miré gráficos (mapa de calor), tarjetas y árbol: ninguno dibuja huecos de un almacén en su sitio.",
              definicion: {
                tipo: "html",
                nombre: "Plano del almacén",
                descripcion: "Los artículos como huecos de un plano; al pulsar uno avisa",
                propiedades: { articulos: { tipo: "fuente", etiqueta: "Artículos", campos: ["NAME"] } },
                senales: [{ id: "alElegir", nombre: "Al elegir un hueco", descripcion: "", variables: ["NOMBRE"] }],
                html: '<div id="p" role="list" aria-label="Plano"></div>',
                css: "#p{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}#p button{padding:10px}",
                js: "vframe.alCambiar(function(s){var p=document.getElementById('p');p.innerHTML='';s.datos.forEach(function(r){var b=document.createElement('button');b.textContent=r.NAME;b.onclick=function(){vframe.emitir('alElegir',{NOMBRE:r.NAME})};p.appendChild(b)})});",
                alto: 160,
              },
            },
          },
          paginas: [
            {
              id: "plano_almacen",
              ruta: "/plano-almacen",
              titulo: "Plano del almacén",
              carpeta: "Almacén",
              fuentes: { arts: { tipo: "lista", tabla: "ART_M" } },
              contenido: [{ tipo: "propio", id: "plano", props: { componente: "planoAlmacen", valores: { articulos: "arts" } } }],
              navegacion: { menu: { grupo: "Almacén", icono: "map" } },
            },
          ],
        },
      });
    if (peticion.includes("plano")) return { bloques: [{ tipo: "texto", texto: "El plano no necesita enlazarse con otras páginas." }], parada: "fin", uso };
    if (peticion.includes("opciones")) return llamar("proponer", { esbozo: { resumen: "Antes de seguir:", preguntas: [{ pregunta: "¿Quién la usa?", opciones: ["Administración", "Almacén"], varias: true }, "¿Algo más?"] } });
    if (peticion.includes("proponer_plan")) {
      if (!resultados.length) return llamar("ver_dominio", { tabla: "FAM_M" });
      if (peticion.includes("mal") && !resultados[0]!.error) return llamar("proponer_plan", { resumen: "x", plan: { modulos: [{ id: "Mal", titulo: "" }] } });
      return llamar("proponer_plan", {
        resumen: "Un módulo de catálogo con familias y un resumen para el administrador.",
        plan: {
          objetivo: "Mantener el catálogo",
          personas: [{ rol: "admin", tareas: ["Mantener familias"], dispositivo: "oficina" }],
          modulos: [{ id: "catalogo", titulo: "Catálogo", icono: "package", roles: ["admin"], paginas: [{ id: "familias_plan", titulo: "Familias", tipo: "listaFicha", tabla: "FAM_M" }, { id: "resumen_catalogo", titulo: "Resumen del catálogo", tipo: "panel", para: "Cuántos artículos hay por familia" }] }],
        },
      });
    }
    if (/crea (esta página|estas \d+ páginas) del plan/.test(peticion)) {
      if (resultados.length) return { bloques: [{ tipo: "texto", texto: "Hecho." }], parada: "fin", uso };
      const carpeta = /carpeta «([^»]+)»/.exec(texto([...p.mensajes].reverse().find((m) => m.rol === "usuario")!))?.[1] ?? "IA";
      const ids = [...peticion.matchAll(/\(id ([a-z][a-z0-9_]*)/g)].map((m) => m[1]!);
      return llamar("proponer", {
        esbozo: {
          resumen: `Creo ${ids.join(", ")}.`,
          paginas: ids.map((id) => ({ id, ruta: `/${id.replace(/_/g, "-")}`, titulo: id, carpeta, fuentes: {}, contenido: [{ tipo: "texto", id: `t_${id}`, props: { texto: "Resumen" } }], navegacion: { menu: { grupo: carpeta } } })),
        },
      });
    }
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
            procesosNecesarios: PROCESO,
          },
        });
      return llamar("proponer", { esbozo: { resumen: "Página con la lista de artículos y su precio, en el menú de Almacén.", paginas: [paginaArticulos(peticion.includes("mal escrito") ? "PVPP" : peticion.includes("mal") ? "PRECIO_INVENTADO" : "PVP")] } });
    }
    // Revisión del impacto: conectar la lista con la ficha que ya existe (o explicar por qué no).
    if (r.contenido.startsWith("La propuesta es válida")) {
      if (peticion.includes("sola")) return { bloques: [{ tipo: "texto", texto: "No la enlazo con la ficha: es una consulta rápida." }], parada: "fin", uso };
      return llamar("proponer", { esbozo: { resumen: "Página con la lista de artículos; cada fila abre la ficha de artículo que ya existe.", paginas: [paginaArticulos(peticion.includes("proceso") ? "PVP" : "PVP", peticion.includes("proceso") ? "ART_RECALCULAR_IA" : undefined, true)], ...(peticion.includes("proceso") ? { procesosNecesarios: PROCESO } : {}) } });
    }
    // Problemas del validador: corregir solo lo que falla (el campo inventado por PVP), sin reescribir el esbozo.
    if (r.error && r.contenido.includes("Tu esbozo actual")) return llamar("corregir", { cambios: [{ buscar: '"PRECIO_INVENTADO"', poner: '"PVP"', todas: true }] });
    if (r.error) return llamar("proponer", { esbozo: { resumen: "Corregido: el precio es el campo PVP.", paginas: [paginaArticulos("PVP")] } });
    return { bloques: [{ tipo: "texto", texto: "Hecho." }], parada: "fin", uso };
  }
}
