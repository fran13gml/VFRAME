"use client";
/**
 * Piezas de Velneo que necesita la app (DISCO-VIRTUAL.md §9): scripts JavaScript para pegar en vDevelop, con la
 * configuración de la app ya escrita, y la guía de las tablas que hay que crear a mano. Con el estado que ve el esquema.
 */
import { pasosProcesoDisco, pasosTabla, PIEZAS_VELNEO, scriptDisco, TABLA_FWK_DISCO_TMP } from "@velneo-builder/modelo";
import { CheckCircle2, CircleDashed, Download } from "lucide-react";
import { descargarTexto } from "@/lib/descargar";
import { useEditor } from "./estado";

function Pieza(p: { titulo: string; hecho: boolean; detalle: string; pasos: string[]; fichero?: { nombre: string; contenido: string }; id: string }) {
  return (
    <li className={`diag-paso diag-${p.hecho ? "ok" : "aviso"}`} data-pieza={p.id}>
      {p.hecho ? <CheckCircle2 size={16} className="diag-i-ok" /> : <CircleDashed size={16} className="diag-i-aviso" />}
      <div>
        <div className="diag-titulo">{p.titulo}</div>
        <div className="diag-mensaje">{p.detalle}</div>
        <details>
          <summary>Cómo se hace</summary>
          <ol className="piezas-pasos">
            {p.pasos.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        </details>
        {p.fichero && (
          <button type="button" className="boton-secundario" onClick={() => descargarTexto(p.fichero!.nombre, p.fichero!.contenido)}>
            <Download size={13} /> Descargar {p.fichero.nombre}
          </button>
        )}
      </div>
    </li>
  );
}

export function PiezasVelneo() {
  const ed = useEditor();
  const esquema = ed.esquema;
  const doc = ed.app.app.documentos;
  const tablaTmp = doc?.tablaTemporal ?? TABLA_FWK_DISCO_TMP.id;
  const t = esquema?.tablas.find((x) => x.id === tablaTmp);
  const procesoDisco = Object.values(doc?.destinos ?? {}).find((d) => d.tipo === "disco");
  // La app del editor no lleva los valores por defecto del formato aplicados: el proceso por defecto es FWK_DISCO.
  const nombreProceso = procesoDisco?.tipo === "disco" ? procesoDisco.proceso || "FWK_DISCO" : "";
  const hayProceso = !!nombreProceso && !!esquema?.procesos.some((p) => p.id === nombreProceso);
  const carpetas = procesoDisco?.tipo === "disco" ? Object.keys(procesoDisco.carpetas) : [];
  const enScript = new Set((esquema?.disco?.carpetas ?? []).filter((c) => c.existe && !c.instancias).map((c) => c.nombre));
  const faltanCarpetas = carpetas.filter((c) => !enScript.has(c));
  return (
    <>
      <div className="arbol-subtitulo">Piezas de Velneo</div>
      <ul className="diag-pasos">
        <Pieza
          id="inspector"
          titulo="FWK_INSPECTOR · inspector de esquema"
          hecho={!!esquema?.inspector}
          detalle={esquema?.inspector ? "Instalado: Velella conoce maestros, plurales e índices." : "Sin él no se sabe a qué maestro apunta cada puntero ni qué plurales hay."}
          pasos={["En vDevelop: fichero de script FWK_INSPECTOR.js (el que da Velella) y proceso JavaScript FWK_INSPECTOR apuntando a él, con «Acceso web» y sin estilo privado", "Variables locales, no privadas: RESULTADO y ERROR (alfa), PARTE, TAM_PARTE y PARTES (numéricas)", "Perfil de la ruta de la API: permite ejecutarlo", "Después: «Actualizar esquema»"]}
          fichero={{ nombre: "FWK_INSPECTOR.js", contenido: PIEZAS_VELNEO["FWK_INSPECTOR.js"]! }}
        />
        {doc && (
          <>
            <Pieza
              id="tablaTemporal"
              titulo={`${tablaTmp} · ficheros en tránsito`}
              hecho={!!t && !!t.indices.some((i) => i.id === "TOKEN")}
              detalle={t ? (t.indices.some((i) => i.id === "TOKEN") ? "Creada, con su índice TOKEN." : "Falta el índice TOKEN (clave única).") : "Hay que crearla a mano en el proyecto de datos: tabla, campos e índice."}
              pasos={pasosTabla({ ...TABLA_FWK_DISCO_TMP, id: tablaTmp })}
            />
            {procesoDisco && (
              <Pieza
                id="fwkDisco"
                titulo="FWK_DISCO · disco del servidor (JavaScript)"
                hecho={hayProceso && !faltanCarpetas.length}
                detalle={!hayProceso ? "Hay que pegar el script en un proceso JavaScript." : faltanCarpetas.length ? `El script no tiene (o no encuentra) las carpetas: ${faltanCarpetas.join(", ")}. Revisa CARPETAS y actualiza el esquema.` : `Instalado, con las carpetas ${carpetas.join(", ")}.`}
                pasos={pasosProcesoDisco(doc)}
                fichero={scriptDisco(doc)}
              />
            )}
          </>
        )}
      </ul>
    </>
  );
}
