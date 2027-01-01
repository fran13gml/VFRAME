"use client";
/**
 * Cuentas en la nube (NUBE-MINIMA.md §8.5): entrar (con el código del segundo factor), aceptar una invitación,
 * poner una contraseña nueva con un enlace, elegir espacio, «Mi cuenta», «Miembros» y el menú de la cuenta.
 */
import {
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  UserPlus,
  ScrollText,
  Users,
  LifeBuoy,
  Server,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  accionAceptarInvitacion,
  accionActivarTotp,
  accionCambiarClave,
  accionCambiarPermiso,
  accionCerrarOtras,
  accionCodigo,
  accionElegirEspacio,
  accionEnlaceClave,
  accionEntrar,
  accionIniciarTotp,
  accionInvitar,
  accionOlvideClave,
  accionAvisosSoporte,
  accionMiembros,
  accionQuitarMiembro,
  accionQuitarTotp,
  accionSalir,
  accionUsarEnlaceClave,
} from "@/app/acciones-cuenta";
import type { Miembro, Permiso } from "@/lib/auth/cuentas";
import { SimboloVelella } from "./marca";

const NOMBRES: Record<Permiso, string> = {
  propietario: "Propietario",
  editor: "Editor",
  lectura: "Solo lectura",
};
const AYUDA: Record<Permiso, string> = {
  propietario: "Todo, también miembros, invitaciones y proteger apps",
  editor: "Cambiar apps, publicar y usar la IA",
  lectura: "Ver las apps sin cambiarlas",
};

/** Lo que el editor sabe de la sesión (para el menú). Null en modo ficheros. */
export interface InfoSesion {
  nombre: string;
  email: string;
  espacio: string;
  permiso: Permiso;
  variosEspacios: boolean;
  /** Incidencias de soporte que piden atención (aviso en el menú). */
  soporte?: number;
}

/** Marco común de las pantallas de entrar. */
function Tarjeta(p: { titulo: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="acceso">
      <main className="acceso-tarjeta">
        <div className="marca-vframe acceso-marca">
          <SimboloVelella tam={26} fondo="claro" /> VELELLA
        </div>
        <h1>{p.titulo}</h1>
        {p.sub && <p className="acceso-sub">{p.sub}</p>}
        {p.children}
      </main>
    </div>
  );
}

function Error_(p: { texto: string | null }) {
  return p.texto ? (
    <p className="acceso-error" role="alert">
      {p.texto}
    </p>
  ) : null;
}

/** Envía un formulario con una acción y su estado de «trabajando». */
function useEnvio() {
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enviar = (fn: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setTrabajando(true);
    setError(null);
    try {
      await fn();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    } finally {
      setTrabajando(false);
    }
  };
  return { trabajando, error, setError, enviar };
}

// ---------------------------------------------------------------- entrar

export function Entrar(p: { paso?: string; conCorreo?: boolean }) {
  const router = useRouter();
  const [olvido, setOlvido] = useState<"no" | "pedir" | "pedido">("no");
  const [paso, setPaso] = useState<"clave" | "codigo">(
    p.paso === "codigo" ? "codigo" : "clave",
  );
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [codigo, setCodigo] = useState("");
  const { trabajando, error, setError, enviar } = useEnvio();
  const dentro = () => {
    router.replace("/");
    router.refresh();
  };
  if (paso === "codigo")
    return (
      <Tarjeta
        titulo="Código de verificación"
        sub="Escribe el código de 6 cifras de tu app de autenticación."
      >
        <form
          className="acceso-form"
          onSubmit={enviar(async () => {
            const r = await accionCodigo(codigo);
            if (!r.ok) return setError(r.mensaje);
            dentro();
          })}
        >
          <label>
            Código
            <input
              className="entrada acceso-codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              autoFocus
              required
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              aria-label="Código de verificación"
            />
          </label>
          <Error_ texto={error} />
          <button
            type="submit"
            className="boton acceso-boton"
            disabled={trabajando}
          >
            {trabajando ? (
              <Loader2 size={15} className="gira" />
            ) : (
              <ShieldCheck size={15} />
            )}{" "}
            Verificar
          </button>
          <button
            type="button"
            className="boton-enlace"
            onClick={() => setPaso("clave")}
          >
            Volver a empezar
          </button>
        </form>
      </Tarjeta>
    );
  if (olvido !== "no")
    return (
      <Tarjeta
        titulo="Contraseña nueva"
        sub="Escribe el email de tu cuenta y te enviaremos un enlace para poner una contraseña nueva."
      >
        {olvido === "pedido" ? (
          <div className="acceso-form">
            <p className="acceso-bien" role="status">
              Si hay una cuenta con ese email, te llegará un enlace en unos
              minutos. Caduca en una hora. Mira también en el correo no deseado.
            </p>
            <button
              type="button"
              className="boton-enlace"
              onClick={() => setOlvido("no")}
            >
              Volver a entrar
            </button>
          </div>
        ) : (
          <form
            className="acceso-form"
            onSubmit={enviar(async () => {
              const r = await accionOlvideClave(email);
              if (!r.ok) return setError(r.mensaje);
              setOlvido("pedido");
            })}
          >
            <label>
              Email
              <input
                className="entrada"
                type="email"
                autoComplete="username"
                autoFocus
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="Email"
              />
            </label>
            <Error_ texto={error} />
            <button
              type="submit"
              className="boton acceso-boton"
              disabled={trabajando}
            >
              {trabajando && <Loader2 size={15} className="gira" />} Enviar
              el enlace
            </button>
            <button
              type="button"
              className="boton-enlace"
              onClick={() => setOlvido("no")}
            >
              Volver a entrar
            </button>
          </form>
        )}
      </Tarjeta>
    );
  return (
    <Tarjeta
      titulo="Entrar"
      sub="Con tu email y tu contraseña. Las cuentas se crean por invitación: si no tienes, pídesela al propietario de tu espacio."
    >
      <form
        className="acceso-form"
        onSubmit={enviar(async () => {
          const r = await accionEntrar(email, clave);
          if (!r.ok) return setError(r.mensaje);
          setClave("");
          if (r.faltaCodigo) setPaso("codigo");
          else dentro();
        })}
      >
        <label>
          Email
          <input
            className="entrada"
            type="email"
            autoComplete="username"
            autoFocus
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email"
          />
        </label>
        <label>
          Contraseña
          <input
            className="entrada"
            type="password"
            autoComplete="current-password"
            required
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            aria-label="Contraseña"
          />
        </label>
        <Error_ texto={error} />
        <button
          type="submit"
          className="boton acceso-boton"
          disabled={trabajando}
        >
          {trabajando && <Loader2 size={15} className="gira" />} Entrar
        </button>
        {p.conCorreo ? (
          <button
            type="button"
            className="boton-enlace"
            onClick={() => {
              setError(null);
              setOlvido("pedir");
            }}
          >
            ¿Has olvidado tu contraseña?
          </button>
        ) : (
          <p className="acceso-nota">
            ¿La has olvidado? Pide al propietario de tu espacio un enlace para
            poner una nueva.
          </p>
        )}
      </form>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------- invitación

export function AceptarInvitacion(p: {
  testigo: string;
  datos:
    | {
        ok: true;
        espacio: string;
        permiso: Permiso;
        invita: string | null;
        yaDentro: string | null;
      }
    | { ok: false; mensaje: string };
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [nombre, setNombre] = useState("");
  const [clave, setClave] = useState("");
  const { trabajando, error, setError, enviar } = useEnvio();
  if (!p.datos.ok)
    return (
      <Tarjeta titulo="Invitación no válida" sub={p.datos.mensaje}>
        <a className="boton-secundario acceso-boton" href="/entrar">
          Ir a entrar
        </a>
      </Tarjeta>
    );
  const d = p.datos;
  const aceptar = enviar(async () => {
    const r = await accionAceptarInvitacion(
      p.testigo,
      d.yaDentro ? {} : { email, nombre, clave },
    );
    if (!r.ok) return setError(r.mensaje);
    router.replace("/");
    router.refresh();
  });
  return (
    <Tarjeta
      titulo={`Te invitan a «${d.espacio}»`}
      sub={
        <>
          {d.invita ? `${d.invita} te invita` : "Te invitan"} con permiso de{" "}
          <strong>{NOMBRES[d.permiso]}</strong>:{" "}
          {AYUDA[d.permiso].toLowerCase()}.
        </>
      }
    >
      <form className="acceso-form" onSubmit={aceptar}>
        {d.yaDentro ? (
          <p className="acceso-nota">
            Has entrado como {d.yaDentro}. El espacio se añade a tu cuenta.
          </p>
        ) : (
          <>
            <label>
              Tu nombre
              <input
                className="entrada"
                autoComplete="name"
                required
                maxLength={80}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                aria-label="Tu nombre"
              />
            </label>
            <label>
              Email
              <input
                className="entrada"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="Email"
              />
            </label>
            <label>
              Contraseña (al menos 10 caracteres)
              <input
                className="entrada"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={clave}
                onChange={(e) => setClave(e.target.value)}
                aria-label="Contraseña"
              />
            </label>
          </>
        )}
        <Error_ texto={error} />
        <button
          type="submit"
          className="boton acceso-boton"
          disabled={trabajando}
        >
          {trabajando ? (
            <Loader2 size={15} className="gira" />
          ) : (
            <Check size={15} />
          )}{" "}
          {d.yaDentro ? "Unirme al espacio" : "Crear mi cuenta"}
        </button>
      </form>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------- contraseña nueva con un enlace

export function Restablecer(p: {
  testigo: string;
  datos:
    | { ok: true; email: string; nombre: string }
    | { ok: false; mensaje: string };
}) {
  const router = useRouter();
  const [clave, setClave] = useState("");
  const [otra, setOtra] = useState("");
  const [hecho, setHecho] = useState(false);
  const { trabajando, error, setError, enviar } = useEnvio();
  if (!p.datos.ok)
    return (
      <Tarjeta titulo="Enlace no válido" sub={p.datos.mensaje}>
        <a className="boton-secundario acceso-boton" href="/entrar">
          Ir a entrar
        </a>
      </Tarjeta>
    );
  if (hecho)
    return (
      <Tarjeta
        titulo="Contraseña puesta"
        sub="Ya puedes entrar con ella. Las sesiones que tuvieras abiertas se han cerrado."
      >
        <button
          type="button"
          className="boton acceso-boton"
          onClick={() => router.replace("/entrar")}
        >
          Entrar
        </button>
      </Tarjeta>
    );
  return (
    <Tarjeta
      titulo="Contraseña nueva"
      sub={`Para ${p.datos.nombre} (${p.datos.email}).`}
    >
      <form
        className="acceso-form"
        onSubmit={enviar(async () => {
          if (clave !== otra)
            return setError("Las dos contraseñas no coinciden");
          const r = await accionUsarEnlaceClave(p.testigo, clave);
          if (!r.ok) return setError(r.mensaje);
          setHecho(true);
        })}
      >
        <label>
          Contraseña nueva (al menos 10 caracteres)
          <input
            className="entrada"
            type="password"
            autoComplete="new-password"
            autoFocus
            required
            minLength={10}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            aria-label="Contraseña nueva"
          />
        </label>
        <label>
          Repítela
          <input
            className="entrada"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            value={otra}
            onChange={(e) => setOtra(e.target.value)}
            aria-label="Repite la contraseña"
          />
        </label>
        <Error_ texto={error} />
        <button
          type="submit"
          className="boton acceso-boton"
          disabled={trabajando}
        >
          {trabajando ? (
            <Loader2 size={15} className="gira" />
          ) : (
            <KeyRound size={15} />
          )}{" "}
          Poner la contraseña
        </button>
      </form>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------- elegir espacio

export function ElegirEspacio(p: {
  nombre: string;
  espacios: { id: string; nombre: string; permiso: Permiso }[];
  actual: string | null;
}) {
  const router = useRouter();
  const { error, setError } = useEnvio();
  const elegir = async (id: string) => {
    const r = await accionElegirEspacio(id);
    if (!r.ok) return setError(r.mensaje);
    router.replace("/");
    router.refresh();
  };
  return (
    <Tarjeta
      titulo="Espacios de trabajo"
      sub={
        p.espacios.length
          ? `Hola, ${p.nombre}. Elige en qué espacio quieres trabajar.`
          : `Hola, ${p.nombre}. Aún no perteneces a ningún espacio: pide una invitación al propietario de uno.`
      }
    >
      <ul className="acceso-espacios">
        {p.espacios.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className={`acceso-espacio ${e.id === p.actual ? "activa" : ""}`}
              onClick={() => void elegir(e.id)}
            >
              <strong>{e.nombre}</strong>
              <span>{NOMBRES[e.permiso]}</span>
            </button>
          </li>
        ))}
      </ul>
      <Error_ texto={error} />
      <BotonSalir />
    </Tarjeta>
  );
}

function BotonSalir(p: { clase?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={p.clase ?? "boton-enlace"}
      onClick={async () => {
        await accionSalir();
        router.replace("/entrar");
        router.refresh();
      }}
    >
      <LogOut size={14} /> Salir
    </button>
  );
}

// ---------------------------------------------------------------- menú de la cuenta

export function MenuCuenta(p: { sesion: InfoSesion | null; oscuro?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) =>
      !caja.current?.contains(e.target as Node) && setAbierto(false);
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);
  if (!p.sesion) return null;
  const s = p.sesion;
  return (
    <div className={`menu-cuenta ${p.oscuro ? "oscuro" : ""}`} ref={caja}>
      <button
        type="button"
        className="menu-cuenta-boton"
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((x) => !x)}
        title={`${s.nombre} · ${s.espacio}`}
      >
        <span className="menu-cuenta-avatar" aria-hidden>
          {s.nombre.slice(0, 1).toUpperCase()}
        </span>
        <span className="menu-cuenta-nombre">{s.espacio}</span>
        {s.soporte ? (
          <span className="menu-cuenta-aviso" data-soporte-pendientes={s.soporte} aria-label={`${s.soporte} incidencias piden atención`}>
            {s.soporte}
          </span>
        ) : null}
        <ChevronDown size={13} aria-hidden />
      </button>
      {abierto && (
        <div className="menu-cuenta-lista" role="menu">
          <div className="menu-cuenta-quien">
            <strong>{s.nombre}</strong>
            <span>{s.email}</span>
            <span>
              {s.espacio} · {NOMBRES[s.permiso]}
            </span>
          </div>
          <a role="menuitem" href="/soporte">
            <LifeBuoy size={14} /> Soporte{s.soporte ? ` (${s.soporte})` : ""}
          </a>
          <a role="menuitem" href="/agentes">
            <Server size={14} /> Agentes
          </a>
          <a role="menuitem" href="/cuenta">
            <KeyRound size={14} /> Mi cuenta
          </a>
          {s.permiso === "propietario" && (
            <>
              <a role="menuitem" href="/miembros">
                <Users size={14} /> Miembros del espacio
              </a>
              <a role="menuitem" href="/registro">
                <ScrollText size={14} /> Registro
              </a>
            </>
          )}
          {s.variosEspacios && (
            <a role="menuitem" href="/espacios">
              <ChevronDown size={14} /> Cambiar de espacio
            </a>
          )}
          <BotonSalir clase="menu-cuenta-salir" />
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- mi cuenta

function Copiable(p: { texto: string; etiqueta: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="acceso-copiable">
      <input
        className="entrada"
        readOnly
        value={p.texto}
        aria-label={p.etiqueta}
        onFocus={(e) => e.target.select()}
      />
      <button
        type="button"
        className="boton-secundario"
        onClick={() => {
          void navigator.clipboard?.writeText(p.texto);
          setCopiado(true);
        }}
      >
        {copiado ? <Check size={14} /> : <Copy size={14} />}{" "}
        {copiado ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function MiCuenta(p: {
  nombre: string;
  email: string;
  totpActivo: boolean;
  espacio: string | null;
  /** null: el correo está apagado en este servidor. */
  avisosSoporte?: boolean | null;
}) {
  const [avisos, setAvisos] = useState(!!p.avisosSoporte);
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const clave = useEnvio();
  const [totp, setTotp] = useState<{ secreto: string; qr: string } | null>(
    null,
  );
  const [codigo, setCodigo] = useState("");
  const [totpActivo, setTotpActivo] = useState(p.totpActivo);
  const [claveQuitar, setClaveQuitar] = useState("");
  const f = useEnvio();
  const sesiones = useEnvio();
  return (
    <div className="acceso acceso-ancho">
      <main className="acceso-tarjeta">
        <p>
          <a className="boton-enlace" href="/">
            ← Volver a las apps
          </a>
        </p>
        <h1>Mi cuenta</h1>
        <p className="acceso-sub">
          {p.nombre} · {p.email}
          {p.espacio ? ` · ${p.espacio}` : ""}
        </p>
        {mensaje && (
          <p className="acceso-bien" role="status">
            {mensaje}
          </p>
        )}

        <section className="acceso-seccion" aria-label="Contraseña">
          <h2>Contraseña</h2>
          <form
            className="acceso-form"
            onSubmit={clave.enviar(async () => {
              const r = await accionCambiarClave(actual, nueva);
              if (!r.ok) return clave.setError(r.mensaje);
              setActual("");
              setNueva("");
              setMensaje(
                "Contraseña cambiada. Se han cerrado tus otras sesiones.",
              );
            })}
          >
            <label>
              Contraseña actual
              <input
                className="entrada"
                type="password"
                autoComplete="current-password"
                required
                value={actual}
                onChange={(e) => setActual(e.target.value)}
                aria-label="Contraseña actual"
              />
            </label>
            <label>
              Contraseña nueva (al menos 10 caracteres)
              <input
                className="entrada"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={nueva}
                onChange={(e) => setNueva(e.target.value)}
                aria-label="Contraseña nueva"
              />
            </label>
            <Error_ texto={clave.error} />
            <button type="submit" className="boton" disabled={clave.trabajando}>
              Cambiar la contraseña
            </button>
          </form>
        </section>

        {p.avisosSoporte !== null && p.avisosSoporte !== undefined && (
          <section className="acceso-seccion" aria-label="Avisos por correo">
            <h2>Avisos por correo</h2>
            <label className="acceso-casilla">
              <input
                type="checkbox"
                checked={avisos}
                onChange={async (e) => {
                  const si = e.target.checked;
                  setAvisos(si);
                  const r = await accionAvisosSoporte(si);
                  if (r.ok)
                    setMensaje(
                      si
                        ? "Recibirás los avisos de soporte por correo."
                        : "Ya no recibirás los avisos de soporte por correo.",
                    );
                }}
                aria-label="Avisos de soporte por correo"
              />{" "}
              Incidencias nuevas y respuestas de los clientes, si puedo
              trabajar el soporte del espacio
            </label>
            <p className="acceso-nota">
              El correo solo dice el número y la app: lo que escribe el cliente
              se lee en el tablero de soporte.
            </p>
          </section>
        )}

        <section className="acceso-seccion" aria-label="Segundo factor">
          <h2>Segundo factor</h2>
          {totpActivo ? (
            <form
              className="acceso-form"
              onSubmit={f.enviar(async () => {
                const r = await accionQuitarTotp(claveQuitar);
                if (!r.ok) return f.setError(r.mensaje);
                setTotpActivo(false);
                setClaveQuitar("");
                setMensaje("Segundo factor quitado.");
              })}
            >
              <p className="acceso-nota">
                <ShieldCheck size={14} /> Activo: al entrar se pide el código de
                tu app.
              </p>
              <label>
                Para quitarlo, tu contraseña
                <input
                  className="entrada"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={claveQuitar}
                  onChange={(e) => setClaveQuitar(e.target.value)}
                  aria-label="Contraseña para quitar el segundo factor"
                />
              </label>
              <Error_ texto={f.error} />
              <button
                type="submit"
                className="boton-secundario"
                disabled={f.trabajando}
              >
                Quitar el segundo factor
              </button>
            </form>
          ) : totp ? (
            <form
              className="acceso-form"
              onSubmit={f.enviar(async () => {
                const r = await accionActivarTotp(codigo);
                if (!r.ok) return f.setError(r.mensaje);
                setTotpActivo(true);
                setTotp(null);
                setCodigo("");
                setMensaje("Segundo factor activado.");
              })}
            >
              <p className="acceso-nota">
                Escanea el código con tu app (Google Authenticator, Microsoft
                Authenticator, 1Password…) o escribe la clave a mano.
              </p>
              <div
                className="acceso-qr"
                aria-label="Código QR del segundo factor"
                role="img"
                dangerouslySetInnerHTML={{ __html: totp.qr }}
              />
              <Copiable
                texto={totp.secreto}
                etiqueta="Clave del segundo factor"
              />
              <label>
                Código que te da la app
                <input
                  className="entrada acceso-codigo"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  required
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  aria-label="Código de la app"
                />
              </label>
              <Error_ texto={f.error} />
              <button type="submit" className="boton" disabled={f.trabajando}>
                Activar
              </button>
            </form>
          ) : (
            <div className="acceso-form">
              <p className="acceso-nota">
                Opcional: además de la contraseña, al entrar se pide un código
                de 6 cifras de una app del móvil.
              </p>
              <Error_ texto={f.error} />
              <button
                type="button"
                className="boton-secundario"
                onClick={async () => {
                  const r = await accionIniciarTotp();
                  if (!r.ok) return f.setError(r.mensaje);
                  setTotp({ secreto: r.secreto, qr: r.qr });
                }}
              >
                <ShieldCheck size={14} /> Activar el segundo factor
              </button>
            </div>
          )}
        </section>

        <section className="acceso-seccion" aria-label="Sesiones">
          <h2>Sesiones</h2>
          <p className="acceso-nota">
            Si entraste en otro ordenador y no saliste, ciérralas desde aquí.
          </p>
          <Error_ texto={sesiones.error} />
          <button
            type="button"
            className="boton-secundario"
            onClick={async () => {
              const r = await accionCerrarOtras();
              setMensaje(
                r.ok
                  ? r.cerradas
                    ? `Cerradas ${r.cerradas} sesiones.`
                    : "No tenías otras sesiones abiertas."
                  : null,
              );
            }}
          >
            <LogOut size={14} /> Cerrar las demás sesiones
          </button>
        </section>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- miembros del espacio

export function Miembros(p: { espacio: string; conCorreo?: boolean }) {
  const [emailInv, setEmailInv] = useState("");
  const [datos, setDatos] = useState<{
    miembros: Miembro[];
    yo: string;
  } | null>(null);
  const [permiso, setPermiso] = useState<Permiso>("editor");
  const [nota, setNota] = useState("");
  const [enlace, setEnlace] = useState<{ texto: string; para: string } | null>(
    null,
  );
  const { error, setError } = useEnvio();
  const recargar = () =>
    void accionMiembros().then(setDatos, (e: unknown) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
  useEffect(recargar, [setError]);
  const hacer = async (
    fn: () => Promise<{ ok: boolean; mensaje?: string }>,
  ) => {
    setError(null);
    const r = await fn();
    if (!r.ok) setError(r.mensaje ?? "No se ha podido");
    recargar();
  };
  return (
    <div className="acceso acceso-ancho">
      <main className="acceso-tarjeta">
        <p>
          <a className="boton-enlace" href="/">
            ← Volver a las apps
          </a>
        </p>
        <h1>Miembros de «{p.espacio}»</h1>
        <p className="acceso-sub">
          Las cuentas se crean por invitación. Solo el propietario ve esta
          pantalla.
        </p>

        <section className="acceso-seccion" aria-label="Invitar">
          <h2>
            <UserPlus size={16} /> Invitar a alguien
          </h2>
          <form
            className="acceso-fila"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await accionInvitar(permiso, nota, emailInv);
              if (!r.ok) return setError(r.mensaje);
              setEnlace({
                texto: r.enlace,
                para: `${r.enviada ? `Invitación enviada a ${emailInv.trim()}` : "Invitación"} (${NOMBRES[permiso].toLowerCase()}, caduca en ${r.dias} días, un solo uso)`,
              });
              setNota("");
              setEmailInv("");
            }}
          >
            <label>
              Permiso
              <select
                className="entrada"
                value={permiso}
                onChange={(e) => setPermiso(e.target.value as Permiso)}
                aria-label="Permiso de la invitación"
              >
                {(["lectura", "editor", "propietario"] as Permiso[]).map(
                  (x) => (
                    <option key={x} value={x}>
                      {NOMBRES[x]}
                    </option>
                  ),
                )}
              </select>
            </label>
            {p.conCorreo && (
              <label className="crece">
                Email (se la enviamos)
                <input
                  className="entrada"
                  type="email"
                  maxLength={200}
                  value={emailInv}
                  onChange={(e) => setEmailInv(e.target.value)}
                  placeholder="marta@empresa.es"
                  aria-label="Email de la invitación"
                />
              </label>
            )}
            <label className="crece">
              Para quién (nota, opcional)
              <input
                className="entrada"
                maxLength={200}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="p. ej. Marta, de calidad"
                aria-label="Nota de la invitación"
              />
            </label>
            <button type="submit" className="boton">
              {p.conCorreo && emailInv.trim()
                ? "Enviar la invitación"
                : "Crear enlace de invitación"}
            </button>
          </form>
          <p className="acceso-nota">{AYUDA[permiso]}.</p>
        </section>

        {enlace && (
          <section
            className="acceso-seccion acceso-enlace"
            aria-label="Enlace creado"
          >
            <h2>{enlace.para}</h2>
            <p className="acceso-nota">
              Envíaselo por el canal que uséis (correo, chat). Quien lo tenga
              puede usarlo: no lo publiques.
            </p>
            <Copiable texto={enlace.texto} etiqueta="Enlace para enviar" />
          </section>
        )}

        <Error_ texto={error} />

        <section className="acceso-seccion" aria-label="Miembros">
          <h2>
            <Users size={16} /> Miembros
          </h2>
          {!datos ? (
            <p className="acceso-nota">Cargando…</p>
          ) : (
            <table className="tabla-diario acceso-tabla">
              <thead>
                <tr>
                  <th>Persona</th>
                  <th>Permiso</th>
                  <th>Segundo factor</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {datos.miembros.map((m) => (
                  <tr key={m.cuenta} data-miembro={m.email}>
                    <td>
                      <strong>{m.nombre}</strong>
                      {m.cuenta === datos.yo ? " (tú)" : ""}
                      <br />
                      <span className="acceso-nota">{m.email}</span>
                    </td>
                    <td>
                      <select
                        className="entrada"
                        value={m.permiso}
                        aria-label={`Permiso de ${m.nombre}`}
                        onChange={(e) =>
                          void hacer(() =>
                            accionCambiarPermiso(
                              m.cuenta,
                              e.target.value as Permiso,
                            ),
                          )
                        }
                      >
                        {(
                          ["lectura", "editor", "propietario"] as Permiso[]
                        ).map((x) => (
                          <option key={x} value={x}>
                            {NOMBRES[x]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{m.totpActivo ? "Sí" : "No"}</td>
                    <td>
                      <div className="acceso-acciones">
                        <button
                          type="button"
                          className="boton-secundario boton-chico"
                          onClick={async () => {
                            const r = await accionEnlaceClave(m.cuenta);
                            if (!r.ok) return setError(r.mensaje);
                            setEnlace({
                              texto: r.enlace,
                              para: `Enlace para que ${m.nombre} ponga una contraseña nueva (caduca en ${r.minutos} minutos)`,
                            });
                          }}
                        >
                          <KeyRound size={13} /> Enlace de contraseña
                        </button>
                        {m.cuenta !== datos.yo && (
                          <button
                            type="button"
                            className="boton-secundario boton-chico"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `¿Quitar a ${m.nombre} del espacio? Deja de tener acceso al momento; lo que hizo se queda con su nombre.`,
                                )
                              )
                                void hacer(() => accionQuitarMiembro(m.cuenta));
                            }}
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
