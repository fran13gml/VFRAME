"use client";
/**
 * Lo que la tanda 2 de comandos pide al navegador (CATALOGO-COMANDOS.md §6): los diálogos «Pedir datos» y
 * «Confirmar escribiendo», sonidos, pantalla encendida, posición, información del dispositivo, preferencias,
 * descargas y parámetros de la dirección. Nada de esto habla con Velneo.
 */
import { ErrorManejador } from "@velneo-builder/modelo";
import { useState } from "react";
import type { EspecPedirDatos } from "@velneo-builder/modelo";

// ---------------------------------------------------------------- diálogos

export type DialogoDatos =
  | { tipo: "pedirDatos"; spec: EspecPedirDatos; resolver: (r: Record<string, unknown> | null) => void }
  | { tipo: "confirmarEscribiendo"; texto: string; palabra: string; resolver: (r: boolean) => void };

const aTexto = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** Del texto del campo al valor de la variable, según el tipo del campo. */
export function valorCampo(tipo: string, v: unknown): unknown {
  if (tipo === "booleano") return v === true;
  const t = aTexto(v).trim();
  if (t === "") return null;
  if (tipo === "numero") {
    const n = Number(t.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return tipo === "multilinea" ? aTexto(v) : t;
}

export function VistaDialogoDatos({ d, cerrar }: { d: DialogoDatos; cerrar: () => void }) {
  const [valores, setValores] = useState<Record<string, unknown>>(() => (d.tipo === "pedirDatos" ? Object.fromEntries(d.spec.campos.map((c) => [c.variable, c.tipo === "booleano" ? c.valor === true : aTexto(c.valor)])) : {}));
  const [escrito, setEscrito] = useState("");
  const [intentado, setIntentado] = useState(false);

  if (d.tipo === "confirmarEscribiendo") {
    const ok = escrito.trim() === d.palabra.trim();
    return (
      <form
        className="dialogo dialogo-aviso"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialogo-texto"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          cerrar();
          d.resolver(true);
        }}
      >
        <p id="dialogo-texto">{d.texto}</p>
        <label className="campo">
          <span>
            Escribe <strong>{d.palabra}</strong> para confirmar
          </span>
          <input className="dlg-entrada" autoFocus autoComplete="off" value={escrito} onChange={(e) => setEscrito(e.target.value)} />
        </label>
        <div className="dialogo-botones">
          <button
            type="button"
            className="boton boton-secundario"
            onClick={() => {
              cerrar();
              d.resolver(false);
            }}
          >
            Cancelar
          </button>
          <button type="submit" className="boton boton-peligro" disabled={!ok}>
            Confirmar
          </button>
        </div>
      </form>
    );
  }

  const faltan = d.spec.campos.filter((c) => c.obligatorio && c.tipo !== "booleano" && aTexto(valores[c.variable]).trim() === "");
  const poner = (k: string, v: unknown) => setValores((x) => ({ ...x, [k]: v }));
  return (
    <form
      className="dialogo dialogo-pregunta dialogo-datos"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dialogo-titulo"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (faltan.length) return;
        cerrar();
        d.resolver(Object.fromEntries(d.spec.campos.map((c) => [c.variable, valorCampo(c.tipo, valores[c.variable])])));
      }}
    >
      <h3 id="dialogo-titulo">{d.spec.titulo || "Datos"}</h3>
      {d.spec.texto && <p>{d.spec.texto}</p>}
      {d.spec.campos.map((c, n) => {
        const id = `pd-${c.variable}`;
        const error = intentado && faltan.includes(c);
        const v = valores[c.variable];
        return (
          <div key={c.variable} className={`campo${error ? " campo-error" : ""}`}>
            {c.tipo === "booleano" ? (
              <label className="casilla">
                <input id={id} type="checkbox" checked={v === true} onChange={(e) => poner(c.variable, e.target.checked)} autoFocus={n === 0} /> {c.etiqueta}
              </label>
            ) : (
              <>
                <label htmlFor={id}>
                  {c.etiqueta}
                  {c.obligatorio && <span aria-hidden="true"> *</span>}
                </label>
                {c.tipo === "opciones" ? (
                  <select id={id} className="dlg-entrada" value={aTexto(v)} onChange={(e) => poner(c.variable, e.target.value)} autoFocus={n === 0} required={c.obligatorio}>
                    <option value="">—</option>
                    {c.opciones.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : c.tipo === "multilinea" ? (
                  <textarea id={id} className="dlg-entrada" rows={4} value={aTexto(v)} onChange={(e) => poner(c.variable, e.target.value)} autoFocus={n === 0} aria-invalid={error} />
                ) : (
                  <input
                    id={id}
                    className="dlg-entrada"
                    type={c.tipo === "fecha" ? "date" : "text"}
                    inputMode={c.tipo === "numero" ? "decimal" : undefined}
                    value={aTexto(v)}
                    onChange={(e) => poner(c.variable, e.target.value)}
                    autoFocus={n === 0}
                    aria-invalid={error}
                  />
                )}
                {error && <small className="campo-mensaje">Obligatorio</small>}
              </>
            )}
          </div>
        );
      })}
      <div className="dialogo-botones">
        <button
          type="button"
          className="boton boton-secundario"
          onClick={() => {
            cerrar();
            d.resolver(null);
          }}
        >
          Cancelar
        </button>
        <button type="submit" className="boton">
          {d.spec.textoAceptar}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- dispositivo

let audio: AudioContext | null = null;
export function sonido(tipo: "exito" | "aviso" | "error") {
  try {
    audio ??= new AudioContext();
    const notas = { exito: [880, 1320], aviso: [660], error: [220, 180] }[tipo];
    notas.forEach((f, k) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      const t = audio!.currentTime + k * 0.12;
      o.frequency.value = f;
      o.type = tipo === "error" ? "square" : "sine";
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(g).connect(audio!.destination);
      o.start(t);
      o.stop(t + 0.12);
    });
  } catch {
    /* sin audio: no es un error del manejador */
  }
}

let bloqueo: WakeLockSentinel | null = null;
let quiereEncendida = false;
const alVolver = () => {
  // El navegador suelta el bloqueo al ocultar la pestaña: se recupera al volver.
  if (quiereEncendida && document.visibilityState === "visible" && !bloqueo) void pedirBloqueo();
};
async function pedirBloqueo() {
  bloqueo = await navigator.wakeLock.request("screen");
  bloqueo.addEventListener("release", () => (bloqueo = null));
}
export async function pantallaEncendida(activar: boolean) {
  if (!("wakeLock" in navigator)) throw new Error("Este navegador no puede mantener la pantalla encendida");
  quiereEncendida = activar;
  if (activar) {
    document.addEventListener("visibilitychange", alVolver);
    if (!bloqueo) await pedirBloqueo();
  } else {
    document.removeEventListener("visibilitychange", alVolver);
    await bloqueo?.release();
    bloqueo = null;
  }
}

export function posicion(): Promise<{ latitud: number; longitud: number; precision: number }> {
  return new Promise((resolver, rechazar) => {
    if (!("geolocation" in navigator)) return rechazar(new Error("Este navegador no da la posición"));
    navigator.geolocation.getCurrentPosition(
      (p) => resolver({ latitud: p.coords.latitude, longitud: p.coords.longitude, precision: Math.round(p.coords.accuracy) }),
      // Permiso negado: «cancelado» → «Si no da permiso» del comando (no es un fallo).
      (e) => rechazar(e.code === e.PERMISSION_DENIED ? new ErrorManejador("No hay permiso para saber la posición", "cancelado") : new Error("No se pudo saber la posición")),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

export function infoDispositivo(): Record<string, unknown> {
  return {
    ancho: window.innerWidth,
    alto: window.innerHeight,
    movil: matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 768,
    orientacion: window.innerHeight >= window.innerWidth ? "vertical" : "horizontal",
    conectado: navigator.onLine,
  };
}

// ---------------------------------------------------------------- preferencias y ficheros

/** Preferencias en el navegador, por sitio y usuario. Si el navegador no deja guardar, no se guardan (sin error). */
export function preferencias(usuario: string) {
  const llave = (k: string) => `vframe:pref:${usuario || "-"}:${k}`;
  return {
    leer(k: string): unknown {
      try {
        const t = localStorage.getItem(llave(k));
        return t === null ? null : JSON.parse(t);
      } catch {
        return null;
      }
    },
    guardar(k: string, v: unknown) {
      try {
        localStorage.setItem(llave(k), JSON.stringify(v ?? null));
      } catch {
        /* almacenamiento lleno o bloqueado */
      }
    },
  };
}

export function descargarTexto(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Por la ruta del servidor (comprueba rol, perfil y reglas de datos, como con las imágenes). */
export function descargarObjeto(tabla: string, clave: string, campo: string) {
  const a = Object.assign(document.createElement("a"), { href: `/api/objeto/${encodeURIComponent(tabla)}/${encodeURIComponent(clave)}/${encodeURIComponent(campo)}`, download: `${tabla}-${clave}-${campo}` });
  document.body.append(a);
  a.click();
  a.remove();
}

/** Nueva dirección con los parámetros cambiados (null = quitarlo). */
export function conParametros(actual: string, parametros: Record<string, string | null>): string {
  const u = new URL(actual);
  for (const [k, v] of Object.entries(parametros)) {
    if (v === null) u.searchParams.delete(k);
    else u.searchParams.set(k, v);
  }
  return `${u.pathname}${u.search}${u.hash}`;
}
