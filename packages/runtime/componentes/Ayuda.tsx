"use client";
/**
 * Botón «Ayuda»:
 *  · «Guía» (D2): la ayuda de la página en la que está el usuario y las guías de su rol (solo lo revisado).
 *  · «Mis consultas» (E4, NUBE-MINIMA.md §10): cuenta qué le pasa y sigue la conversación con el equipo que mantiene
 *    la app; solo si el soporte está encendido en este servidor.
 * Aparece si hay alguna de las dos. Todo va por /api/ayuda (este servidor); el navegador no habla con la nube.
 */
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { trozosNegrita, type BloqueDoc } from "@velneo-builder/modelo";
import { erroresNavegador, escucharErroresNavegador } from "@/lib/errores-navegador";

interface Guia {
  pagina: { titulo: string; bloques: BloqueDoc[] } | null;
  guias: { id: string; titulo: string; resumen: string | null; pasos: { texto: string; pagina: { titulo: string; ruta: string | null } | null; captura: string | null }[] }[];
  /** ¿Hay impresor (PDF en el servidor)? Sin él, la guía completa se imprime desde el navegador. */
  pdf?: boolean;
}

/** Captura de la app (recursos/capturas/, con datos de muestra). */
const urlCaptura = (r: string) => `/api/recurso/${r.split("/").map(encodeURIComponent).join("/")}`;

/** Una línea con sus **negritas** (sin HTML). */
function Linea(p: { texto: string }) {
  return (
    <>
      {trozosNegrita(p.texto).map((t, i) => (t.negrita ? <strong key={i}>{t.texto}</strong> : <span key={i}>{t.texto}</span>))}
    </>
  );
}

function Bloques(p: { bloques: BloqueDoc[] }) {
  return (
    <>
      {p.bloques.map((b, i) =>
        b.tipo === "parrafo" ? (
          <p key={i}>
            <Linea texto={b.texto} />
          </p>
        ) : b.tipo === "subtitulo" ? (
          <h4 key={i}>{b.texto}</h4>
        ) : b.tipo === "imagen" ? (
          <img key={i} className="vf-ayuda-captura" src={urlCaptura(b.recurso)} alt={b.alt} loading="lazy" />
        ) : b.tipo === "lista" ? (
          <ul key={i}>
            {b.items.map((x, j) => (
              <li key={j}>
                <Linea texto={x} />
              </li>
            ))}
          </ul>
        ) : null,
      )}
    </>
  );
}

function VerGuia(p: { guia: Guia; cerrar: () => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <div className="vf-ayuda-cuerpo vf-ayuda-guia">
      {p.guia.pagina && (
        <section aria-label="Ayuda de esta página">
          <h3>{p.guia.pagina.titulo}</h3>
          <Bloques bloques={p.guia.pagina.bloques} />
        </section>
      )}
      {p.guia.guias.length > 0 && (
        <section aria-label="Cómo hacer las tareas">
          <h3>Cómo hacer…</h3>
          <ul className="vf-ayuda-lista">
            {p.guia.guias.map((g) => (
              <li key={g.id}>
                <button type="button" className="vf-ayuda-item" aria-expanded={abierta === g.id} onClick={() => setAbierta(abierta === g.id ? null : g.id)}>
                  <span>{g.titulo}</span>
                  {g.resumen && <small>{g.resumen}</small>}
                </button>
                {abierta === g.id && (
                  <ol className="vf-ayuda-pasos">
                    {g.pasos.map((x, i) => (
                      <li key={i}>
                        <Linea texto={x.texto} />
                        {x.pagina &&
                          (x.pagina.ruta ? (
                            <>
                              {" "}
                              <Link href={x.pagina.ruta} onClick={p.cerrar}>
                                (ir a {x.pagina.titulo})
                              </Link>
                            </>
                          ) : (
                            <small> (en {x.pagina.titulo})</small>
                          ))}
                        {x.captura && <img className="vf-ayuda-captura" src={urlCaptura(x.captura)} alt={`Paso ${i + 1}`} loading="lazy" />}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="vf-ayuda-completa">
        <a href="/vf-guia" target="_blank" rel="noopener">
          Ver la guía completa
        </a>
        {p.guia.pdf && (
          <>
            {" · "}
            <a href="/api/vf-guia?formato=pdf&descargar=1">Descargar la guía en PDF</a>
          </>
        )}
      </p>
    </div>
  );
}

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
  const [guia, setGuia] = useState<Guia | null>(null);
  const [pestana, setPestana] = useState<"guia" | "consultas">("guia");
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
    fetch(`/api/ayuda?ruta=${encodeURIComponent(ruta)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { activo?: boolean; guia?: Guia | null }) => {
        setActivo(!!d.activo);
        setGuia(d.guia ?? null);
      })
      .catch(() => {
        setActivo(false);
        setGuia(null);
      });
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
    if (!abierto || !activo || (guia && pestana === "guia")) return;
    setError("");
    if (vista === "lista") void cargarLista();
    else if (typeof vista === "number") void cargarDetalle(vista);
  }, [abierto, activo, guia, pestana, vista, cargarLista, cargarDetalle]);

  if (!activo && !guia) return null;
  const enGuia = !!guia && (pestana === "guia" || !activo);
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
            {!enGuia && vista !== "lista" ? (
              <button type="button" className="enlace" onClick={() => (setVista("lista"), setDetalle(null), setTexto(""))}>
                ← Mis consultas
              </button>
            ) : guia && activo ? (
              <div className="segmentos" role="tablist" aria-label="Ayuda">
                <button type="button" role="tab" aria-selected={pestana === "guia"} className={pestana === "guia" ? "activo" : ""} onClick={() => setPestana("guia")}>
                  Guía
                </button>
                <button type="button" role="tab" aria-selected={pestana === "consultas"} className={pestana === "consultas" ? "activo" : ""} onClick={() => setPestana("consultas")}>
                  Mis consultas
                </button>
              </div>
            ) : (
              <strong>{guia ? "Guía" : "Ayuda"}</strong>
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

          {enGuia && <VerGuia guia={guia!} cerrar={() => setAbierto(false)} />}

          {!enGuia && vista === "lista" && (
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

          {!enGuia && vista === "nueva" && (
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

          {!enGuia && typeof vista === "number" && detalle && (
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
