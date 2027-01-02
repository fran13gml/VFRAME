"use client";
/**
 * Capturas de pantalla para la documentación (D3): el lienzo se captura a sí mismo (con los datos de muestra) y la
 * imagen se guarda en recursos/capturas/. Sirven para la ayuda de una página y para los pasos de las guías.
 */
import { useEffect, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { accionCapturas, accionGuardarCaptura, accionImagenRecurso } from "@/app/acciones";
import { useEditor } from "./estado";

/**
 * Pide la captura al lienzo. Si el lienzo aún no está (se acaba de abrir) se insiste hasta que contesta que empieza;
 * luego se espera a la imagen.
 */
export function pedirCaptura(nodo: string | null, plazo = 45_000): Promise<string> {
  const id = `c${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((bien, mal) => {
    let empezada = false;
    const pedir = () => !empezada && dispatchEvent(new CustomEvent("vf-capturar", { detail: { id, nodo } }));
    const insistir = setInterval(pedir, 1500);
    const acabar = () => {
      clearTimeout(fin);
      clearInterval(insistir);
      removeEventListener("vf-captura", alResponder);
    };
    const fin = setTimeout(() => {
      acabar();
      mal(new Error("El lienzo no ha contestado: abre la página en el lienzo y vuelve a probar"));
    }, plazo);
    function alResponder(e: Event) {
      const d = (e as CustomEvent<{ id: string; empezada?: boolean; datos?: string; error?: string }>).detail;
      if (d.id !== id) return;
      if (d.empezada) return void (empezada = true);
      acabar();
      if (d.datos) bien(d.datos);
      else mal(new Error(d.error ?? "No se ha podido capturar"));
    }
    addEventListener("vf-captura", alResponder);
    pedir();
  });
}

/** Miniatura de una captura guardada. */
export function Miniatura(p: { appId: string; ruta: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    accionImagenRecurso(p.appId, p.ruta).then((d) => vivo && setSrc(d ?? null), () => vivo && setSrc(null));
    return () => {
      vivo = false;
    };
  }, [p.appId, p.ruta]);
  return src ? <img className="captura-mini" src={src} alt={p.alt} /> : <span className="captura-mini captura-falta">{p.ruta}</span>;
}

/** Captura de una página: botones «Capturar la pantalla» / «…resaltando» + miniatura + quitar. */
export function CapturaDePagina(p: { appId: string; pagina: string; nodos: { id: string; nombre: string }[]; captura: string | undefined; alPoner: (ruta: string | undefined) => void }) {
  const [haciendo, setHaciendo] = useState(false);
  const [nodo, setNodo] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const { centro, setCentro } = useEditor();
  const capturar = async (resaltar: string | null) => {
    setHaciendo(true);
    setMensaje(null);
    // La captura la hace el lienzo (diseño, con datos de muestra): se abre si no está a la vista.
    if (centro !== "diseno") setCentro("diseno");
    try {
      const datos = await pedirCaptura(resaltar);
      const r = await accionGuardarCaptura(p.appId, p.pagina, resaltar, datos);
      if (!r.ok) return setMensaje(r.error);
      p.alPoner(r.ruta);
      setVez((v) => v + 1);
      setMensaje(`Captura guardada en ${r.ruta} (datos de muestra).`);
    } catch (e) {
      setMensaje(e instanceof Error ? e.message : "No se ha podido capturar");
    } finally {
      setHaciendo(false);
    }
  };
  return (
    <div className="ayuda-captura" role="group" aria-label="Captura de la pantalla">
      {p.captura && (
        <div className="ayuda-fila">
          <Miniatura key={`${p.captura}-${vez}`} appId={p.appId} ruta={p.captura} alt="Captura de la pantalla" />
          <button type="button" className="boton-texto" aria-label="Quitar la captura" onClick={() => p.alPoner(undefined)}>
            <Trash2 size={12} />
          </button>
        </div>
      )}
      <div className="ayuda-fila">
        <button type="button" className="boton" disabled={haciendo} onClick={() => capturar(null)} title="El lienzo se captura con sus datos de muestra: nunca salen datos reales">
          {haciendo ? <Loader2 size={13} className="gira" /> : <Camera size={13} />} Capturar la pantalla
        </button>
      </div>
      <div className="ayuda-fila">
        <select className="entrada" aria-label="Componente que resaltar" value={nodo} onChange={(e) => setNodo(e.target.value)}>
          <option value="">Resaltar un componente…</option>
          {p.nodos.map((n) => (
            <option key={n.id} value={n.id}>
              {n.nombre} ({n.id})
            </option>
          ))}
        </select>
        <button type="button" className="boton" disabled={haciendo || !nodo} onClick={() => capturar(nodo)}>
          Capturar resaltando
        </button>
      </div>
      {mensaje && <p className="prop-ayuda" role="status">{mensaje}</p>}
    </div>
  );
}

/** Las capturas ya hechas de la app (para los pasos de las guías). */
export function useCapturas(appId: string): [string[], () => void] {
  const [lista, setLista] = useState<string[]>([]);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    accionCapturas(appId).then((l) => vivo && setLista(l), () => undefined);
    return () => {
      vivo = false;
    };
  }, [appId, vez]);
  return [lista, () => setVez((v) => v + 1)];
}
