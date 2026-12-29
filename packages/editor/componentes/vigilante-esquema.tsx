"use client";

/**
 * Vigila si Velneo ha cambiado (inspector 1.2: ~1 s, fecha e historia de los proyectos y etag de los permisos) al
 * volver a la ventana y cada minuto. Si cambió, actualiza el esquema solo (relee únicamente lo que cambió) y avisa de
 * lo nuevo. Con un inspector anterior no se puede comprobar barato: queda el botón para actualizar a mano.
 */
import { CheckCircle2, ChevronDown, Database, Loader2, RefreshCw, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { accionActualizarEsquema, accionComprobarEsquema } from "@/app/acciones";

const CADA_MS = 60_000;

type Estado = "esperando" | "al-dia" | "comprobando" | "actualizando" | "manual" | "error";

export function VigilanteEsquema({ appId }: { appId: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>("esperando");
  const [ultima, setUltima] = useState<Date | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; lineas: string[]; segundos?: number } | null>(null);
  const [abierto, setAbierto] = useState(false);
  const ocupado = useRef(false);
  const vigilar = useRef(true);

  const actualizar = useCallback(
    async (forzar: boolean, automatico: boolean) => {
      if (ocupado.current) return;
      ocupado.current = true;
      setEstado("actualizando");
      try {
        const r = await accionActualizarEsquema(appId, forzar);
        setUltima(new Date());
        if (!r.ok) {
          setEstado("error");
          setAviso({ ok: false, lineas: [r.mensaje] });
          return;
        }
        setEstado(vigilar.current ? "al-dia" : "manual");
        if (!r.sinCambios) router.refresh();
        // En automático solo se avisa si algo cambió; a mano, siempre (con el tiempo que ha tardado).
        if (!automatico || !r.sinCambios) setAviso({ ok: true, lineas: r.cambios, segundos: r.segundos });
      } finally {
        ocupado.current = false;
      }
    },
    [appId, router],
  );

  const comprobar = useCallback(async () => {
    if (ocupado.current || !vigilar.current || document.hidden) return;
    ocupado.current = true;
    setEstado((e) => (e === "esperando" || e === "al-dia" ? "comprobando" : e));
    let cambio: boolean | null = null;
    try {
      cambio = await accionComprobarEsquema(appId);
    } catch {
      cambio = null;
    } finally {
      ocupado.current = false;
    }
    if (cambio === null) {
      vigilar.current = false;
      setEstado("manual");
      return;
    }
    setUltima(new Date());
    if (cambio) await actualizar(false, true);
    else setEstado("al-dia");
  }, [appId, actualizar]);

  useEffect(() => {
    const t = setTimeout(comprobar, 2_000);
    const i = setInterval(comprobar, CADA_MS);
    const alVolver = () => void comprobar();
    window.addEventListener("focus", alVolver);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearTimeout(t);
      clearInterval(i);
      window.removeEventListener("focus", alVolver);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [comprobar]);

  const texto =
    estado === "actualizando" ? "Actualizando esquema…" : estado === "comprobando" ? "Mirando Velneo…" : estado === "error" ? "Esquema: error" : estado === "manual" ? "Esquema" : "Velneo al día";
  const icono =
    estado === "actualizando" || estado === "comprobando" ? <Loader2 size={13} className="gira" /> : estado === "error" ? <TriangleAlert size={13} /> : estado === "manual" ? <Database size={13} /> : <CheckCircle2 size={13} />;

  return (
    <div className="vigilante-esquema">
      <button
        type="button"
        className={`estado-esquema vigilante-${estado}`}
        aria-expanded={abierto}
        aria-busy={estado === "actualizando"}
        title={
          estado === "manual"
            ? "Con este FWK_INSPECTOR no se puede vigilar Velneo: actualiza a mano (o pega FWK_INSPECTOR.js 1.2)"
            : `El editor mira si Velneo ha cambiado al volver a la ventana y cada minuto, y actualiza solo${ultima ? ` · última vez ${ultima.toLocaleTimeString()}` : ""}`
        }
        onClick={() => setAbierto(!abierto)}
      >
        {icono} {texto} <ChevronDown size={12} />
      </button>
      {abierto && (
        <section className="problemas-pop vigilante-pop" aria-label="Esquema de Velneo">
          <header>
            <strong>Esquema de Velneo</strong>
          </header>
          <div className="problemas-lista">
            <div className="prop-ayuda">
              {estado === "manual"
                ? "Este FWK_INSPECTOR no permite vigilar los cambios: pega la versión 1.2 en Velneo y el editor actualizará solo."
                : "Se comprueba solo al volver a esta ventana y cada minuto; si cambió algo en vDevelop o vAdmin, se relee solo lo cambiado."}
            </div>
            <button type="button" className="boton-secundario" disabled={estado === "actualizando"} onClick={() => void actualizar(false, false)}>
              <RefreshCw size={13} /> Actualizar ahora
            </button>
            <button type="button" className="boton-secundario" disabled={estado === "actualizando"} onClick={() => void actualizar(true, false)} title="Vuelve a leer todas las tablas, aunque no hayan cambiado (más lento)">
              <Database size={13} /> Releerlo todo
            </button>
          </div>
        </section>
      )}
      {aviso && (
        <div className={`vigilante-aviso ${aviso.ok ? "" : "diag-i-error"}`} role="status">
          <div>
            <strong>{aviso.ok ? `Esquema actualizado${aviso.segundos !== undefined ? ` en ${aviso.segundos.toLocaleString("es-ES")} s` : ""}` : "No se pudo actualizar el esquema"}</strong>
            <ul>
              {aviso.lineas.slice(0, 8).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
              {aviso.lineas.length > 8 && <li>y {aviso.lineas.length - 8} cambios más</li>}
            </ul>
          </div>
          <button type="button" className="boton-icono" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
