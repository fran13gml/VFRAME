"use client";
/**
 * Botón «Ayuda» (E4, NUBE-MINIMA.md §10): cualquier usuario que ha entrado en una app publicada cuenta qué le pasa y
 * sigue la conversación con el equipo que mantiene la app. Solo aparece si el soporte está encendido en este
 * servidor. Todo va por /api/ayuda (este servidor); el navegador no habla con la nube.
 */
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { erroresNavegador, escucharErroresNavegador } from "@/lib/errores-navegador";

type Estado = "nueva" | "analisis" | "curso" | "revision" | "publicada" | "cerrada";
const ESTADO: Record<Estado, string> = {
  nueva: "Recibida",
  analisis: "La estamos mirando",
  curso: "En marcha",
  revision: "En marcha",
  publicada: "Resuelta: ¿lo confirmas?",
  cerrada: "Cerrada",
};
const MOTIVOS = [
  ["no-funciona", "Algo no funciona"],
  ["duda", "Tengo una duda"],
  ["cambio", "Quiero pedir un cambio"],
] as const;

interface Resumen {
  numero: number;
  titulo: string;
  estado: Estado;
  actualizada: string;
  respuesta: boolean;
}
interface Mensaje {
  n: number;
  autor: "cliente" | "equipo" | "sistema";
  nombre: string;
  texto: string;
  cuando: string;
}
interface Detalle {
  numero: number;
  titulo: string;
  estado: Estado;
  mensajes: Mensaje[];
}

async function pedir(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const r = await fetch("/api/ayuda", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });
    return (await r.json().catch(() => ({ ok: false, error: "Respuesta no válida" }))) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Sin conexión" };
  }
}

const hora = (iso: string) => new Date(iso).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Ayuda() {
  const ruta = usePathname();
  const [activo, setActivo] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<"lista" | "nueva" | number>("lista");
  const [lista, setLista] = useState<Resumen[] | null>(null);
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [motivo, setMotivo] = useState<string>("no-funciona");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    escucharErroresNavegador();
    fetch("/api/ayuda", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { activo?: boolean }) => setActivo(!!d.activo))
      .catch(() => setActivo(false));
  }, [ruta]);

  const cargarLista = useCallback(async () => {
    const d = await pedir({ op: "mias" });
    if (d.ok) setLista(d.incidencias as Resumen[]);
    else setError(String(d.error ?? "No se ha podido cargar"));
  }, []);
  const cargarDetalle = useCallback(async (n: number) => {
    const d = await pedir({ op: "ver", numero: n });
    if (d.ok) setDetalle(d.incidencia as Detalle);
    else setError(String(d.error ?? "No se ha podido cargar"));
  }, []);

  useEffect(() => {
    if (!abierto) return;
    setError("");
    if (vista === "lista") void cargarLista();
    else if (typeof vista === "number") void cargarDetalle(vista);
  }, [abierto, vista, cargarLista, cargarDetalle]);

  if (!activo) return null;
  const errores = erroresNavegador();

  async function crear() {
    if (!texto.trim()) return setError("Cuéntanos qué pasa");
    setEnviando(true);
    const d = await pedir({ op: "crear", motivo, texto, pagina: ruta, errores, pantalla: `${window.innerWidth}x${window.innerHeight}` });
    setEnviando(false);
    if (!d.ok) return setError(String(d.error ?? "No se ha podido enviar"));
    setTexto("");
    setVista(Number(d.numero));
  }
  async function escribir(respuesta: "mensaje" | "resuelto" | "sigue") {
    if (typeof vista !== "number") return;
    if (respuesta === "mensaje" && !texto.trim()) return;
    setEnviando(true);
    const d = await pedir({ op: "escribir", numero: vista, texto, respuesta });
    setEnviando(false);
    if (!d.ok) return setError(String(d.error ?? "No se ha podido enviar"));
    setTexto("");
    void cargarDetalle(vista);
  }

  const pendientes = lista?.filter((i) => i.respuesta).length ?? 0;

  return (
    <>
      <button type="button" className="vf-ayuda-boton" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        ? Ayuda{pendientes ? <span className="vf-ayuda-punto" aria-label={`${pendientes} con respuesta`} /> : null}
      </button>
      {abierto && (
        <section className="vf-ayuda" role="dialog" aria-label="Ayuda">
          <header className="vf-ayuda-cabeza">
            {vista !== "lista" ? (
              <button type="button" className="enlace" onClick={() => (setVista("lista"), setDetalle(null), setTexto(""))}>
                ← Mis consultas
              </button>
            ) : (
              <strong>Ayuda</strong>
            )}
            <button type="button" className="enlace" aria-label="Cerrar" onClick={() => setAbierto(false)}>
              ×
            </button>
          </header>
          {error && (
            <p className="aviso aviso-error" role="alert">
              {error}
            </p>
          )}

          {vista === "lista" && (
            <div className="vf-ayuda-cuerpo">
              <button type="button" className="boton" onClick={() => (setVista("nueva"), setTexto(""))}>
                Contar un problema o pedir algo
              </button>
              {lista === null ? (
                <p className="nota">Cargando…</p>
              ) : lista.length === 0 ? (
                <p className="nota">Aún no has hecho ninguna consulta.</p>
              ) : (
                <ul className="vf-ayuda-lista">
                  {lista.map((i) => (
                    <li key={i.numero}>
                      <button type="button" className="vf-ayuda-item" onClick={() => setVista(i.numero)}>
                        <span>
                          INC-{i.numero} · {i.titulo}
                        </span>
                        <small>
                          {ESTADO[i.estado]}
                          {i.respuesta ? " · respuesta nueva" : ""}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {vista === "nueva" && (
            <div className="vf-ayuda-cuerpo">
              <div className="segmentos" role="radiogroup" aria-label="Qué quieres">
                {MOTIVOS.map(([id, nombre]) => (
                  <label key={id}>
                    <input type="radio" name="vf-ayuda-motivo" checked={motivo === id} onChange={() => setMotivo(id)} /> {nombre}
                  </label>
                ))}
              </div>
              <label className="campo">
                <span className="campo-etiqueta">Qué pasa</span>
                <textarea rows={5} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Qué estabas haciendo, qué esperabas y qué ha pasado" />
              </label>
              <p className="nota">
                Se adjunta: la página ({ruta}), la versión de la app y {errores.length ? `los ${errores.length} últimos errores (sin datos)` : "ningún error"}. Tu mensaje llega al equipo que mantiene la app, a través de la
                nube de Velella. No escribas contraseñas.
              </p>
              <button type="button" className="boton" disabled={enviando} onClick={crear}>
                Enviar
              </button>
            </div>
          )}

          {typeof vista === "number" && detalle && (
            <div className="vf-ayuda-cuerpo">
              <p>
                <strong>
                  INC-{detalle.numero} · {detalle.titulo}
                </strong>
                <br />
                <small>{ESTADO[detalle.estado]}</small>
              </p>
              <ol className="vf-ayuda-hilo">
                {detalle.mensajes.map((m) => (
                  <li key={m.n} className={`vf-ayuda-msg vf-ayuda-${m.autor}`}>
                    <small>
                      {m.autor === "cliente" ? "Tú" : m.autor === "sistema" ? "Aviso" : m.nombre || "Equipo"} · {hora(m.cuando)}
                    </small>
                    <p>{m.texto}</p>
                  </li>
                ))}
              </ol>
              {detalle.estado === "publicada" && (
                <div className="acciones">
                  <button type="button" className="boton" disabled={enviando} onClick={() => escribir("resuelto")}>
                    Resuelto
                  </button>
                  <button type="button" className="boton boton-secundario" disabled={enviando} onClick={() => escribir("sigue")}>
                    Sigue pasando
                  </button>
                </div>
              )}
              <label className="campo">
                <span className="campo-etiqueta">{detalle.estado === "cerrada" ? "Escribe para reabrirla" : "Responder"}</span>
                <textarea rows={3} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)} />
              </label>
              <button type="button" className="boton boton-secundario" disabled={enviando || !texto.trim()} onClick={() => escribir(detalle.estado === "cerrada" ? "sigue" : "mensaje")}>
                Enviar
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
