"use client";
/** Partes de navegador de los componentes de la tanda A (COMPONENTES-LOTE-V1.md §2): plegar, cerrar, copiar, ampliar. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { guardarPreferenciaGrupo } from "@/app/preferencias";
import { useEventos } from "./eventos/Anfitrion";
import { useFicha } from "./eventos/Ficha";

/** Grupo plegable: recuerda por usuario (servidor) si lo dejó abierto o plegado. */
export function GrupoPlegable(p: { pagina: string; nodo: string; abierto: boolean; recordar: boolean; cabecera: ReactNode; botones?: ReactNode; children: ReactNode; className: string; idCuerpo: string }) {
  const [abierto, setAbierto] = useState(p.abierto);
  const cambiar = () => {
    const nuevo = !abierto;
    setAbierto(nuevo);
    if (p.recordar) void guardarPreferenciaGrupo({ pagina: p.pagina, nodo: p.nodo, abierto: nuevo }).catch(() => {});
  };
  return (
    <section className={`${p.className} ${abierto ? "abierto" : "plegado"}`} data-nodo={p.nodo}>
      <div className="vf-grupo-cabecera">
        <button type="button" className="vf-grupo-plegar" aria-expanded={abierto} aria-controls={p.idCuerpo} onClick={cambiar}>
          <span className="vf-grupo-flecha" aria-hidden="true">
            ▸
          </span>
          {p.cabecera}
        </button>
        {p.botones}
      </div>
      <div id={p.idCuerpo} className="vf-grupo-cuerpo" hidden={!abierto}>
        {p.children}
      </div>
    </section>
  );
}

/** Aviso cerrable (no vuelve a salir en la sesión) y con botón de acción opcional. */
export function AvisoCliente(p: { pagina: string; nodo: string; cerrable: boolean; textoAccion?: string; activo: boolean; children: ReactNode; className: string; rol: "alert" | "status"; diseno?: boolean }) {
  const clave = `vf-aviso:${p.pagina}/${p.nodo}`;
  const [cerrado, setCerrado] = useState(false);
  useEffect(() => {
    try {
      // En el lienzo se ve siempre: cerrarlo en la vista previa (misma sesión del navegador) no lo quita del diseño.
      if (p.cerrable && !p.diseno && sessionStorage.getItem(clave)) setCerrado(true);
    } catch {}
  }, [clave, p.cerrable, p.diseno]);
  const ev = useEventos();
  const ficha = useFicha();
  const [ocupado, setOcupado] = useState(false);
  if (cerrado) return null;
  return (
    <div className={p.className} data-nodo={p.nodo} role={p.rol}>
      {p.children}
      {p.textoAccion && (
        <button
          type="button"
          className="boton boton-secundario vf-aviso-accion"
          disabled={!p.activo || ocupado || !ev}
          onClick={async () => {
            if (!ev) return;
            setOcupado(true);
            try {
              await ev.disparar({ control: p.nodo, senal: "alPulsarAccion" }, ficha?.leer() ?? null);
            } finally {
              setOcupado(false);
            }
          }}
        >
          {ocupado ? "…" : p.textoAccion}
        </button>
      )}
      {p.cerrable && (
        <button
          type="button"
          className="vf-aviso-cerrar"
          aria-label="Cerrar el aviso"
          onClick={() => {
            setCerrado(true);
            try {
              sessionStorage.setItem(clave, "1");
            } catch {}
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}

/** Botón de copiar un valor. */
export function BotonCopiar({ texto }: { texto: string }) {
  const [hecho, setHecho] = useState(false);
  return (
    <button
      type="button"
      className="vf-copiar"
      aria-label={hecho ? "Copiado" : "Copiar"}
      title={hecho ? "Copiado" : "Copiar"}
      onClick={() => {
        void navigator.clipboard?.writeText(texto).then(() => {
          setHecho(true);
          setTimeout(() => setHecho(false), 1500);
        });
      }}
    >
      {hecho ? "✓" : "⧉"}
    </button>
  );
}

/** Imagen que se amplía al pulsarla (diálogo nativo) y enseña el texto de «vacío» si no carga. */
export function ImagenCliente(p: { src: string; alt: string; ajuste: string; alto: number; redondeo: string; ampliar: boolean; vacio: string; nodo: string; clases: string }) {
  const [fallo, setFallo] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const clases = `vf-imagen vf-imagen-${p.redondeo} ${p.clases}`;
  const estilo = { height: p.redondeo === "circulo" ? p.alto : p.alto, width: p.redondeo === "circulo" ? p.alto : undefined };
  if (fallo) {
    return (
      <div className={`${clases} vf-imagen-vacia`} data-nodo={p.nodo} style={estilo}>
        {p.vacio}
      </div>
    );
  }
  const img = <img src={p.src} alt={p.alt} style={{ objectFit: p.ajuste === "cubrir" ? "cover" : "contain" }} onError={() => setFallo(true)} />;
  return (
    <div className={clases} data-nodo={p.nodo} style={estilo}>
      {p.ampliar ? (
        <>
          <button type="button" className="vf-imagen-ampliar" aria-label={`Ampliar: ${p.alt || "imagen"}`} onClick={() => dialogo.current?.showModal()}>
            {img}
          </button>
          <dialog ref={dialogo} className="vf-imagen-dialogo" onClick={(e) => e.target === dialogo.current && dialogo.current?.close()}>
            <img src={p.src} alt={p.alt} />
            <button type="button" className="vf-imagen-cerrar" aria-label="Cerrar" onClick={() => dialogo.current?.close()}>
              ×
            </button>
          </dialog>
        </>
      ) : (
        img
      )}
    </div>
  );
}
