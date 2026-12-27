"use client";
/**
 * Explorador de disco y Documentos en el navegador (DISCO-VIRTUAL.md §4 y §7).
 *   · Arrastrar ficheros encima (o «Subir»): suben como bytes, uno detrás de otro, con su progreso.
 *   · Ver: PDF e imágenes en el visor de la app; lo demás se descarga.
 * Lo que se puede hacer lo dice el servidor (y lo vuelve a comprobar en cada petición).
 */
import { ChevronRight, Download, Eye, File, FileText, Folder, FolderPlus, Image as IconoImagen, Pencil, RefreshCw, Replace, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { aceptado, descargarBlob, enviarFichero, ErrorFichero, pedirJson, seVe, textoFecha, textoTamano, traerFichero } from "./ficheros-cliente";
import { useEventos } from "./eventos/Anfitrion";
import { Visor } from "./Visor";

interface Base {
  pagina: string;
  nodo: string;
  camino: string;
  titulo: string;
  tipos: string;
  diseno: boolean;
}

const icono = (nombre: string, directorio = false) => {
  if (directorio) return <Folder size={18} aria-hidden />;
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(nombre)) return <IconoImagen size={18} aria-hidden />;
  if (/\.(pdf|docx?|txt|odt|rtf|csv|xlsx?)$/i.test(nombre)) return <FileText size={18} aria-hidden />;
  return <File size={18} aria-hidden />;
};

const mensaje = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Zona para soltar ficheros y botón «Subir» (input oculto). */
function ZonaSubir(p: { activa: boolean; tipos: string; varios: boolean; alSoltar: (f: File[]) => void; children: ReactNode; className: string; etiqueta: string }) {
  const [encima, setEncima] = useState(false);
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setEncima(false);
    if (p.activa && e.dataTransfer.files.length) p.alSoltar([...e.dataTransfer.files]);
  };
  return (
    <section
      className={`${p.className}${encima ? " vf-ficheros-encima" : ""}`}
      aria-label={p.etiqueta}
      onDragOver={(e) => {
        if (!p.activa) return;
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={soltar}
    >
      {p.children}
    </section>
  );
}

function BotonSubir(p: { tipos: string; varios: boolean; alElegir: (f: File[]) => void; texto: string; icono?: ReactNode; etiqueta?: string; desactivado?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="boton boton-secundario vf-ficheros-boton" onClick={() => ref.current?.click()} disabled={p.desactivado} aria-label={p.etiqueta}>
        {p.icono ?? <Upload size={16} aria-hidden />} {p.texto}
      </button>
      <input
        ref={ref}
        type="file"
        hidden
        multiple={p.varios}
        accept={p.tipos || undefined}
        onChange={(e) => {
          const f = [...(e.target.files ?? [])];
          e.target.value = "";
          if (f.length) p.alElegir(f);
        }}
      />
    </>
  );
}

/** Sube varios ficheros en fila, avisando del que no encaja; devuelve cuántos subieron. */
async function subirEnFila(ficheros: File[], tipos: string, subirUno: (f: File) => Promise<void>, alProgreso: (t: string | null) => void, alError: (t: string) => void): Promise<number> {
  let n = 0;
  for (const [k, f] of ficheros.entries()) {
    if (!aceptado(tipos, f)) {
      alError(`${f.name}: ese tipo de fichero no se admite aquí`);
      continue;
    }
    alProgreso(ficheros.length > 1 ? `Subiendo ${k + 1} de ${ficheros.length}: ${f.name}…` : `Subiendo ${f.name}…`);
    try {
      await subirUno(f);
      n++;
    } catch (e) {
      alError(`${f.name}: ${mensaje(e)}`);
    }
  }
  alProgreso(null);
  return n;
}

// ---------------------------------------------------------------- explorador de disco

interface Entrada {
  ruta: string;
  nombre: string;
  directorio: boolean;
  bytes: number;
  modificado: string | null;
}

export function ExploradorDiscoCliente(p: Base & { navegar: boolean; permitirSubir: boolean; permitirCrearCarpetas: boolean; permitirRenombrar: boolean; permitirEliminar: boolean; conElegir: boolean }) {
  const ev = useEventos();
  const [dir, setDir] = useState("");
  const [entradas, setEntradas] = useState<Entrada[] | null>(null);
  const [cortado, setCortado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [visor, setVisor] = useState<{ blob: Blob; nombre: string } | null>(null);
  const [renombrando, setRenombrando] = useState<{ ruta: string; nombre: string } | null>(null);
  const origen = { pagina: p.pagina, nodo: p.nodo, camino: p.camino };
  const unir = (a: string, b: string) => (a ? `${a}/${b}` : b);

  const cargar = useCallback(
    async (d: string) => {
      if (p.diseno) {
        setEntradas([
          { ruta: "Ejemplo", nombre: "Ejemplo", directorio: true, bytes: 0, modificado: null },
          { ruta: "plano.pdf", nombre: "plano.pdf", directorio: false, bytes: 245_760, modificado: "2026-12-27T10:15:00" },
        ]);
        return;
      }
      setError(null);
      try {
        const r = await pedirJson("/api/disco/listar", { ...origen, rutaFichero: d });
        setEntradas((r.resultado as Entrada[]) ?? []);
        setCortado(r.cortado === true);
        setDir(d);
      } catch (e) {
        if (e instanceof ErrorFichero && e.codigo === "noExiste" && !d) {
          setEntradas([]);
          setDir("");
        } else setError(mensaje(e));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.pagina, p.nodo, p.camino, p.diseno],
  );
  useEffect(() => void cargar(""), [cargar]);

  const ver = async (x: Entrada) => {
    if (p.conElegir) return void ev?.disparar({ control: p.nodo, senal: "alElegirFichero" }, { RUTA: x.ruta, NOMBRE: x.nombre, BYTES: x.bytes, MODIFICADO: x.modificado ?? "", DIRECTORIO: false });
    try {
      setProgreso(`Abriendo ${x.nombre}…`);
      const f = await traerFichero("/api/disco/bajar", { ...origen, rutaFichero: x.ruta });
      if (seVe(f.tipo)) setVisor({ blob: f.blob, nombre: f.nombre });
      else descargarBlob(f.blob, f.nombre);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setProgreso(null);
    }
  };
  const bajar = async (x: Entrada) => {
    try {
      const f = await traerFichero("/api/disco/bajar", { ...origen, rutaFichero: x.ruta });
      descargarBlob(f.blob, f.nombre);
    } catch (e) {
      setError(mensaje(e));
    }
  };
  const subir = async (ficheros: File[]) => {
    const subidos = await subirEnFila(
      ficheros,
      p.tipos,
      async (f) => {
        const ruta = unir(dir, f.name);
        const r = await enviarFichero("/api/disco/subir", { ...origen, rutaFichero: ruta, nombre: f.name }, f);
        void ev?.disparar({ control: p.nodo, senal: "alSubir" }, { RUTA: String(r.resultado ?? ruta), NOMBRE: f.name, BYTES: f.size, MODIFICADO: "", DIRECTORIO: false });
      },
      setProgreso,
      setError,
    );
    if (subidos) await cargar(dir);
  };
  const crearCarpeta = async () => {
    const nombre = window.prompt("Nombre de la carpeta nueva")?.trim();
    if (!nombre) return;
    try {
      await pedirJson("/api/disco/crearDirectorio", { ...origen, rutaFichero: unir(dir, nombre) });
      await cargar(dir);
    } catch (e) {
      setError(mensaje(e));
    }
  };
  const renombrar = async () => {
    if (!renombrando) return;
    const x = renombrando;
    const nuevo = x.nombre.trim();
    setRenombrando(null);
    if (!nuevo || nuevo === x.ruta.split("/").pop()) return;
    try {
      await pedirJson("/api/disco/mover", { ...origen, rutaFichero: x.ruta, nueva: unir(dir, nuevo) });
      await cargar(dir);
    } catch (e) {
      setError(mensaje(e));
    }
  };
  const eliminar = async (x: Entrada) => {
    if (!window.confirm(`¿Eliminar ${x.directorio ? "la carpeta" : ""} «${x.nombre}»?${x.directorio ? " Tiene que estar vacía." : ""}`)) return;
    try {
      await pedirJson("/api/disco/borrar", { ...origen, rutaFichero: x.ruta });
      await cargar(dir);
    } catch (e) {
      setError(mensaje(e));
    }
  };
  const partes = dir ? dir.split("/") : [];

  return (
    <ZonaSubir className="vf-ficheros vf-explorador" etiqueta={p.titulo || "Ficheros"} activa={p.permitirSubir && !p.diseno} tipos={p.tipos} varios alSoltar={subir}>
      <header className="vf-ficheros-cabecera">
        {p.titulo && <h3>{p.titulo}</h3>}
        <nav className="vf-migas" aria-label="Carpeta">
          <button type="button" className="enlace" onClick={() => void cargar("")} disabled={!dir}>
            Inicio
          </button>
          {partes.map((x, k) => (
            <span key={k}>
              <ChevronRight size={14} aria-hidden />
              <button type="button" className="enlace" onClick={() => void cargar(partes.slice(0, k + 1).join("/"))} disabled={k === partes.length - 1}>
                {x}
              </button>
            </span>
          ))}
        </nav>
        <div className="vf-ficheros-acciones">
          <button type="button" className="boton boton-secundario vf-ficheros-boton" onClick={() => void cargar(dir)} aria-label="Actualizar">
            <RefreshCw size={16} aria-hidden />
          </button>
          {p.permitirCrearCarpetas && (
            <button type="button" className="boton boton-secundario vf-ficheros-boton" onClick={() => void crearCarpeta()}>
              <FolderPlus size={16} aria-hidden /> Carpeta
            </button>
          )}
          {p.permitirSubir && <BotonSubir tipos={p.tipos} varios alElegir={(f) => void subir(f)} texto="Subir" desactivado={p.diseno} />}
        </div>
      </header>
      {error && (
        <div className="aviso aviso-error" role="alert">
          {error}{" "}
          <button type="button" className="enlace" onClick={() => setError(null)}>
            Cerrar
          </button>
        </div>
      )}
      {progreso && (
        <div className="aviso aviso-info" role="status">
          {progreso}
        </div>
      )}
      {entradas === null ? (
        <div className="vf-ficheros-cargando">Cargando…</div>
      ) : !entradas.length ? (
        <p className="vf-ficheros-vacio">{p.permitirSubir ? "Carpeta vacía. Arrastra ficheros aquí para subirlos." : "Carpeta vacía."}</p>
      ) : (
        <ul className="vf-ficheros-lista">
          {entradas.map((x) => (
            <li key={x.ruta} className="vf-fichero" data-ruta={x.ruta}>
              <span className="vf-fichero-icono">{icono(x.nombre, x.directorio)}</span>
              {renombrando?.ruta === x.ruta ? (
                <input
                  className="vf-fichero-renombrar"
                  autoFocus
                  value={renombrando.nombre}
                  aria-label="Nombre nuevo"
                  onChange={(e) => setRenombrando({ ...renombrando, nombre: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void renombrar();
                    if (e.key === "Escape") setRenombrando(null);
                  }}
                  onBlur={() => void renombrar()}
                />
              ) : x.directorio ? (
                <button type="button" className="vf-fichero-nombre enlace" onClick={() => p.navegar && void cargar(x.ruta)} disabled={!p.navegar}>
                  {x.nombre}
                </button>
              ) : (
                <button type="button" className="vf-fichero-nombre enlace" onClick={() => void ver(x)} title={p.conElegir ? "Elegir" : "Ver"}>
                  {x.nombre}
                </button>
              )}
              <span className="vf-fichero-dato">{x.directorio ? "" : textoTamano(x.bytes)}</span>
              <span className="vf-fichero-dato">{textoFecha(x.modificado)}</span>
              <span className="vf-fichero-botones">
                {!x.directorio && (
                  <button type="button" className="icono-boton" onClick={() => void bajar(x)} aria-label={`Descargar ${x.nombre}`} title="Descargar">
                    <Download size={16} aria-hidden />
                  </button>
                )}
                {p.permitirRenombrar && !x.directorio && (
                  <button type="button" className="icono-boton" onClick={() => setRenombrando({ ruta: x.ruta, nombre: x.nombre })} aria-label={`Renombrar ${x.nombre}`} title="Renombrar">
                    <Pencil size={16} aria-hidden />
                  </button>
                )}
                {p.permitirEliminar && (
                  <button type="button" className="icono-boton peligro" onClick={() => void eliminar(x)} aria-label={`Eliminar ${x.nombre}`} title="Eliminar">
                    <Trash2 size={16} aria-hidden />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {cortado && <p className="vf-ficheros-vacio">Hay más entradas de las que se enseñan.</p>}
      {visor && <Visor blob={visor.blob} nombre={visor.nombre} cerrar={() => setVisor(null)} />}
    </ZonaSubir>
  );
}

// ---------------------------------------------------------------- documentos de la ficha

interface Documento {
  clave: string;
  titulo: string;
  nombre: string;
  bytes: number | null;
  fecha: string | null;
}
interface Permisos {
  ver: boolean;
  subir: boolean;
  reemplazar: boolean;
  eliminar: boolean;
}

export function DocumentosCliente(p: Base & { alta: boolean; confirmarEliminar: string }) {
  const ev = useEventos();
  const [docs, setDocs] = useState<Documento[] | null>(null);
  const [permisos, setPermisos] = useState<Permisos>({ ver: false, subir: false, reemplazar: false, eliminar: false });
  const [maximoMB, setMaximoMB] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [visor, setVisor] = useState<{ blob: Blob; nombre: string } | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);
  const origen = { pagina: p.pagina, nodo: p.nodo, camino: p.camino };

  const cargar = useCallback(async () => {
    if (p.diseno) {
      setDocs([{ clave: "1", titulo: "Plano de montaje", nombre: "plano.pdf", bytes: 245_760, fecha: "2026-12-27T10:15:00" }]);
      setPermisos({ ver: true, subir: true, reemplazar: true, eliminar: true });
      return;
    }
    if (p.alta) return setDocs([]);
    try {
      const r = await pedirJson("/api/documentos/listar", origen);
      setDocs((r.documentos as Documento[]) ?? []);
      setPermisos(r.permisos as Permisos);
      setMaximoMB(typeof r.maximoMB === "number" ? r.maximoMB : null);
      setError(null);
    } catch (e) {
      setDocs([]);
      setError(mensaje(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.pagina, p.nodo, p.camino, p.diseno, p.alta]);
  useEffect(() => void cargar(), [cargar]);

  const cambiado = async () => {
    await cargar();
    void ev?.disparar({ control: p.nodo, senal: "alCambiarDocumentos" }, null);
  };
  const subir = async (ficheros: File[]) => {
    const n = await subirEnFila(ficheros, p.tipos, (f) => enviarFichero("/api/documentos/subir", { ...origen, nombre: f.name }, f).then(() => undefined), setProgreso, setError);
    if (n) await cambiado();
  };
  const reemplazar = async (d: Documento, f: File) => {
    const n = await subirEnFila([f], p.tipos, (x) => enviarFichero("/api/documentos/reemplazar", { ...origen, clave: d.clave, nombre: x.name }, x).then(() => undefined), setProgreso, setError);
    if (n) await cambiado();
  };
  const abrir = async (d: Documento, descargar: boolean) => {
    try {
      setProgreso(`Abriendo ${d.nombre || d.titulo}…`);
      const f = await traerFichero("/api/documentos/ver", { ...origen, clave: d.clave, descargar });
      if (!descargar && seVe(f.tipo)) setVisor({ blob: f.blob, nombre: f.nombre });
      else descargarBlob(f.blob, f.nombre);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setProgreso(null);
    }
  };
  const quitar = async (d: Documento) => {
    setQuitando(null);
    try {
      await pedirJson("/api/documentos/eliminar", { ...origen, clave: d.clave });
      await cambiado();
    } catch (e) {
      setError(mensaje(e));
    }
  };

  return (
    <ZonaSubir className="vf-ficheros vf-documentos" etiqueta={p.titulo || "Documentos"} activa={permisos.subir && !p.diseno && !p.alta} tipos={p.tipos} varios alSoltar={(f) => void subir(f)}>
      <header className="vf-ficheros-cabecera">
        <h3>{p.titulo || "Documentos"}</h3>
        {docs && docs.length > 0 && <span className="vf-ficheros-cuenta">{docs.length}</span>}
        <div className="vf-ficheros-acciones">{permisos.subir && <BotonSubir tipos={p.tipos} varios alElegir={(f) => void subir(f)} texto="Subir" desactivado={p.diseno} />}</div>
      </header>
      {error && (
        <div className="aviso aviso-error" role="alert">
          {error}{" "}
          <button type="button" className="enlace" onClick={() => setError(null)}>
            Cerrar
          </button>
        </div>
      )}
      {progreso && (
        <div className="aviso aviso-info" role="status">
          {progreso}
        </div>
      )}
      {p.alta ? (
        <p className="vf-ficheros-vacio">Guarda la ficha para añadirle documentos.</p>
      ) : docs === null ? (
        <div className="vf-ficheros-cargando">Cargando…</div>
      ) : !docs.length ? (
        <p className="vf-ficheros-vacio">
          {permisos.subir ? `Sin documentos. Arrastra ficheros aquí para añadirlos${maximoMB ? ` (hasta ${String(maximoMB).replace(".", ",")} MB cada uno)` : ""}.` : "Sin documentos."}
        </p>
      ) : (
        <ul className="vf-ficheros-lista">
          {docs.map((d) => (
            <li key={d.clave} className="vf-fichero" data-documento={d.clave}>
              <span className="vf-fichero-icono">{icono(d.nombre)}</span>
              <span className="vf-fichero-texto">
                {permisos.ver ? (
                  <button type="button" className="vf-fichero-nombre enlace" onClick={() => void abrir(d, false)}>
                    {d.titulo}
                  </button>
                ) : (
                  <span className="vf-fichero-nombre">{d.titulo}</span>
                )}
                {d.nombre && d.nombre !== d.titulo && <small>{d.nombre}</small>}
              </span>
              <span className="vf-fichero-dato">{textoTamano(d.bytes)}</span>
              <span className="vf-fichero-dato">{textoFecha(d.fecha)}</span>
              <span className="vf-fichero-botones">
                {quitando === d.clave ? (
                  <span className="vf-fichero-confirmar" role="group" aria-label="Confirmar">
                    {p.confirmarEliminar}{" "}
                    <button type="button" className="boton boton-peligro" onClick={() => void quitar(d)}>
                      Quitar
                    </button>{" "}
                    <button type="button" className="boton boton-secundario" onClick={() => setQuitando(null)}>
                      No
                    </button>
                  </span>
                ) : (
                  <>
                    {permisos.ver && (
                      <>
                        <button type="button" className="icono-boton" onClick={() => void abrir(d, false)} aria-label={`Ver ${d.titulo}`} title="Ver">
                          <Eye size={16} aria-hidden />
                        </button>
                        <button type="button" className="icono-boton" onClick={() => void abrir(d, true)} aria-label={`Descargar ${d.titulo}`} title="Descargar">
                          <Download size={16} aria-hidden />
                        </button>
                      </>
                    )}
                    {permisos.reemplazar && (
                      <BotonSubir tipos={p.tipos} varios={false} alElegir={(f) => void reemplazar(d, f[0]!)} texto="" icono={<Replace size={16} aria-hidden />} etiqueta={`Reemplazar ${d.titulo}`} />
                    )}
                    {permisos.eliminar && (
                      <button type="button" className="icono-boton peligro" onClick={() => setQuitando(d.clave)} aria-label={`Quitar ${d.titulo}`} title="Quitar">
                        <Trash2 size={16} aria-hidden />
                      </button>
                    )}
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {visor && <Visor blob={visor.blob} nombre={visor.nombre} cerrar={() => setVisor(null)} />}
    </ZonaSubir>
  );
}
