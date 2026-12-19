"use client";
/**
 * Lectores y ficheros en el navegador (LECTORES.md): escáner de cámara (BarcodeDetector nativo si lee los formatos
 * pedidos; si no, ZXing-C++ en WebAssembly servido por la app), pistola o PDA que escribe como un teclado,
 * inventario RFID UHF en modo teclado, generar códigos, elegir ficheros y hacer fotos.
 * Nada de esto habla con Velneo: guardar un fichero va por /api/fichero (lista blanca en el servidor).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { FORMATOS_HABITUALES, formatoLeido, GENERAR_ZXING, NATIVO, ZXING, type EspecEscaner, type Fichero, type FormatoGenerar, type FormatoLectura } from "@velneo-builder/modelo";
import { sonido } from "./tanda2";

export type Leido = { texto: string; formato: string };

// ---------------------------------------------------------------- motores de lectura

const VERSION_ZXING = "3.1.9";
const ubicar = (archivo: string) => `/api/zxing/${archivo}?v=${VERSION_ZXING}`;
/** Identificadores de simbología GS1: se ponen delante para que «Interpretar GS1» sepa que lo es. */
const IDS_GS1 = new Set(["]C1", "]d2", "]Q3", "]e0", "]J1"]);

type Detector = { detect(fuente: ImageBitmapSource): Promise<{ rawValue: string; format: string }[]> };
type ZxingLector = typeof import("zxing-wasm/reader");
let zxing: Promise<ZxingLector> | null = null;
function cargarZxing(): Promise<ZxingLector> {
  zxing ??= import("zxing-wasm/reader").then(async (m) => {
    await m.prepareZXingModule({ overrides: { locateFile: (p: string) => ubicar(p) }, fireImmediately: true });
    return m;
  });
  return zxing;
}

/** Un lector para esos formatos: el nativo si los lee todos; si no, ZXing (se descarga la primera vez, ~1 MB). */
export async function crearLector(formatos: readonly FormatoLectura[]): Promise<(fuente: HTMLVideoElement | HTMLCanvasElement | Blob, varios: boolean) => Promise<Leido[]>> {
  const pedidos = formatos.length ? formatos : FORMATOS_HABITUALES;
  const nativos = pedidos.map((f) => NATIVO[f]);
  const BD = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (BD && nativos.every(Boolean)) {
    try {
      const soportados = new Set(await BD.getSupportedFormats());
      if (nativos.every((n) => soportados.has(n!))) {
        const d = new BD({ formats: nativos as string[] });
        return async (fuente) => {
          const src = fuente instanceof Blob ? await createImageBitmap(fuente) : fuente;
          return (await d.detect(src)).map((x) => ({ texto: x.rawValue, formato: formatoLeido(x.format) }));
        };
      }
    } catch {
      /* el nativo falla en algunos navegadores: se usa ZXing */
    }
  }
  const z = await cargarZxing();
  const lienzo = document.createElement("canvas");
  return async (fuente, varios) => {
    const opciones = { formats: pedidos.map((f) => ZXING[f]) as never, tryHarder: true, maxNumberOfSymbols: varios ? 20 : 1, textMode: "Plain" as never };
    let entrada: Blob | ImageData;
    if (fuente instanceof Blob) entrada = fuente;
    else {
      const ancho = fuente instanceof HTMLVideoElement ? fuente.videoWidth : fuente.width;
      const alto = fuente instanceof HTMLVideoElement ? fuente.videoHeight : fuente.height;
      if (!ancho || !alto) return [];
      lienzo.width = ancho;
      lienzo.height = alto;
      const ctx = lienzo.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(fuente, 0, 0);
      entrada = ctx.getImageData(0, 0, ancho, alto);
    }
    const r = await z.readBarcodes(entrada, opciones);
    return r.filter((x) => x.isValid).map((x) => ({ texto: (IDS_GS1.has(x.symbologyIdentifier) ? x.symbologyIdentifier : "") + x.text, formato: formatoLeido(x.format) }));
  };
}

// ---------------------------------------------------------------- pistola o PDA (teclado)

/** Diálogos de lectura abiertos: mientras haya uno, «Al escanear» de la página no salta (la lectura es del diálogo). */
export const lectoresAbiertos = { n: 0 };
function useLectorAbierto() {
  useEffect(() => {
    lectoresAbiertos.n++;
    return () => {
      lectoresAbiertos.n--;
    };
  }, []);
}

/**
 * Escucha lo que escribe una pistola, una PDA o un lector RFID en modo teclado: muchas teclas muy seguidas que acaban
 * en Intro (o Tab). Lo que escribe una persona (más lento) no cuenta. Devuelve la función para dejar de escuchar.
 */
export function escucharTeclado(alLeer: (texto: string) => void, o: { soloFueraDeCampos?: boolean; intervaloMs?: number; minimo?: number } = {}): () => void {
  const intervalo = o.intervaloMs ?? 60;
  const minimo = o.minimo ?? 3;
  let buffer = "";
  let ultimo = 0;
  let lentas = 0;
  const editable = (t: EventTarget | null) => {
    const el = t as HTMLElement | null;
    return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
  };
  const alTecla = (e: KeyboardEvent) => {
    if (o.soloFueraDeCampos && editable(e.target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const ahora = performance.now();
    if (ahora - ultimo > intervalo * 4) {
      buffer = "";
      lentas = 0;
    }
    if (buffer && ahora - ultimo > intervalo) lentas++;
    ultimo = ahora;
    if (e.key === "Enter" || e.key === "Tab") {
      // Una pistola: casi todas las teclas seguidas (se tolera alguna pausa).
      if (buffer.length >= minimo && lentas <= Math.max(1, buffer.length / 10)) {
        e.preventDefault();
        e.stopPropagation();
        alLeer(buffer);
      }
      buffer = "";
      lentas = 0;
      return;
    }
    if (e.key.length === 1) buffer += e.key;
    else if (e.key === "Unidentified" || e.key === "GroupSeparator") buffer += "\u001d";
  };
  window.addEventListener("keydown", alTecla, true);
  return () => window.removeEventListener("keydown", alTecla, true);
}

// ---------------------------------------------------------------- cámara

async function abrirCamara(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no da acceso a la cámara (hace falta https)");
  const flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  video.srcObject = flujo;
  video.muted = true;
  video.setAttribute("playsinline", "");
  await video.play();
  return flujo;
}
const cerrarCamara = (f: MediaStream | null) => f?.getTracks().forEach((t) => t.stop());

function useCamara(activa: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const flujo = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lista, setLista] = useState(false);
  const [linterna, setLinterna] = useState<boolean | null>(null);
  useEffect(() => {
    if (!activa || !video.current) return;
    let vivo = true;
    abrirCamara(video.current)
      .then((f) => {
        if (!vivo) return cerrarCamara(f);
        flujo.current = f;
        setLista(true);
        const pista = f.getVideoTracks()[0];
        const caps = (pista?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setLinterna(caps.torch ? false : null);
      })
      .catch((e: Error) => setError(e.name === "NotAllowedError" ? "No hay permiso para usar la cámara" : e.name === "NotFoundError" ? "No hay cámara" : e.message));
    return () => {
      vivo = false;
      cerrarCamara(flujo.current);
      flujo.current = null;
    };
  }, [activa]);
  const alternarLinterna = useCallback(async () => {
    const pista = flujo.current?.getVideoTracks()[0];
    if (!pista || linterna === null) return;
    await pista.applyConstraints({ advanced: [{ torch: !linterna } as MediaTrackConstraintSet] }).catch(() => {});
    setLinterna(!linterna);
  }, [linterna]);
  return { video, error, lista, linterna, alternarLinterna };
}

// ---------------------------------------------------------------- diálogo del escáner

export function DialogoEscaner({ spec, terminar }: { spec: EspecEscaner; terminar: (r: Leido[] | null) => void }) {
  useLectorAbierto();
  const conCamara = spec.origen !== "teclado";
  const cam = useCamara(conCamara);
  const [leidos, setLeidos] = useState<Leido[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const leidosRef = useRef<Leido[]>([]);
  const acabado = useRef(false);
  const ultimo = useRef<{ texto: string; t: number }>({ texto: "", t: 0 });
  const foto = useRef<HTMLInputElement>(null);

  const fin = useCallback(
    (r: Leido[] | null) => {
      if (acabado.current) return;
      acabado.current = true;
      terminar(r);
    },
    [terminar],
  );

  /** Llega una lectura (cámara, foto, pistola o a mano). */
  const nuevo = useCallback(
    (l: Leido[]) => {
      if (acabado.current || !l.length) return;
      const ahora = performance.now();
      if (spec.modo === "uno") {
        sonido("exito");
        return fin([l[0]!]);
      }
      const ya = new Set(leidosRef.current.map((x) => x.texto));
      const nuevos: Leido[] = [];
      for (const x of l) {
        // La cámara ve el mismo código muchas veces seguidas: solo cuenta una vez cada 1,5 s.
        if (x.texto === ultimo.current.texto && ahora - ultimo.current.t < 1500) continue;
        ultimo.current = { texto: x.texto, t: ahora };
        if (ya.has(x.texto) && spec.sinRepetidos) {
          sonido("aviso");
          setAviso(`Ya leído: ${x.texto}`);
          continue;
        }
        ya.add(x.texto);
        nuevos.push(x);
      }
      if (!nuevos.length) return;
      sonido("exito");
      setAviso(null);
      leidosRef.current = [...leidosRef.current, ...nuevos];
      setLeidos(leidosRef.current);
      // «Varios del mismo encuadre»: se espera un momento por si aparecen más y se termina.
      if (spec.modo === "varios") setTimeout(() => fin(leidosRef.current), 700);
    },
    [spec.modo, spec.sinRepetidos, fin],
  );

  // Pistola o PDA: siempre escuchando (también con cámara), salvo que sea «solo cámara».
  useEffect(
    () =>
      spec.origen === "camara"
        ? undefined
        : escucharTeclado((t) => {
            setManual("");
            nuevo([{ texto: t, formato: "teclado" }]);
          }),
    [spec.origen, nuevo],
  );

  // Bucle de la cámara: ~8 lecturas por segundo, sin solaparse.
  useEffect(() => {
    if (!conCamara || !cam.lista) return;
    let vivo = true;
    let lector: Awaited<ReturnType<typeof crearLector>> | null = null;
    (async () => {
      try {
        lector = await crearLector(spec.formatos as FormatoLectura[]);
      } catch {
        if (vivo) setAviso("No se pudo cargar el lector de códigos");
        return;
      }
      while (vivo && !acabado.current) {
        const t0 = performance.now();
        try {
          if (cam.video.current) nuevo(await lector(cam.video.current, spec.modo !== "uno"));
        } catch {
          /* un fotograma malo no para el escáner */
        }
        await new Promise((r) => setTimeout(r, Math.max(30, 125 - (performance.now() - t0))));
      }
    })();
    return () => {
      vivo = false;
    };
  }, [conCamara, cam.lista, cam.video, spec.formatos, spec.modo, nuevo]);

  const desdeFoto = async (f: File | undefined) => {
    if (!f) return;
    try {
      const l = await (await crearLector(spec.formatos as FormatoLectura[]))(f, spec.modo !== "uno");
      if (!l.length) setAviso("No se ha encontrado ningún código en la foto");
      nuevo(l);
    } catch {
      setAviso("No se pudo leer la foto");
    }
  };

  return (
    <div className="dialogo dialogo-escaner" role="dialog" aria-modal="true" aria-label="Escáner">
      <h3>{spec.titulo || (spec.origen === "teclado" ? "Escanea con la pistola" : "Escanea el código")}</h3>
      {conCamara && (
        <div className="escaner-video">
          <video ref={cam.video} aria-label="Imagen de la cámara" />
          <div className="escaner-marco" aria-hidden="true" />
          {cam.error && <p className="escaner-error">{cam.error}</p>}
        </div>
      )}
      {spec.origen === "teclado" && <p className="escaner-pistola">Esperando la lectura de la pistola o la PDA…</p>}
      {aviso && (
        <p className="escaner-aviso" role="status">
          {aviso}
        </p>
      )}
      {spec.modo !== "uno" && (
        <div className="escaner-leidos" aria-live="polite">
          <strong>{leidos.length === 1 ? "1 leído" : `${leidos.length} leídos`}</strong>
          <ol>
            {leidos
              .slice(-5)
              .reverse()
              .map((l) => (
                <li key={l.texto}>{l.texto}</li>
              ))}
          </ol>
        </div>
      )}
      <form
        className="escaner-manual"
        onSubmit={(e) => {
          e.preventDefault();
          const t = manual.trim();
          if (t) nuevo([{ texto: t, formato: "manual" }]);
          setManual("");
        }}
      >
        <input className="dlg-entrada" placeholder="O escribe el código" value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Código a mano" />
      </form>
      <div className="dialogo-botones">
        {conCamara && cam.linterna !== null && (
          <button type="button" className="boton boton-secundario" onClick={cam.alternarLinterna} aria-pressed={cam.linterna}>
            Linterna
          </button>
        )}
        {conCamara && (
          <>
            <button type="button" className="boton boton-secundario" onClick={() => foto.current?.click()}>
              Desde una foto
            </button>
            <input ref={foto} type="file" accept="image/*" hidden onChange={(e) => void desdeFoto(e.target.files?.[0])} />
          </>
        )}
        <button type="button" className="boton boton-secundario" onClick={() => fin(null)}>
          Cancelar
        </button>
        {spec.modo !== "uno" && (
          <button type="button" className="boton" onClick={() => fin(leidosRef.current)} disabled={!leidos.length}>
            Terminar
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- inventario RFID (modo teclado)

/** EPC dentro de una línea (un lector serie manda p. ej. «EPC:3000…,RSSI:-52»; una PDA, solo el EPC). */
const BUSCAR_EPC: Record<string, RegExp> = { epc96: /(?<![0-9A-F])[0-9A-F]{24}(?![0-9A-F])/gi, epc: /(?<![0-9A-F])(?:[0-9A-F]{4}){2,16}(?![0-9A-F])/gi };

type PuertoSerie = { open(o: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null };
type ApiSerie = { requestPort(): Promise<PuertoSerie>; getPorts(): Promise<PuertoSerie[]> };
const serie = () => (navigator as Navigator & { serial?: ApiSerie }).serial;

export function DialogoRfid({ spec, terminar }: { spec: { con?: "teclado" | "serie"; baudios?: number; segundos: number; patron: string; titulo?: string }; terminar: (r: string[] | null) => void }) {
  useLectorAbierto();
  const conSerie = spec.con === "serie";
  const [epcs, setEpcs] = useState<string[]>([]);
  const [descartadas, setDescartadas] = useState(0);
  const [quedan, setQuedan] = useState(spec.segundos);
  const [puerto, setPuerto] = useState<"sin" | "conectando" | "conectado" | "error">("sin");
  const [errorPuerto, setErrorPuerto] = useState<string | null>(null);
  const conjunto = useRef(new Set<string>());
  const acabado = useRef(false);
  const abierto = useRef<{ p: PuertoSerie; lector: ReadableStreamDefaultReader<string> | null } | null>(null);
  const cerrarPuerto = useCallback(async () => {
    const a = abierto.current;
    abierto.current = null;
    if (!a) return;
    await a.lector?.cancel().catch(() => {});
    await a.p.close().catch(() => {});
  }, []);
  const fin = useCallback(
    (r: string[] | null) => {
      if (acabado.current) return;
      acabado.current = true;
      void cerrarPuerto();
      terminar(r);
    },
    [terminar, cerrarPuerto],
  );
  /** Una lectura (línea del teclado o del puerto): saca los EPC y los añade sin repetir. */
  const procesar = useCallback(
    (linea: string) => {
      const encontrados = spec.patron === "cualquiera" ? [linea.trim()].filter(Boolean) : [...linea.matchAll(BUSCAR_EPC[spec.patron] ?? BUSCAR_EPC.epc96!)].map((m) => m[0].toUpperCase());
      if (!encontrados.length) {
        if (linea.trim()) setDescartadas((n) => n + 1);
        return;
      }
      let nuevo = false;
      for (const epc of encontrados) {
        if (conjunto.current.has(epc)) continue;
        conjunto.current.add(epc);
        nuevo = true;
      }
      if (nuevo) setEpcs([...conjunto.current]);
    },
    [spec.patron],
  );
  useEffect(() => (conSerie ? undefined : escucharTeclado(procesar, { minimo: 4, intervaloMs: 80 })), [conSerie, procesar]);

  /** Lector por USB o serie (Web Serial): se lee por líneas hasta terminar. */
  const conectar = useCallback(
    async (elegir: boolean) => {
      const api = serie();
      if (!api) {
        setPuerto("error");
        setErrorPuerto("Este navegador no tiene puerto serie: usa Chrome o Edge de escritorio");
        return;
      }
      try {
        // Un lector ya autorizado se abre solo; si no, lo elige el usuario (hace falta su clic).
        const p = elegir ? await api.requestPort() : (await api.getPorts())[0];
        if (!p) return;
        setPuerto("conectando");
        await p.open({ baudRate: spec.baudios ?? 115200 });
        const lector = p.readable!.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
        abierto.current = { p, lector };
        setPuerto("conectado");
        let resto = "";
        for (;;) {
          const { value, done } = await lector.read();
          if (done) break;
          resto += value;
          const lineas = resto.split(/\r\n|\n|\r/);
          resto = lineas.pop() ?? "";
          for (const l of lineas) procesar(l);
        }
      } catch (e) {
        if (acabado.current) return;
        setPuerto("error");
        setErrorPuerto((e as Error).name === "NotFoundError" ? "No se ha elegido ningún lector" : `No se pudo abrir el lector: ${(e as Error).message}`);
      }
    },
    [spec.baudios, procesar],
  );
  useEffect(() => {
    if (conSerie) void conectar(false);
    return () => void cerrarPuerto();
  }, [conSerie, conectar, cerrarPuerto]);
  useEffect(() => {
    if (!spec.segundos) return;
    const t = setInterval(() => {
      setQuedan((q) => {
        if (q <= 1) {
          clearInterval(t);
          setTimeout(() => fin([...conjunto.current]), 0);
          return 0;
        }
        return q - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [spec.segundos, fin]);
  useEffect(() => {
    if (epcs.length) sonido("exito");
  }, [epcs.length]);
  return (
    <div className="dialogo dialogo-rfid" role="dialog" aria-modal="true" aria-label="Inventario RFID">
      <h3>{spec.titulo || "Inventario RFID"}</h3>
      {conSerie ? (
        <p>
          {puerto === "conectado" ? "Lector conectado: pasa las etiquetas." : puerto === "conectando" ? "Conectando el lector…" : "Conecta el lector RFID (USB o serie)."}
          {errorPuerto && <span className="campo-mensaje"> {errorPuerto}</span>}
        </p>
      ) : (
        <p>Aprieta el gatillo de la PDA y pásala por las etiquetas.</p>
      )}
      <div className="rfid-contador" aria-live="polite">
        <strong>{epcs.length}</strong> {epcs.length === 1 ? "etiqueta" : "etiquetas"}
        {spec.segundos > 0 && <span> · quedan {quedan} s</span>}
        {descartadas > 0 && <small> · {descartadas} lecturas que no son EPC</small>}
      </div>
      <ol className="rfid-lista">
        {epcs
          .slice(-6)
          .reverse()
          .map((e) => (
            <li key={e}>{e}</li>
          ))}
      </ol>
      <div className="dialogo-botones">
        <button type="button" className="boton boton-secundario" onClick={() => fin(null)}>
          Cancelar
        </button>
        {conSerie && puerto !== "conectado" && (
          <button type="button" className="boton boton-secundario" onClick={() => void conectar(true)}>
            Conectar lector
          </button>
        )}
        <button
          type="button"
          className="boton boton-secundario"
          onClick={() => {
            conjunto.current.clear();
            setEpcs([]);
          }}
          disabled={!epcs.length}
        >
          Vaciar
        </button>
        <button type="button" className="boton" onClick={() => fin([...conjunto.current])}>
          Terminar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- generar códigos

type ZxingEscritor = typeof import("zxing-wasm/writer");
let escritor: Promise<ZxingEscritor> | null = null;
const comoDatos = (b: Blob) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mal(r.error);
    r.readAsDataURL(b);
  });

export async function generarCodigo(texto: string, o: { formato: string; salida: "png" | "svg"; escala: number; textoLegible: boolean }): Promise<Fichero> {
  escritor ??= import("zxing-wasm/writer").then(async (m) => {
    await m.prepareZXingModule({ overrides: { locateFile: (p: string) => ubicar(p) }, fireImmediately: true });
    return m;
  });
  const z = await escritor;
  const def = GENERAR_ZXING[o.formato as FormatoGenerar] ?? GENERAR_ZXING.qr;
  const r = await z.writeBarcode(texto, { format: def.formato as never, options: def.gs1 ? "gs1" : "", scale: o.escala, addHRT: o.textoLegible });
  if (r.error) throw new Error(`No se pudo generar el código: ${r.error}`);
  const nombre = `codigo-${o.formato}.${o.salida}`;
  if (o.salida === "svg") {
    const datos = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(r.svg)))}`;
    return { nombre, tipo: "image/svg+xml", tamano: r.svg.length, datos };
  }
  if (!r.image) throw new Error("No se pudo generar la imagen");
  return { nombre, tipo: "image/png", tamano: r.image.size, datos: await comoDatos(r.image) };
}

// ---------------------------------------------------------------- ficheros y fotos

/** Reduce una imagen a ese lado mayor (si es más grande). SVG y GIF se dejan tal cual. */
async function reducirImagen(f: Blob, maxLado: number, calidad = 0.85): Promise<Blob> {
  if (!maxLado || !/^image\/(jpeg|png|webp|bmp)/.test(f.type)) return f;
  const img = await createImageBitmap(f);
  const k = Math.min(1, maxLado / Math.max(img.width, img.height));
  if (k >= 1 && f.type === "image/jpeg") return f;
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const tipo = f.type === "image/png" ? "image/png" : "image/jpeg";
  return new Promise((ok) => c.toBlob((b) => ok(b ?? f), tipo, calidad));
}

export async function aFichero(f: File | Blob, nombre: string, reducir = 0, calidad?: number): Promise<Fichero> {
  const b = await reducirImagen(f, reducir, calidad);
  const n = b !== f && b.type === "image/jpeg" ? nombre.replace(/\.(png|webp|bmp)$/i, ".jpg") : nombre;
  return { nombre: n, tipo: b.type || "application/octet-stream", tamano: b.size, datos: await comoDatos(b) };
}

const coincideTipo = (f: File, tipos: string) => {
  const lista = tipos
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  if (!lista.length) return true;
  const nombre = f.name.toLowerCase();
  return lista.some((t) => (t.startsWith(".") ? nombre.endsWith(t) : t.endsWith("/*") ? f.type.startsWith(t.slice(0, -1)) : f.type === t));
};

export function DialogoFicheros({ spec, terminar }: { spec: { tipos: string; varios: boolean; maxMb: number; reducir: number; titulo?: string }; terminar: (r: Fichero[] | null) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [encima, setEncima] = useState(false);
  const usar = async (lista: FileList | null) => {
    const fs = [...(lista ?? [])].slice(0, spec.varios ? 50 : 1);
    if (!fs.length) return;
    const malos = fs.filter((f) => !coincideTipo(f, spec.tipos));
    if (malos.length) return setError(`${malos[0]!.name}: tipo no permitido (${spec.tipos})`);
    setCargando(true);
    setError(null);
    try {
      const r = await Promise.all(fs.map((f) => aFichero(f, f.name, spec.reducir)));
      const grande = r.find((f) => f.tamano > spec.maxMb * 1024 * 1024);
      if (grande) {
        setCargando(false);
        return setError(`${grande.nombre} pesa ${(grande.tamano / 1048576).toFixed(1)} MB: el máximo es ${spec.maxMb} MB`);
      }
      terminar(r);
    } catch {
      setCargando(false);
      setError("No se pudo leer el fichero");
    }
  };
  return (
    <div className="dialogo dialogo-ficheros" role="dialog" aria-modal="true" aria-label="Elegir ficheros">
      <h3>{spec.titulo || (spec.varios ? "Elige los ficheros" : "Elige un fichero")}</h3>
      <div
        className={`ficheros-zona${encima ? " encima" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          void usar(e.dataTransfer.files);
        }}
      >
        <p>Arrastra aquí {spec.varios ? "los ficheros" : "el fichero"} o</p>
        <button type="button" className="boton" onClick={() => entrada.current?.click()} disabled={cargando} autoFocus>
          {cargando ? "Leyendo…" : spec.varios ? "Elegir ficheros" : "Elegir fichero"}
        </button>
        <small>
          {spec.tipos ? `${spec.tipos} · ` : ""}hasta {spec.maxMb} MB
        </small>
      </div>
      <input ref={entrada} type="file" hidden multiple={spec.varios} accept={spec.tipos || undefined} onChange={(e) => void usar(e.target.files)} />
      {error && (
        <p className="campo-mensaje" role="alert">
          {error}
        </p>
      )}
      <div className="dialogo-botones">
        <button type="button" className="boton boton-secundario" onClick={() => terminar(null)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

export function DialogoFoto({ spec, terminar }: { spec: { maxLado: number; calidad: number; titulo?: string }; terminar: (r: Fichero | null) => void }) {
  const cam = useCamara(true);
  const archivo = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const disparar = async () => {
    const v = cam.video.current;
    if (!v || !v.videoWidth) return;
    setOcupado(true);
    const k = Math.min(1, spec.maxLado / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * k);
    c.height = Math.round(v.videoHeight * k);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", spec.calidad));
    if (!b) return setOcupado(false);
    sonido("exito");
    terminar(await aFichero(b, `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`));
  };
  return (
    <div className="dialogo dialogo-escaner" role="dialog" aria-modal="true" aria-label="Hacer foto">
      <h3>{spec.titulo || "Hacer foto"}</h3>
      <div className="escaner-video">
        <video ref={cam.video} aria-label="Imagen de la cámara" />
        {cam.error && <p className="escaner-error">{cam.error}</p>}
      </div>
      <input
        ref={archivo}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) terminar(await aFichero(f, f.name, spec.maxLado, spec.calidad));
        }}
      />
      <div className="dialogo-botones">
        {cam.linterna !== null && (
          <button type="button" className="boton boton-secundario" onClick={cam.alternarLinterna} aria-pressed={cam.linterna}>
            Linterna
          </button>
        )}
        <button type="button" className="boton boton-secundario" onClick={() => archivo.current?.click()}>
          Desde un archivo
        </button>
        <button type="button" className="boton boton-secundario" onClick={() => terminar(null)}>
          Cancelar
        </button>
        <button type="button" className="boton" onClick={() => void disparar()} disabled={!cam.lista || ocupado} autoFocus>
          Hacer foto
        </button>
      </div>
    </div>
  );
}

/** Descarga un «data:…;base64,…». */
export function descargarDatos(nombre: string, datos: string) {
  const a = Object.assign(document.createElement("a"), { href: datos, download: nombre.replace(/[\\/:*?"<>|]+/g, "-") });
  document.body.append(a);
  a.click();
  a.remove();
}
