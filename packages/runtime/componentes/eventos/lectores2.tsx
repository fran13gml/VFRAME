"use client";
/**
 * Cuarta parte de la tanda 2 en el navegador (LECTORES.md §8-§11): vista previa e impresión de informes PDF,
 * localizador, NFC (Web NFC) y leer texto (OCR con Tesseract servido por la app). El RFID por puerto serie está
 * en lectores.tsx, junto al de teclado.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Fichero } from "@velneo-builder/modelo";
import { descargarDatos } from "./lectores";
import { sonido } from "./tanda2";

// ---------------------------------------------------------------- informes PDF

const aBlob = (f: Fichero) => {
  const b64 = f.datos.slice(f.datos.indexOf(",") + 1);
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return new Blob([u], { type: "application/pdf" });
};

export function DialogoPdf({ fichero, cerrar }: { fichero: Fichero; cerrar: () => void }) {
  const marco = useRef<HTMLIFrameElement>(null);
  const [url] = useState(() => URL.createObjectURL(aBlob(fichero)));
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <div className="dialogo dialogo-pdf" role="dialog" aria-modal="true" aria-label={`Vista previa de ${fichero.nombre}`}>
      <div className="pdf-cabecera">
        <strong>{fichero.nombre}</strong>
        <div className="dialogo-botones">
          <button type="button" className="boton boton-secundario" onClick={() => marco.current?.contentWindow?.print()}>
            Imprimir
          </button>
          <button type="button" className="boton boton-secundario" onClick={() => descargarDatos(fichero.nombre, fichero.datos)}>
            Descargar
          </button>
          <button type="button" className="boton" onClick={cerrar} autoFocus>
            Cerrar
          </button>
        </div>
      </div>
      <iframe ref={marco} src={url} title={fichero.nombre} className="pdf-marco" />
    </div>
  );
}

/** Manda un PDF a la impresora sin enseñarlo (marco oculto). */
export function imprimirPdf(f: Fichero): Promise<void> {
  return new Promise((ok) => {
    const url = URL.createObjectURL(aBlob(f));
    const marco = Object.assign(document.createElement("iframe"), { src: url, title: f.nombre });
    marco.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
    marco.onload = () => {
      try {
        marco.contentWindow?.focus();
        marco.contentWindow?.print();
      } finally {
        // El diálogo de imprimir es del navegador: se limpia después.
        setTimeout(() => {
          marco.remove();
          URL.revokeObjectURL(url);
        }, 60_000);
        ok();
      }
    };
    document.body.append(marco);
  });
}

// ---------------------------------------------------------------- localizador

export function DialogoLocalizador(p: {
  spec: { titulo?: string; inicial: string; columnas: string[] };
  buscar: (texto: string) => Promise<Record<string, unknown>[]>;
  terminar: (r: Record<string, unknown> | null) => void;
}) {
  const [texto, setTexto] = useState(p.spec.inicial);
  const [filas, setFilas] = useState<Record<string, unknown>[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [foco, setFoco] = useState(0);
  const turno = useRef(0);
  const buscar = p.buscar;
  // Lo escrito se busca a los 250 ms de dejar de escribir; una respuesta vieja no pisa a una nueva.
  useEffect(() => {
    const n = ++turno.current;
    const t = setTimeout(() => {
      buscar(texto.trim())
        .then((r) => {
          if (n !== turno.current) return;
          setFilas(r);
          setFoco(0);
          setError(null);
        })
        .catch((e: Error) => n === turno.current && setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [texto, buscar]);
  const elegir = (n: number) => filas?.[n] && p.terminar(filas[n]!);
  const alTecla = (e: KeyboardEvent) => {
    if (!filas?.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setFoco((f) => Math.max(0, Math.min(filas.length - 1, f + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter") {
      e.preventDefault();
      elegir(foco);
    }
  };
  const celda = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return (
    <div className="dialogo dialogo-localizador" role="dialog" aria-modal="true" aria-label={p.spec.titulo || "Localizador"}>
      <h3>{p.spec.titulo || "Buscar"}</h3>
      <input className="dlg-entrada" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={alTecla} placeholder="Escribe para buscar" aria-label="Buscar" role="combobox" aria-expanded="true" aria-controls="localizador-lista" />
      {error && (
        <p className="campo-mensaje" role="alert">
          {error}
        </p>
      )}
      <div className="localizador-lista" id="localizador-lista">
        {filas === null ? (
          <p className="localizador-vacio">Buscando…</p>
        ) : filas.length === 0 ? (
          <p className="localizador-vacio">No hay resultados</p>
        ) : (
          <table>
            <thead>
              <tr>
                {p.spec.columnas.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f, n) => (
                <tr key={String(f._dir ?? n)} className={n === foco ? "fila-foco" : ""} aria-selected={n === foco} onClick={() => setFoco(n)} onDoubleClick={() => elegir(n)}>
                  {p.spec.columnas.map((c) => (
                    <td key={c}>{celda(f[c])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="dialogo-botones">
        <button type="button" className="boton boton-secundario" onClick={() => p.terminar(null)}>
          Cancelar
        </button>
        <button type="button" className="boton" onClick={() => elegir(foco)} disabled={!filas?.length}>
          Elegir
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- NFC (Web NFC: Chrome en Android)

type RegistroNdef = { recordType: string; mediaType?: string; data?: DataView; encoding?: string };
type LectorNdef = {
  scan(o?: { signal?: AbortSignal }): Promise<void>;
  write(m: { records: { recordType: string; data: unknown; mediaType?: string }[] }, o?: { signal?: AbortSignal; overwrite?: boolean }): Promise<void>;
  onreading: ((e: { serialNumber: string; message: { records: RegistroNdef[] } }) => void) | null;
  onreadingerror: (() => void) | null;
};
const NDEF = () => (globalThis as { NDEFReader?: new () => LectorNdef }).NDEFReader;
export const hayNfc = () => !!NDEF();

/** Un registro NDEF a algo legible: texto y URL como texto; JSON parseado; lo demás en hexadecimal. */
function leerRegistro(r: RegistroNdef): { tipo: string; mediaType?: string; datos: unknown } {
  const bytes = r.data ? new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength) : new Uint8Array();
  const texto = () => new TextDecoder(r.encoding || "utf-8").decode(bytes);
  if (r.recordType === "text" || r.recordType === "url" || r.recordType === "absolute-url") return { tipo: r.recordType, datos: texto() };
  if (r.recordType === "mime" && /json|text/.test(r.mediaType ?? "")) {
    const t = texto();
    try {
      return { tipo: "mime", mediaType: r.mediaType!, datos: r.mediaType!.includes("json") ? JSON.parse(t) : t };
    } catch {
      return { tipo: "mime", mediaType: r.mediaType!, datos: t };
    }
  }
  return { tipo: r.recordType, ...(r.mediaType ? { mediaType: r.mediaType } : {}), datos: [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("") };
}

export function DialogoNfc(p: { modo: "leer" | "escribir"; titulo?: string; contenido?: string; tipo?: string; terminar: (r: Record<string, unknown> | boolean | null) => void; fallar: (e: Error) => void }) {
  const [estado, setEstado] = useState<"esperando" | "permiso" | "error">("esperando");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const corte = useRef<AbortController | null>(null);
  const { modo, contenido, tipo, terminar } = p;
  const empezar = useCallback(async () => {
    const N = NDEF();
    if (!N) return p.fallar(new Error("Este navegador no tiene NFC (hace falta Chrome en Android con el NFC activado)"));
    corte.current?.abort();
    const c = new AbortController();
    corte.current = c;
    setEstado("esperando");
    setMensaje(null);
    try {
      const lector = new N();
      if (modo === "escribir") {
        const registro =
          tipo === "url" ? { recordType: "url", data: contenido ?? "" } : tipo === "json" ? { recordType: "mime", mediaType: "application/json", data: new TextEncoder().encode(contenido ?? "") } : { recordType: "text", data: contenido ?? "" };
        await lector.write({ records: [registro] }, { signal: c.signal, overwrite: true });
        sonido("exito");
        terminar(true);
        return;
      }
      lector.onreading = (ev) => {
        const registros = ev.message.records.map(leerRegistro);
        const primero = (t: string) => registros.find((r) => r.tipo === t)?.datos;
        sonido("exito");
        c.abort();
        terminar({ serie: ev.serialNumber, texto: primero("text") ?? null, url: primero("url") ?? primero("absolute-url") ?? null, registros });
      };
      lector.onreadingerror = () => setMensaje("No se pudo leer la etiqueta: vuelve a acercarla");
      await lector.scan({ signal: c.signal });
    } catch (e) {
      const err = e as Error;
      if (err.name === "AbortError") return;
      if (err.name === "NotAllowedError") {
        // Sin permiso (o sin un toque del usuario): se pide con el botón.
        setEstado("permiso");
        return;
      }
      setEstado("error");
      setMensaje(err.message);
    }
  }, [modo, contenido, tipo, terminar, p]);
  useEffect(() => {
    void empezar();
    return () => corte.current?.abort();
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="dialogo dialogo-nfc" role="dialog" aria-modal="true" aria-label="NFC">
      <h3>{p.titulo || (modo === "leer" ? "Acerca la etiqueta NFC" : "Acerca la etiqueta para escribirla")}</h3>
      <div className="nfc-icono" aria-hidden="true">
        )))
      </div>
      {estado === "esperando" && <p>Acerca la etiqueta a la parte de atrás del móvil.</p>}
      {estado === "permiso" && <p>Hace falta permiso para usar el NFC.</p>}
      {mensaje && (
        <p className="campo-mensaje" role="alert">
          {mensaje}
        </p>
      )}
      <div className="dialogo-botones">
        <button
          type="button"
          className="boton boton-secundario"
          onClick={() => {
            corte.current?.abort();
            p.terminar(modo === "leer" ? null : false);
          }}
        >
          Cancelar
        </button>
        {estado !== "esperando" && (
          <button type="button" className="boton" onClick={() => void empezar()}>
            {estado === "permiso" ? "Activar NFC" : "Reintentar"}
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- leer texto (OCR)

type Tess = typeof import("tesseract.js");
type TrabajadorOcr = Awaited<ReturnType<Tess["createWorker"]>>;
const trabajadores = new Map<string, Promise<TrabajadorOcr>>();

/** Un trabajador de Tesseract por idioma, con todo servido por la app (/api/ocr). Se descarga la primera vez. */
function trabajador(idioma: string): Promise<TrabajadorOcr> {
  let w = trabajadores.get(idioma);
  if (!w) {
    const base = `${location.origin}/api/ocr`;
    w = import("tesseract.js").then((t) =>
      t.createWorker(idioma.split("+"), t.OEM.LSTM_ONLY, { workerPath: `${base}/worker.min.js`, corePath: `${base}/core`, langPath: `${base}/idiomas`, workerBlobURL: false, gzip: true, cacheMethod: "none" }),
    );
    w.catch(() => trabajadores.delete(idioma));
    trabajadores.set(idioma, w);
  }
  return w;
}

/** Texto de una imagen (en el navegador). */
export async function ocr(imagen: Blob | HTMLCanvasElement, idioma: string): Promise<string> {
  const w = await trabajador(idioma);
  const r = await w.recognize(imagen);
  return r.data.text.replace(/[ \t]+\n/g, "\n").trim();
}

export function DialogoOcr(p: { spec: { titulo?: string; idioma: string }; terminar: (t: string | null) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [camara, setCamara] = useState<"abriendo" | "lista" | "no">("abriendo");
  const [leyendo, setLeyendo] = useState(false);
  const [texto, setTexto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamara("no");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } }, audio: false })
      .then(async (f) => {
        if (!vivo || !video.current) return f.getTracks().forEach((t) => t.stop());
        flujo.current = f;
        video.current.srcObject = f;
        video.current.muted = true;
        await video.current.play();
        setCamara("lista");
      })
      .catch(() => setCamara("no"));
    return () => {
      vivo = false;
      flujo.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const leer = async (fuente: Blob | HTMLCanvasElement) => {
    setLeyendo(true);
    setError(null);
    try {
      const t = await ocr(fuente, p.spec.idioma);
      setTexto(t);
      if (!t) setError("No se ha encontrado texto: acércate más o con más luz");
    } catch (e) {
      setError(`No se pudo leer el texto: ${(e as Error).message}`);
    } finally {
      setLeyendo(false);
    }
  };
  const capturar = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    void leer(c);
  };
  return (
    <div className="dialogo dialogo-escaner" role="dialog" aria-modal="true" aria-label="Leer texto">
      <h3>{p.spec.titulo || "Leer texto"}</h3>
      {camara !== "no" && (
        <div className="escaner-video" hidden={texto !== null}>
          <video ref={video} aria-label="Imagen de la cámara" />
        </div>
      )}
      {texto !== null && (
        <label className="campo">
          <span>Texto leído (corrígelo si hace falta)</span>
          <textarea className="dlg-entrada" rows={6} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus />
        </label>
      )}
      {leyendo && <p role="status">Leyendo el texto… (la primera vez descarga el motor)</p>}
      {error && (
        <p className="campo-mensaje" role="alert">
          {error}
        </p>
      )}
      <input ref={archivo} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void leer(e.target.files[0])} />
      <div className="dialogo-botones">
        <button type="button" className="boton boton-secundario" onClick={() => p.terminar(null)}>
          Cancelar
        </button>
        <button type="button" className="boton boton-secundario" onClick={() => archivo.current?.click()} disabled={leyendo}>
          Desde una foto
        </button>
        {texto === null ? (
          <button type="button" className="boton" onClick={capturar} disabled={camara !== "lista" || leyendo}>
            Leer texto
          </button>
        ) : (
          <>
            <button type="button" className="boton boton-secundario" onClick={() => setTexto(null)} disabled={leyendo}>
              Otra vez
            </button>
            <button type="button" className="boton" onClick={() => p.terminar(texto)} disabled={!texto.trim()}>
              Aceptar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
