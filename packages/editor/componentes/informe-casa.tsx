"use client";
/**
 * «Estilo de la casa» de los informes (I5b): vive en el sistema de diseño (del espacio, si es propio: lo comparten
 * todas sus apps) y la app puede retocarlo. Se aplica al diseñar; el informe sigue siendo definición normal.
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import { Home } from "lucide-react";
import { aplicarEstiloCasa, estiloCasaDe, estiloCasaDeTema, resolverTema, type EstiloCasaInformes, type Informe, type TemaApp } from "@velneo-builder/modelo";
import { accionGuardarSistema, accionSistemas } from "@/app/acciones";
import { useEditor } from "./estado";

type Datos = Awaited<ReturnType<typeof accionSistemas>>;

/** El estilo de la casa que toca a la app (sistema + retoques de la app), o null. */
export function useEstiloCasa(): { casa: EstiloCasaInformes | null; sistemaPropio: Datos["propios"][number] | null; recargar: () => void } {
  const ed = useEditor();
  const [datos, setDatos] = useState<Datos | null>(null);
  const [, iniciar] = useTransition();
  const recargar = () => iniciar(async () => setDatos(await accionSistemas(ed.appId)));
  useEffect(recargar, [ed.appId]); // eslint-disable-line react-hooks/exhaustive-deps
  const tema = (ed.app.app.tema ?? {}) as TemaApp;
  const casa = useMemo(() => estiloCasaDeTema(resolverTema(tema, (id) => datos?.propios.find((s) => s.id === id) ?? null).tema), [tema, datos]);
  const sistemaPropio = tema.sistema ? (datos?.propios.find((s) => s.id === tema.sistema) ?? null) : null;
  return { casa, sistemaPropio, recargar };
}

export function EstiloCasaInforme(p: { inf: Informe; alCambiar: (c: Record<string, unknown>, que: string) => void }) {
  const ed = useEditor();
  const { casa, sistemaPropio, recargar } = useEstiloCasa();
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const tema = (ed.app.app.tema ?? {}) as TemaApp;
  const aplicar = () => {
    if (!casa) return;
    const x = aplicarEstiloCasa(p.inf, casa);
    p.alCambiar({ estilos: x.estilos, bandas: x.bandas, pagina: x.pagina }, "aplicar el estilo de la casa");
    setMensaje("Aplicado: estilos con nombre, cabecera y pie de página y márgenes.");
  };
  const guardarEnApp = () => {
    ed.hacer({ op: "cambiarApp", ruta: ["tema"], valor: { ...tema, informes: estiloCasaDe(p.inf) } }, "estilo de la casa de los informes (app)");
    setMensaje("Guardado como estilo de la casa de esta app.");
  };
  const guardarEnSistema = () =>
    iniciar(async () => {
      if (!sistemaPropio) return;
      const { usadoPor: _u, ...s } = sistemaPropio;
      const r = await accionGuardarSistema({ ...s, informes: estiloCasaDe(p.inf) });
      if (r.ok) {
        recargar();
        setMensaje(`Guardado en el sistema de diseño «${sistemaPropio.nombre}»: lo usan ${sistemaPropio.usadoPor.length === 1 ? "1 app" : `${sistemaPropio.usadoPor.length} apps`}.`);
      } else setMensaje(r.mensaje);
    });
  return (
    <details className="informe-casa">
      <summary>
        <Home size={13} /> Estilo de la casa
      </summary>
      <p className="prop-ayuda">{casa ? "Esta app tiene estilo de la casa para los informes: estilos con nombre, cabecera y pie de página y márgenes." : "Aún no hay estilo de la casa: diseña un informe a tu gusto y guárdalo como estilo de la casa."}</p>
      <div className="informe-casa-botones">
        <button type="button" className="boton" disabled={!casa} onClick={aplicar}>
          Aplicar el estilo de la casa
        </button>
        <button type="button" className="boton-texto" onClick={guardarEnApp}>
          Guardar este como estilo de la casa de la app
        </button>
        {sistemaPropio && (
          <button type="button" className="boton-texto" disabled={ocupado} onClick={guardarEnSistema}>
            Guardar en el sistema «{sistemaPropio.nombre}» (todas sus apps)
          </button>
        )}
      </div>
      {mensaje && (
        <p role="status" className="prop-ayuda">
          {mensaje}
        </p>
      )}
    </details>
  );
}
