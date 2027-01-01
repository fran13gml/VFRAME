"use client";
import { SimboloVelella } from "./marca";
/**
 * Pantalla de inicio del editor: tus apps (carpeta de trabajo), «Nueva app» y «Añadir una app existente».
 *
 * «Nueva app», en tres pasos:
 *   1. Conexión de DESARROLLO (dirección de la ruta Apirest instancia + clave) y «Probar conexión».
 *   2. Nombre.
 *   3. Crear: carpeta, .env con la clave, esquema de la instancia y página «Inicio» en blanco → se abre el editor.
 */
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, Database, Eye, EyeOff, FileArchive, FileText, FolderInput, Loader2, Plug, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { accionCopiarApp, accionCrearApp, accionProbarConexion } from "@/app/acciones";
import { PasosConexion } from "./conexion";
import { Ventana } from "./ventana";
import { MenuCuenta, type InfoSesion } from "./acceso";
import type { ResultadoConexion, ResumenApp } from "@/lib/apps";

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function hace(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "hace un momento";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function Inicio(p: { apps: ResumenApp[]; carpeta: string; sesion?: InfoSesion | null }) {
  const [nueva, setNueva] = useState(false);
  const [existente, setExistente] = useState(false);
  return (
    <div className="inicio">
      <header className="inicio-cabecera">
        <div className="marca-vframe">
          <SimboloVelella tam={24} fondo="claro" /> VELELLA
        </div>
        {p.sesion ? (
          <MenuCuenta sesion={p.sesion} />
        ) : (
          <span className="prop-ayuda" title="Carpeta de trabajo (variable VFRAME_APPS)">
            Apps en <code>{p.carpeta}</code>
          </span>
        )}
      </header>
      <main className="inicio-cuerpo">
        <div className="inicio-titulo">
          <div>
            <h1>Tus apps</h1>
            <p>{p.sesion ? `Las apps del espacio «${p.sesion.espacio}».` : "Cada app es una carpeta con su definición y su conexión con Velneo. El código de Velella va aparte."}</p>
          </div>
          <div className="inicio-botones">
            {/* Añadir desde una carpeta es del modo ficheros; en la nube, las apps se importan (N1.4). */}
            {!p.sesion && (
              <button type="button" className="boton-secundario" onClick={() => setExistente(true)}>
                <FolderInput size={15} /> Añadir una app existente
              </button>
            )}
            {p.sesion && p.sesion.permiso !== "lectura" && <ImportarZip />}
            {(!p.sesion || p.sesion.permiso !== "lectura") && (
              <button type="button" className="boton" onClick={() => setNueva(true)}>
                <Plus size={15} /> Nueva app
              </button>
            )}
          </div>
        </div>

        {p.apps.length === 0 ? (
          <div className="inicio-vacio">
            <Plug size={28} />
            <h2>Empieza por tu primera app</h2>
            <p>
              Necesitas la dirección de la ruta <strong>Apirest instancia</strong> de tu vServer (p. ej. <code>https://servidor:puerto/fwk_api</code>) y la <strong>API Key</strong> de un perfil de seguridad con acceso a
              lo que quieras usar.
            </p>
            <p>Usa una instancia o copia <strong>de pruebas</strong>: lo que hagas en la vista previa se graba de verdad.</p>
            <button type="button" className="boton" onClick={() => setNueva(true)}>
              <Plus size={15} /> Nueva app
            </button>
          </div>
        ) : (
          <div className="tarjetas-apps">
            {p.apps.map((a) => (
              <a key={a.id} href={`/app/${a.id}`} className="tarjeta-app">
                <div className="tarjeta-app-titulo">
                  <strong>{a.nombre}</strong>
                  {a.activa && <span className="insignia">en la vista previa</span>}
                </div>
                <div className="tarjeta-app-dato">
                  <Database size={13} /> {a.instancia ?? "sin esquema de Velneo"}
                </div>
                <div className="tarjeta-app-dato">
                  <FileText size={13} /> {a.paginas} {a.paginas === 1 ? "página" : "páginas"} · {hace(a.modificada)}
                </div>
                {(!a.conClave || !a.conEsquema) && (
                  <div className="tarjeta-app-aviso">
                    <AlertTriangle size={13} /> {!a.conClave ? (p.sesion ? "Sin conexión de desarrollo" : "Falta el .env con la conexión") : p.sesion ? "Sin esquema de Velneo" : "Falta esquema.lock.json"}
                  </div>
                )}
                <code className="tarjeta-app-id">{a.id}</code>
              </a>
            ))}
          </div>
        )}
      </main>
      {nueva && <NuevaApp carpeta={p.carpeta} alCerrar={() => setNueva(false)} />}
      {existente && <AppExistente alCerrar={() => setExistente(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- nueva app

const PASOS = ["Conexión de desarrollo", "Nombre", "Crear"] as const;

function NuevaApp(p: { carpeta: string; alCerrar: () => void }) {
  const router = useRouter();
  const [paso, setPaso] = useState(0);
  const [url, setUrl] = useState("");
  const [clave, setClave] = useState("");
  const [verClave, setVerClave] = useState(false);
  const [certificadoPropio, setCertificadoPropio] = useState(false);
  const [prueba, setPrueba] = useState<{ r: ResultadoConexion; para: string } | null>(null);
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<{ mensaje: string; detalle?: string } | null>(null);
  const [probando, iniciarPrueba] = useTransition();
  const [creando, iniciarCreacion] = useTransition();

  // La prueba vale solo para los datos con los que se hizo.
  const firma = `${url}|${clave}|${certificadoPropio}`;
  const conectado = prueba?.para === firma && prueba.r.ok ? prueba.r : null;
  const id = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const sep = p.carpeta.includes("\\") ? "\\" : "/";

  const probar = () =>
    iniciarPrueba(async () => {
      setPrueba({ r: await accionProbarConexion({ url, clave, certificadoPropio }), para: firma });
    });
  const crear = () =>
    iniciarCreacion(async () => {
      setError(null);
      const r = await accionCrearApp({ url, clave, certificadoPropio, nombre });
      if (r.ok) router.push(`/app/${r.id}`);
      else setError(r);
    });
  const cerrar = () => {
    if (creando) return;
    if ((url || clave || nombre) && !confirm("¿Cerrar sin crear la app?")) return;
    p.alCerrar();
  };

  const pie = (
    <>
      <span className="pasos-indicador">
        {PASOS.map((t, i) => (
          <span key={t} className={i === paso ? "activo" : i < paso ? "hecho" : ""}>
            {i < paso ? <Check size={11} /> : i + 1} {t}
          </span>
        ))}
      </span>
      {paso > 0 && (
        <button type="button" className="boton-secundario" disabled={creando} onClick={() => setPaso(paso - 1)}>
          <ArrowLeft size={14} /> Atrás
        </button>
      )}
      {paso < 2 ? (
        <button type="button" className="boton" disabled={paso === 0 ? !conectado : !id} onClick={() => setPaso(paso + 1)} title={paso === 0 && !conectado ? "Prueba la conexión primero" : undefined}>
          Siguiente <ArrowRight size={14} />
        </button>
      ) : (
        <button type="button" className="boton" disabled={creando} onClick={crear}>
          {creando ? <Loader2 size={15} className="gira" /> : <Check size={15} />} {creando ? "Creando…" : "Crear app"}
        </button>
      )}
    </>
  );

  return (
    <Ventana titulo="Nueva app" sub={PASOS[paso]} alCerrar={cerrar} pie={pie}>
      {paso === 0 && (
        <div className="formulario-asistente">
          <div className="aviso-desarrollo">
            <AlertTriangle size={16} />
            <div>
              <strong>Conexión de desarrollo.</strong> Es la que usa la vista previa del editor: lo que crees o modifiques al probar se graba de verdad aquí. Usa una instancia o copia de pruebas, no la de tus clientes. La conexión
              de producción se configura al publicar, en el agente.
            </div>
          </div>
          <label className="campo-form">
            <span>Dirección de la ruta «Apirest instancia»</span>
            <input className="entrada entrada-mono" autoFocus spellCheck={false} placeholder="https://servidor:puerto/fwk_api" value={url} onChange={(e) => setUrl(e.target.value)} />
            <small>La ruta de tipo «Apirest instancia» de tu vServer, con su nombre al final.</small>
          </label>
          <label className="campo-form">
            <span>Clave (API Key del perfil de seguridad)</span>
            <span className="entrada-con-boton">
              <input className="entrada entrada-mono" type={verClave ? "text" : "password"} autoComplete="off" spellCheck={false} value={clave} onChange={(e) => setClave(e.target.value)} />
              <button type="button" className="boton-icono" title={verClave ? "Ocultar" : "Ver"} onClick={() => setVerClave(!verClave)}>
                {verClave ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </span>
            <small>Se guarda solo en el .env de la app, en este ordenador. Con este perfil se lee qué tablas y procesos hay.</small>
          </label>
          <label className="casilla">
            <input type="checkbox" checked={certificadoPropio} onChange={(e) => setCertificadoPropio(e.target.checked)} /> Certificado propio del vServer (no comprobarlo; solo para pruebas)
          </label>
          <div>
            <button type="button" className="boton-secundario" disabled={probando || !url || !clave} onClick={probar}>
              {probando ? <Loader2 size={15} className="gira" /> : <Plug size={15} />} Probar conexión
            </button>
          </div>
          {prueba && prueba.para === firma && (prueba.r.ok ? (
            <div className="resultado-conexion ok">
              <CheckCircle2 size={18} />
              <div>
                <strong>Conectado{prueba.r.instancia ? ` a «${prueba.r.instancia}»` : ""}</strong>
                {prueba.r.version && <span className="prop-ayuda"> · versión {prueba.r.version}</span>}
                <div>
                  {cuenta(prueba.r.tablas, "tabla", "tablas")} · {cuenta(prueba.r.procesos, "proceso", "procesos")} · {cuenta(prueba.r.busquedas, "búsqueda", "búsquedas")} que puede usar este perfil
                </div>
              </div>
            </div>
          ) : (
            <div className="resultado-conexion error">
              <AlertTriangle size={18} />
              <div>
                <strong>{prueba.r.mensaje}</strong>
                {!prueba.r.pasos && prueba.r.detalle && <div className="detalle-tecnico">{prueba.r.detalle}</div>}
              </div>
            </div>
          ))}
          {/* Paso a paso: qué funciona y dónde se corta (también con avisos cuando conecta). */}
          {prueba && prueba.para === firma && prueba.r.pasos && (!prueba.r.ok || prueba.r.pasos.some((x) => x.estado === "aviso")) && <PasosConexion pasos={prueba.r.pasos} />}
        </div>
      )}

      {paso === 1 && (
        <div className="formulario-asistente">
          <label className="campo-form">
            <span>Nombre de la app</span>
            <input className="entrada" autoFocus placeholder="Gestión de pedidos" value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && id && setPaso(2)} />
            <small>Lo verán los usuarios en la cabecera. Se puede cambiar después.</small>
          </label>
          {id && (
            <div className="prop-ayuda">
              Se guardará en <code>{`${p.carpeta}${sep}${id}`}</code> (si ya existe, se añade un número).
            </div>
          )}
        </div>
      )}

      {paso === 2 && (
        <div className="formulario-asistente">
          <p>Velella va a hacer esto:</p>
          <ol className="lista-pasos">
            <li>
              Crear la carpeta <code>{`${p.carpeta}${sep}${id}`}</code>.
            </li>
            <li>
              Guardar la conexión en su <code>.env</code> (y un <code>.gitignore</code> para que no se suba a git).
            </li>
            <li>Leer de Velneo las tablas, campos, procesos, búsquedas y permisos ({conectado ? cuenta(conectado.tablas, "tabla", "tablas") : "esquema"}) y guardarlo en <code>esquema.lock.json</code>. En un vERP completo puede tardar un minuto.</li>
            <li>
              Crear la app «{nombre}» con el rol <code>admin</code> (esta clave) y una página <strong>Inicio</strong> en blanco.
            </li>
            <li>Abrir el editor.</li>
          </ol>
          {creando && (
            <div className="resultado-conexion">
              <Loader2 size={18} className="gira" />
              <div>Leyendo el esquema de Velneo…</div>
            </div>
          )}
          {error && (
            <div className="resultado-conexion error">
              <AlertTriangle size={18} />
              <div>
                <strong>{error.mensaje}</strong>
                {error.detalle && <div className="detalle-tecnico">{error.detalle}</div>}
                <div className="prop-ayuda">No se ha creado nada.</div>
              </div>
            </div>
          )}
        </div>
      )}
    </Ventana>
  );
}

// ---------------------------------------------------------------- app existente

function AppExistente(p: { alCerrar: () => void }) {
  const router = useRouter();
  const [origen, setOrigen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiando, iniciar] = useTransition();
  const copiar = () =>
    iniciar(async () => {
      setError(null);
      const r = await accionCopiarApp(origen);
      if (r.ok) router.push(`/app/${r.id}`);
      else setError(r.mensaje);
    });
  return (
    <Ventana
      titulo="Añadir una app existente"
      sub="Se copia a tu carpeta de trabajo; el original no se toca"
      alCerrar={p.alCerrar}
      ancho={600}
      pie={
        <>
          <button type="button" className="boton-secundario" onClick={p.alCerrar}>
            Cancelar
          </button>
          <button type="button" className="boton" disabled={!origen.trim() || copiando} onClick={copiar}>
            {copiando ? <Loader2 size={15} className="gira" /> : <Copy size={15} />} Copiar y abrir
          </button>
        </>
      }
    >
      <div className="formulario-asistente">
        <label className="campo-form">
          <span>Carpeta de la app (la que contiene app.json)</span>
          <input className="entrada entrada-mono" autoFocus spellCheck={false} placeholder="C:\VFRAME\ejemplos\articulos" value={origen} onChange={(e) => setOrigen(e.target.value)} onKeyDown={(e) => e.key === "Enter" && copiar()} />
          <small>Se copian también su .env y su esquema. En el Explorador de Windows: clic derecho en la carpeta → «Copiar como ruta».</small>
        </label>
        {error && (
          <div className="resultado-conexion error">
            <AlertTriangle size={18} /> <strong>{error}</strong>
          </div>
        )}
      </div>
    </Ventana>
  );
}

/**
 * En la nube: subir un .zip con la carpeta de una app (o la carpeta de trabajo entera) del ordenador
 * (lib/importar-zip.ts). Lo que ya existe en el espacio no se toca.
 */
function ImportarZip() {
  const router = useRouter();
  const [estado, setEstado] = useState<{ tipo: "subiendo" } | { tipo: "hecho"; texto: string; aviso: string | null } | { tipo: "error"; texto: string } | null>(null);
  const subir = async (f: File) => {
    setEstado({ tipo: "subiendo" });
    try {
      const r = await fetch("/api/importar", { method: "POST", headers: { "content-type": "application/zip" }, body: f });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; mensaje?: string; error?: string; importadas?: { app: string; paginas: number }[]; saltadas?: { app: string; motivo: string }[] };
      if (!r.ok || !d.ok) return setEstado({ tipo: "error", texto: d.mensaje ?? d.error ?? `El servidor respondió ${r.status}` });
      const imp = d.importadas ?? [];
      const salt = d.saltadas ?? [];
      setEstado({
        tipo: "hecho",
        texto: imp.length ? `Importada${imp.length === 1 ? "" : "s"}: ${imp.map((x) => `${x.app} (${x.paginas} páginas)`).join(", ")}` : "No se ha importado ninguna app",
        aviso: salt.length ? `No importadas: ${salt.map((x) => `${x.app} (${x.motivo})`).join(" · ")}` : null,
      });
      if (imp.length) router.refresh();
    } catch {
      setEstado({ tipo: "error", texto: "No se ha podido subir el fichero" });
    }
  };
  return (
    <>
      <label className="boton-secundario importar-zip" title="Comprime la carpeta de la app (o la carpeta de trabajo entera) y súbela: definición, conexión, imágenes, versiones, diario e historial">
        {estado?.tipo === "subiendo" ? <Loader2 size={15} className="gira" /> : <FileArchive size={15} />} Importar un .zip
        <input
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void subir(f);
          }}
        />
      </label>
      {estado && estado.tipo !== "subiendo" && (
        <Ventana titulo="Importar un .zip" alCerrar={() => setEstado(null)} pie={<button type="button" className="boton" onClick={() => setEstado(null)}>Cerrar</button>}>
          <p role="status" className={estado.tipo === "error" ? "diag-i-error" : ""}>
            {estado.texto}
          </p>
          {estado.tipo === "hecho" && estado.aviso && <p className="prop-ayuda">{estado.aviso}</p>}
        </Ventana>
      )}
    </>
  );
}
