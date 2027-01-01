"use client";
/**
 * Propuestas de cambio (EQUIPO-Y-NEGOCIO.md §10, E3a): la franja del modo propuesta, el diálogo para crear una y la
 * vista «Propuestas de cambio» con la revisión visual (resumen, propiedades, eventos, Salud, antes y después en la
 * vista previa) y la fusión con elección de choques.
 */
import { accionIncidenciasDePropuesta, accionPedirRevision } from "@/app/acciones-soporte";
import {
  ArrowLeft,
  Check,
  Eye,
  GitMerge,
  GitPullRequest,
  Lock,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  declaradoDeApp,
  eventosCambiados,
  ficheroDe,
  fusionarPropuesta,
  nombreDocumento,
  propiedadesCambiadas,
  resumirCambios,
  saludApp,
  textoRuta,
  validarEstructura,
  type AppJson,
  type Elecciones,
  type Propuesta,
} from "@velneo-builder/modelo";
import { enviarBorrador } from "@/app/acciones";
import {
  accionCrearPropuesta,
  accionDescartarPropuesta,
  accionFusionarPropuesta,
  accionLeerPropuesta,
  accionListarPropuestas,
  accionProtegerApp,
  type ResumenPropuesta,
} from "@/app/acciones-propuestas";
import { validar } from "@/lib/validar";
import { useEditor } from "./estado";

type Crudo = Record<string, unknown>;

/**
 * Los diálogos se pintan al final del documento, fuera de la barra superior: si no, heredan sus colores y sus reglas
 * (texto claro sobre fondo blanco).
 */
function EnCapa(p: { children: ReactNode }) {
  return typeof document === "undefined"
    ? null
    : createPortal(p.children, document.body);
}

/** Abrir el editor en una propuesta (o en la app principal). Recarga entera: cambia lo que se edita. */
export function irA(appId: string, propuesta: string | null) {
  window.location.href = `/app/${encodeURIComponent(appId)}${propuesta ? `?propuesta=${encodeURIComponent(propuesta)}` : ""}`;
}

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", {
    dateStyle: "short",
    timeStyle: "short",
  });
const corto = (v: unknown) => {
  if (v === undefined) return "—";
  const t = typeof v === "string" ? v : JSON.stringify(v);
  return t.length > 90 ? `${t.slice(0, 87)}…` : t;
};

// ---------------------------------------------------------------- franja del modo propuesta

export function FranjaPropuesta() {
  const ed = useEditor();
  if (ed.propuesta)
    return (
      <div
        className="banda-propuesta"
        role="status"
        data-modo-propuesta={ed.propuesta.id}
      >
        <GitPullRequest size={14} aria-hidden />
        <span>
          Estás en la propuesta <strong>«{ed.propuesta.titulo}»</strong> de{" "}
          {ed.propuesta.autor}. Guardar la cambia a ella; la app no cambia hasta
          fusionarla.
        </span>
        <button
          type="button"
          className="boton-secundario boton-pequeno"
          onClick={() => ed.setCentro("propuestas")}
        >
          <Eye size={13} /> Revisar
        </button>
        <IncidenciasDePropuesta appId={ed.appId} propuesta={ed.propuesta.id} />
        <button
          type="button"
          className="boton-secundario boton-pequeno"
          disabled={ed.cambios > 0}
          title={
            ed.cambios > 0
              ? "Guarda antes"
              : "Seguir en la app principal (la propuesta queda abierta)"
          }
          onClick={() => irA(ed.appId, null)}
        >
          <ArrowLeft size={13} /> Volver a la app
        </button>
      </div>
    );
  if (ed.proteger)
    return (
      <div className="banda-propuesta protegida" role="status">
        <Lock size={14} aria-hidden />
        <span>
          App protegida: los cambios van en una propuesta de cambio (al guardar
          se te pide un título).
        </span>
      </div>
    );
  return null;
}

/**
 * Soporte (E4): las incidencias que resuelve esta propuesta y «Pedir revisión» (pasan a En revisión en el tablero).
 * Fuera de la nube no hay ninguna y no se pinta nada.
 */
function IncidenciasDePropuesta(p: { appId: string; propuesta: string }) {
  const [lista, setLista] = useState<{ numero: number; estado: string }[]>([]);
  const [hecho, setHecho] = useState(false);
  const cargar = useCallback(
    () => accionIncidenciasDePropuesta(p.appId, p.propuesta).then(setLista).catch(() => setLista([])),
    [p.appId, p.propuesta],
  );
  useEffect(() => {
    void cargar();
  }, [cargar]);
  if (!lista.length) return null;
  const pendiente = lista.some((i) => i.estado === "nueva" || i.estado === "analisis" || i.estado === "curso");
  return (
    <span className="propuesta-incidencias" data-incidencias-propuesta={lista.map((i) => i.numero).join(",")}>
      {lista.map((i) => (
        <a key={i.numero} className="chip" href="/soporte">
          INC-{i.numero}
        </a>
      ))}
      {pendiente && !hecho && (
        <button
          type="button"
          className="boton-secundario boton-pequeno"
          onClick={async () => {
            const r = await accionPedirRevision(p.appId, p.propuesta);
            if (r.ok) setHecho(true);
            void cargar();
          }}
        >
          Pedir revisión
        </button>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- nueva propuesta

/** Diálogo para crear una propuesta. `conCambios`: nace con los cambios sin guardar del editor. */
export function DialogoNuevaPropuesta(p: {
  conCambios?: boolean;
  alCerrar: () => void;
}) {
  const ed = useEditor();
  const [titulo, setTitulo] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [mal, setMal] = useState<string | null>(null);
  const crear = async () => {
    setEnviando(true);
    const r = p.conCambios
      ? await accionCrearPropuesta(
          ed.appId,
          titulo,
          nota,
          ed.app.app as unknown as Crudo,
          ed.app.paginas as unknown as Crudo[],
        )
      : await accionCrearPropuesta(ed.appId, titulo, nota);
    setEnviando(false);
    if (!r.ok) return setMal(r.mensaje);
    if (p.conCambios) ed.marcarGuardado(); // ya están en la propuesta: no preguntar al salir
    irA(ed.appId, r.propuesta.id);
  };
  return (
    <EnCapa>
      <div
        className="ventana-fondo"
        onMouseDown={(e) => e.target === e.currentTarget && p.alCerrar()}
      >
        <form
          className="ventana pc-dialogo"
          role="dialog"
          aria-label="Nueva propuesta de cambio"
          onSubmit={(e) => {
            e.preventDefault();
            void crear();
          }}
        >
          <div className="ventana-cabecera">
            <GitPullRequest size={16} aria-hidden />
            <strong>
              {p.conCambios
                ? "Guardar en una propuesta"
                : "Nueva propuesta de cambio"}
            </strong>
            <button
              type="button"
              className="boton-icono"
              aria-label="Cerrar"
              onClick={p.alCerrar}
            >
              <X size={16} />
            </button>
          </div>
          <div className="pc-dialogo-cuerpo">
            <p className="prop-ayuda">
              {p.conCambios
                ? "Esta app está protegida: tus cambios se guardan en una propuesta, se revisan y se fusionan en la app."
                : "Un borrador propio: lo que cambies se guarda en la propuesta, sin tocar la app, hasta que se revise y se fusione."}
            </p>
            <label>
              Título
              <input
                className="entrada"
                autoFocus
                required
                maxLength={120}
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Qué cambia, p. ej. «Filtro por familia en Entregas»"
                aria-label="Título de la propuesta"
              />
            </label>
            <label>
              Nota (opcional)
              <textarea
                className="entrada"
                rows={3}
                maxLength={2000}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Para qué es, qué petición del cliente atiende…"
                aria-label="Nota de la propuesta"
              />
            </label>
            {mal && (
              <p className="tarjeta-ia-mal" role="alert">
                {mal}
              </p>
            )}
          </div>
          <div className="pc-dialogo-pie">
            <button
              type="button"
              className="boton boton-secundario"
              onClick={p.alCerrar}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="boton"
              disabled={enviando || !titulo.trim()}
            >
              <Plus size={14} />{" "}
              {p.conCambios
                ? "Guardar en la propuesta"
                : "Crear y trabajar en ella"}
            </button>
          </div>
        </form>
      </div>
    </EnCapa>
  );
}

// ---------------------------------------------------------------- otra persona guardó a la vez

/**
 * Al guardar, otra persona había guardado lo mismo (NUBE-MINIMA.md §7.4). No se ha pisado nada. Lo tuyo puede ir a
 * una propuesta (con la base de cuando empezaste, para que la fusión respete lo suyo) o descartarse.
 */
export function DialogoConflicto(p: {
  conflicto: { docs: string[]; autores: Record<string, string | null> };
  alCerrar: () => void;
}) {
  const ed = useEditor();
  const [titulo, setTitulo] = useState(
    `Mis cambios del ${new Date().toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}`,
  );
  const [trabajando, setTrabajando] = useState(false);
  const [mal, setMal] = useState<string | null>(null);
  const nombre = (doc: string) =>
    nombreDocumento(
      doc,
      (id) => ed.app.paginas.find((x) => x.id === id)?.titulo ?? id,
    );
  const quienes = [
    ...new Set(
      Object.values(p.conflicto.autores).filter((x): x is string => !!x),
    ),
  ];
  const comoPropuesta = async () => {
    setTrabajando(true);
    const r = await accionCrearPropuesta(
      ed.appId,
      titulo,
      `Guardado aparte: ${quienes.join(", ") || "otra persona"} guardó a la vez ${p.conflicto.docs.map(nombre).join(", ")}.`,
      ed.app.app as unknown as Crudo,
      ed.app.paginas as unknown as Crudo[],
      {
        app: ed.base.app as unknown as Crudo,
        paginas: ed.base.paginas as unknown as Crudo[],
      },
    );
    setTrabajando(false);
    if (!r.ok) return setMal(r.mensaje);
    ed.marcarGuardado();
    irA(ed.appId, r.propuesta.id);
  };
  const descartar = () => {
    if (
      !window.confirm(
        "¿Descartar tus cambios sin guardar y cargar la app como está ahora?",
      )
    )
      return;
    ed.marcarGuardado();
    irA(ed.appId, null);
  };
  return (
    <EnCapa>
      <div className="ventana-fondo">
        <div
          className="ventana pc-dialogo"
          role="alertdialog"
          aria-label="Otra persona ha guardado a la vez"
        >
          <div className="ventana-cabecera">
            <GitMerge size={16} aria-hidden />
            <strong>Otra persona ha guardado a la vez</strong>
            <button
              type="button"
              className="boton-icono"
              aria-label="Cerrar"
              onClick={p.alCerrar}
            >
              <X size={16} />
            </button>
          </div>
          <div className="pc-dialogo-cuerpo">
            <p>
              {quienes.length ? (
                <strong>{quienes.join(", ")}</strong>
              ) : (
                "Alguien"
              )}{" "}
              ha guardado {p.conflicto.docs.map(nombre).join(", ")} mientras lo
              editabas. No se ha pisado nada: lo suyo está guardado y lo tuyo
              sigue aquí, sin guardar.
            </p>
            <p className="prop-ayuda">
              Lo más seguro: guarda lo tuyo como propuesta. Se juntará con lo
              suyo propiedad a propiedad y solo tendrás que elegir donde los dos
              cambiasteis lo mismo.
            </p>
            <label>
              Título de la propuesta
              <input
                className="entrada"
                value={titulo}
                maxLength={120}
                onChange={(e) => setTitulo(e.target.value)}
                aria-label="Título de la propuesta"
              />
            </label>
            {mal && (
              <p className="tarjeta-ia-mal" role="alert">
                {mal}
              </p>
            )}
          </div>
          <div className="pc-dialogo-pie">
            <button
              type="button"
              className="boton boton-secundario"
              onClick={descartar}
            >
              Descartar lo mío y cargar lo suyo
            </button>
            <button
              type="button"
              className="boton"
              disabled={trabajando || !titulo.trim()}
              onClick={() => void comoPropuesta()}
            >
              <GitPullRequest size={14} /> Guardar lo mío como propuesta
            </button>
          </div>
        </div>
      </div>
    </EnCapa>
  );
}

// ---------------------------------------------------------------- vista «Propuestas de cambio»

export function VistaPropuestas() {
  const ed = useEditor();
  const [lista, setLista] = useState<Awaited<
    ReturnType<typeof accionListarPropuestas>
  > | null>(null);
  const [elegida, setElegida] = useState<string | null>(
    ed.propuesta?.id ?? null,
  );
  const [nueva, setNueva] = useState(false);
  const [verCerradas, setVerCerradas] = useState(false);
  const recargar = () => void accionListarPropuestas(ed.appId).then(setLista);
  useEffect(recargar, [ed.appId, ed.guardados]);
  if (!lista)
    return (
      <div className="vista-propuestas prop-ayuda">
        Cargando las propuestas…
      </div>
    );
  const visibles = lista.propuestas.filter(
    (p) => verCerradas || p.estado === "abierta",
  );
  const proteger = async (v: boolean) => {
    const r = await accionProtegerApp(ed.appId, v);
    if (!r.ok) return ed.avisar({ tipo: "error", texto: r.mensaje });
    window.location.reload(); // el editor tiene que saberlo al guardar
  };
  return (
    <div className="vista-propuestas">
      <header className="vista-cabecera pc-cabecera">
        <p className="prop-ayuda">
          Cada propuesta es un borrador propio de la app: se trabaja en ella sin
          tocar la app y, al revisarla, se fusiona propiedad a propiedad (no por
          texto). Viajan con git (<code>.vframe/propuestas</code>). Producción
          solo cambia al publicar.
        </p>
        <div className="pc-acciones">
          <button
            type="button"
            className="boton"
            disabled={ed.cambios > 0}
            title={ed.cambios > 0 ? "Guarda antes" : undefined}
            onClick={() => setNueva(true)}
          >
            <Plus size={14} /> Nueva propuesta
          </button>
          <label
            className="diario-check"
            title="Con la app protegida, la app principal solo cambia al fusionar una propuesta"
          >
            <input
              type="checkbox"
              checked={lista.proteger}
              disabled={ed.cambios > 0}
              onChange={(e) => void proteger(e.target.checked)}
            />{" "}
            Proteger la app
          </label>
          <label className="diario-check">
            <input
              type="checkbox"
              checked={verCerradas}
              onChange={(e) => setVerCerradas(e.target.checked)}
            />{" "}
            Ver fusionadas y descartadas
          </label>
        </div>
      </header>
      <div className="pc-cuerpo">
        <ul className="pc-lista" aria-label="Propuestas">
          {visibles.length === 0 && (
            <li className="prop-ayuda">
              No hay propuestas {verCerradas ? "" : "abiertas"}.
            </li>
          )}
          {visibles.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={`pc-item ${elegida === p.id ? "activa" : ""} estado-${p.estado}`}
                aria-pressed={elegida === p.id}
                onClick={() => setElegida(p.id)}
                data-propuesta={p.id}
              >
                <strong>{p.titulo}</strong>
                <span>
                  {p.autor}
                  {p.autor === lista.yo ? " (tú)" : ""} · {fecha(p.actualizada)}{" "}
                  · {p.docs.length} documento{p.docs.length === 1 ? "" : "s"}
                </span>
                {p.estado !== "abierta" && (
                  <span className="chip">
                    {p.estado === "fusionada"
                      ? `fusionada por ${p.aprobadaPor ?? "?"}`
                      : "descartada"}
                  </span>
                )}
                {ed.propuesta?.id === p.id && (
                  <span className="chip chip-ia">en ella ahora</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {elegida ? (
          <Revision
            key={`${elegida}|${ed.guardados}`}
            id={elegida}
            resumen={lista.propuestas.find((x) => x.id === elegida)}
            alCambiar={recargar}
          />
        ) : (
          <p className="prop-ayuda pc-vacio">
            Elige una propuesta para revisarla.
          </p>
        )}
      </div>
      {nueva && <DialogoNuevaPropuesta alCerrar={() => setNueva(false)} />}
    </div>
  );
}

/** Lo que la propuesta cambia en la app ahora (con las elecciones de choques), para revisar. */
function useRevision(
  principal: AppJson | null,
  p: Propuesta | null,
  elecciones: Elecciones,
) {
  const ed = useEditor();
  return useMemo(() => {
    if (!principal || !p) return null;
    // Mientras no se elige, se enseña lo que quiere la propuesta (fusionar exige elegir cada choque).
    const porDefecto = Object.fromEntries(
      fusionarPropuesta(principal, p).choques.map((c) => [
        c.clave,
        "propuesta" as const,
      ]),
    );
    const f = fusionarPropuesta(principal, p, { ...porDefecto, ...elecciones });
    const nota = (a: AppJson) => {
      const r = validarEstructura(
        a.app,
        a.paginas.map((x) => ({ fichero: ficheroDe(x), datos: x })),
      );
      if (!r.cargada)
        return {
          nota: null as number | null,
          problemas: r.problemas.map((x) => `${x.donde}: ${x.mensaje}`),
          cargada: null,
        };
      const ps = validar(r.cargada, ed.esquema);
      return {
        nota: saludApp(ps).nota,
        problemas: ps
          .filter((x) => x.nivel === "error")
          .map((x) => `${x.donde}: ${x.mensaje}`),
        cargada: r.cargada,
      };
    };
    const antes = nota(principal);
    const despues = nota(f.app);
    const tareas = (a: typeof antes) =>
      a.cargada ? declaradoDeApp(a.cargada.app) : { procesos: [], cambios: [] };
    const ta = tareas(antes);
    const td = tareas(despues);
    return {
      fusion: f,
      resumen: resumirCambios(principal, f.app),
      salud: {
        antes: antes.nota,
        despues: despues.nota,
        entran: despues.problemas.filter((x) => !antes.problemas.includes(x)),
        salen: antes.problemas.filter((x) => !despues.problemas.includes(x)),
      },
      tareasNuevas:
        td.procesos.length +
        td.cambios.length -
        (ta.procesos.length + ta.cambios.length),
      paginas: f.cambiados
        .filter((d) => d.startsWith("pagina:"))
        .map((doc) => {
          const id = doc.slice(7);
          const a = (principal.paginas.find((x) => String(x.id) === id) ??
            null) as Crudo | null;
          const d = (f.app.paginas.find((x) => String(x.id) === id) ??
            null) as Crudo | null;
          return {
            doc,
            id,
            titulo: String((d ?? a)?.titulo ?? id),
            antes: a,
            despues: d,
            props: propiedadesCambiadas(a, d),
            eventos: eventosCambiados(a, d),
          };
        }),
      ajustes: f.cambiados.includes("app"),
    };
  }, [principal, p, elecciones, ed.esquema]);
}

function Revision(p: {
  id: string;
  resumen?: ResumenPropuesta;
  alCambiar: () => void;
}) {
  const ed = useEditor();
  const [datos, setDatos] = useState<
    { propuesta: Propuesta; principal: AppJson } | { error: string } | null
  >(null);
  const [elecciones, setElecciones] = useState<Elecciones>({});
  const [verPagina, setVerPagina] = useState<string | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  useEffect(() => {
    void accionLeerPropuesta(ed.appId, p.id).then((r) =>
      setDatos(
        r.ok
          ? { propuesta: r.propuesta, principal: r.principal }
          : { error: r.mensaje },
      ),
    );
  }, [ed.appId, p.id]);
  const listo = datos && "propuesta" in datos ? datos : null;
  const rev = useRevision(
    listo?.principal ?? null,
    listo?.propuesta ?? null,
    elecciones,
  );
  if (!datos)
    return <div className="pc-revision prop-ayuda">Cargando la propuesta…</div>;
  if (!listo || !rev)
    return (
      <div className="pc-revision tarjeta-ia-mal">
        {"error" in datos ? datos.error : ""}
      </div>
    );
  const { propuesta } = listo;
  const titulo = (id: string) =>
    String(
      listo.principal.paginas.find((x) => String(x.id) === id)?.titulo ??
        propuesta.docs[`pagina:${id}`]?.titulo ??
        id,
    );
  const abierta = propuesta.estado === "abierta";
  const sinElegir = rev.fusion.choques.filter(
    (c) => !(c.clave in elecciones),
  ).length;
  const enEsta = ed.propuesta?.id === propuesta.id;

  const fusionar = async () => {
    setTrabajando(true);
    const r = await accionFusionarPropuesta(
      ed.appId,
      propuesta.id,
      elecciones,
      rev.salud.despues ?? undefined,
    );
    setTrabajando(false);
    if (!r.ok) return ed.avisar({ tipo: "error", texto: r.mensaje });
    ed.marcarGuardado();
    irA(ed.appId, null); // la app principal ha cambiado: se abre de nuevo
  };
  const descartar = async () => {
    if (
      !window.confirm(
        `¿Descartar la propuesta «${propuesta.titulo}»? Queda en la lista de descartadas.`,
      )
    )
      return;
    const r = await accionDescartarPropuesta(ed.appId, propuesta.id);
    if (!r.ok) return ed.avisar({ tipo: "error", texto: r.mensaje });
    if (enEsta) return irA(ed.appId, null);
    p.alCambiar();
  };

  return (
    <section
      className="pc-revision"
      aria-label={`Revisión de la propuesta ${propuesta.titulo}`}
    >
      <header className="pc-revision-cabecera">
        <div>
          <h3>{propuesta.titulo}</h3>
          <p className="prop-ayuda">
            De {propuesta.autor} · creada {fecha(propuesta.creada)} · última vez{" "}
            {fecha(propuesta.actualizada)}
            {propuesta.estado === "fusionada" &&
              ` · fusionada por ${propuesta.aprobadaPor} el ${fecha(propuesta.fusionada!)}`}
            {propuesta.estado === "descartada" &&
              ` · descartada por ${propuesta.descartadaPor ?? "?"}`}
          </p>
          {propuesta.nota && <p className="pc-nota">{propuesta.nota}</p>}
        </div>
        {abierta && (
          <div className="pc-acciones">
            {!enEsta && (
              <button
                type="button"
                className="boton boton-secundario"
                disabled={ed.cambios > 0}
                title={
                  ed.cambios > 0
                    ? "Guarda antes"
                    : "Abrir el editor en esta propuesta"
                }
                onClick={() => irA(ed.appId, propuesta.id)}
              >
                <GitPullRequest size={14} /> Trabajar en ella
              </button>
            )}
            <button
              type="button"
              className="boton boton-secundario"
              onClick={() => void descartar()}
            >
              <Trash2 size={14} /> Descartar
            </button>
            <button
              type="button"
              className="boton"
              disabled={
                trabajando ||
                ed.cambios > 0 ||
                sinElegir > 0 ||
                !rev.fusion.cambiados.length
              }
              title={
                ed.cambios > 0
                  ? "Guarda antes"
                  : sinElegir
                    ? `Elige qué gana en ${sinElegir} choque${sinElegir === 1 ? "" : "s"}`
                    : !rev.fusion.cambiados.length
                      ? "No cambia nada de la app"
                      : "Aprobar y meter los cambios en la app (se puede deshacer desde el diario)"
              }
              onClick={() => void fusionar()}
            >
              <GitMerge size={14} /> Fusionar en la app
            </button>
          </div>
        )}
      </header>

      {rev.fusion.choques.length > 0 && abierta && (
        <section className="pc-bloque pc-choques" aria-label="Choques">
          <h4>
            Choques ({rev.fusion.choques.length}): la app cambió lo mismo
            después de empezar la propuesta
          </h4>
          <p className="prop-ayuda">
            Elige qué gana en cada uno para poder fusionar. Mientras tanto,
            abajo se ve lo de la propuesta.
          </p>
          <ul>
            {rev.fusion.choques.map((c) => (
              <li key={c.clave} data-choque={c.clave}>
                <span className="pc-ruta">
                  {textoRuta(c, propuesta, listo.principal, titulo)}
                </span>
                <div
                  className="pc-opciones"
                  role="radiogroup"
                  aria-label={`Qué gana en ${textoRuta(c, propuesta, listo.principal, titulo)}`}
                >
                  {(["app", "propuesta"] as const).map((lado) => (
                    <label
                      key={lado}
                      className={elecciones[c.clave] === lado ? "elegida" : ""}
                    >
                      <input
                        type="radio"
                        name={c.clave}
                        checked={elecciones[c.clave] === lado}
                        onChange={() =>
                          setElecciones((e) => ({ ...e, [c.clave]: lado }))
                        }
                      />
                      {lado === "app" ? "La app ahora" : "La propuesta"}:{" "}
                      <code>
                        {lado === "app"
                          ? c.app === undefined
                            ? "(quitado)"
                            : corto(c.app)
                          : c.propuesta === undefined
                            ? "(quitado)"
                            : corto(c.propuesta)}
                      </code>
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="pc-bloque" aria-label="Qué cambia">
        <h4>Qué cambia en la app {abierta ? "al fusionar" : ""}</h4>
        {rev.resumen.length === 0 ? (
          <p className="prop-ayuda">
            Nada: la app ya tiene estos cambios o la propuesta está vacía.
          </p>
        ) : (
          <ul className="diario-cambios">
            {rev.resumen.map((c, i) => (
              <li key={i} className={`diario-cambio a-${c.accion}`}>
                {c.texto}
              </li>
            ))}
          </ul>
        )}
        <div className="pc-cifras">
          <span
            className={`diario-salud ${rev.salud.antes !== null && rev.salud.despues !== null && rev.salud.despues < rev.salud.antes ? "baja" : ""}`}
            title="Salud de la app ahora y como quedaría"
          >
            Salud {rev.salud.antes ?? "—"} → {rev.salud.despues ?? "—"}
          </span>
          {rev.tareasNuevas > 0 && (
            <span className="chip">
              {rev.tareasNuevas} tarea{rev.tareasNuevas === 1 ? "" : "s"} nueva
              {rev.tareasNuevas === 1 ? "" : "s"} en Velneo
            </span>
          )}
          {rev.ajustes && (
            <span className="chip">
              Cambia los {nombreDocumento("app").toLowerCase()}
            </span>
          )}
        </div>
        {rev.salud.entran.length > 0 && (
          <details className="pc-problemas" open>
            <summary>Errores que entran ({rev.salud.entran.length})</summary>
            <ul>
              {rev.salud.entran.slice(0, 20).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </details>
        )}
        {rev.salud.salen.length > 0 && (
          <details className="pc-problemas bien">
            <summary>
              Errores que se arreglan ({rev.salud.salen.length})
            </summary>
            <ul>
              {rev.salud.salen.slice(0, 20).map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {rev.paginas.map((pg) => (
        <section
          key={pg.doc}
          className="pc-bloque"
          aria-label={`Página ${pg.titulo}`}
          data-pc-pagina={pg.id}
        >
          <div className="pc-bloque-cabecera">
            <h4>
              Página {pg.titulo}{" "}
              {!pg.antes ? "(nueva)" : !pg.despues ? "(se quita)" : ""}
            </h4>
            {pg.antes && pg.despues && (
              <button
                type="button"
                className="boton boton-secundario boton-chico"
                onClick={() => setVerPagina(verPagina === pg.id ? null : pg.id)}
              >
                <Eye size={13} />{" "}
                {verPagina === pg.id ? "Ocultar" : "Ver antes y después"}
              </button>
            )}
          </div>
          {verPagina === pg.id && (
            <AntesDespues
              pagina={pg.id}
              antes={listo.principal}
              despues={rev.fusion.app}
            />
          )}
          {pg.props.length > 0 && (
            <table className="tabla-diario pc-props">
              <thead>
                <tr>
                  <th>Componente</th>
                  <th>Propiedad</th>
                  <th>Antes</th>
                  <th>Después</th>
                </tr>
              </thead>
              <tbody>
                {pg.props.slice(0, 80).map((x, i) => (
                  <tr key={i}>
                    <td>{x.tipo ? `${x.tipo} ${x.nodo}` : x.nodo}</td>
                    <td>{x.prop}</td>
                    <td className="pc-antes">{corto(x.antes)}</td>
                    <td className="pc-despues">{corto(x.despues)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {pg.eventos.map((ev) => (
            <div key={ev.manejador} className="pc-evento">
              <div className="pc-evento-nombre">
                Evento <strong>{ev.manejador}</strong>{" "}
                {ev.estado === "nuevo"
                  ? "(nuevo)"
                  : ev.estado === "quitado"
                    ? "(se quita)"
                    : ""}
              </div>
              <pre className="pc-lineas">
                {ev.lineas.map((l, i) => (
                  <div key={i} className={`pc-linea ${l.tipo}`}>
                    <span aria-hidden>
                      {l.tipo === "nueva"
                        ? "+"
                        : l.tipo === "quitada"
                          ? "−"
                          : " "}
                    </span>{" "}
                    {l.texto}
                  </div>
                ))}
              </pre>
            </div>
          ))}
        </section>
      ))}
      {!abierta && (
        <p className="prop-ayuda">
          Esta propuesta ya está {propuesta.estado}: lo de arriba es lo que
          cambiaría hoy, solo como consulta.
        </p>
      )}
    </section>
  );
}

/** Una página antes y después, lado a lado, en la vista previa con datos de muestra. */
function AntesDespues(p: { pagina: string; antes: AppJson; despues: AppJson }) {
  const ed = useEditor();
  const [tokens, setTokens] = useState<
    { antes: string; despues: string } | { error: string } | null
  >(null);
  useEffect(() => {
    let vivo = true;
    void Promise.all([
      enviarBorrador(ed.appId, null, p.antes.app, p.antes.paginas),
      enviarBorrador(ed.appId, null, p.despues.app, p.despues.paginas),
    ]).then(([a, d]) => {
      if (!vivo) return;
      setTokens(
        a.ok && d.ok
          ? { antes: a.token, despues: d.token }
          : { error: !a.ok ? a.mensaje : !d.ok ? d.mensaje : "" },
      );
    });
    return () => {
      vivo = false;
    };
  }, [ed.appId, p.antes, p.despues]);
  if (!tokens) return <p className="prop-ayuda">Preparando la vista previa…</p>;
  if ("error" in tokens)
    return <p className="tarjeta-ia-mal">{tokens.error}</p>;
  const rol = (p.despues.app.roles as { id: string }[] | undefined)?.[0]?.id;
  const url = (t: string) =>
    `${ed.runtimeUrl}/vf-diseno/${t}/${encodeURIComponent(p.pagina)}?datos=muestra${rol ? `&rol=${encodeURIComponent(rol)}` : ""}`;
  return (
    <div className="pc-antes-despues">
      <figure>
        <figcaption>Antes (la app ahora)</figcaption>
        <iframe title={`Antes: ${p.pagina}`} src={url(tokens.antes)} />
      </figure>
      <figure>
        <figcaption>
          <Check size={12} aria-hidden /> Después (con la propuesta)
        </figcaption>
        <iframe title={`Después: ${p.pagina}`} src={url(tokens.despues)} />
      </figure>
    </div>
  );
}
