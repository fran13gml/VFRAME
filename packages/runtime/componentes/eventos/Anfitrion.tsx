"use client";
/**
 * Anfitrión de eventos de una página: ejecuta en el navegador los manejadores conectados a las señales
 * (intérprete de @velneo-builder/modelo) y les da lo que piden: diálogos, indicador de carga, controles
 * (mostrar, ocultar, habilitar…), navegación y los comandos de servidor (lista blanca en app/eventos.ts).
 */
import { avisarEditor } from "@/lib/origen-editor";
import { useRouter } from "next/navigation";
import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  construirRuta,
  convertirA,
  ejecutarManejador,
  ErrorManejador,
  evaluarValor,
  OPERACIONES_DISCO,
  type Anfitrion,
  type Conexion,
  type ContextoValores,
  type Manejador,
  type ResultadoManejador,
  type Traza,
  type ValorFormula,
  type ValoresDatos,
  type EspecEscaner,
  type Fichero,
  type VariablePagina,
  valorPorDefecto,
} from "@velneo-builder/modelo";
import { comandoServidor } from "@/app/eventos";
import { cambiarEntradaObjeto } from "@/app/objetos";
import { abrirPaginaComoObjeto, avisarComoVentana, esMensajeDeSuperior, HostVentanas } from "./Ventanas";
import { cambiarEmpresa, cambiarRol, salir } from "@/app/entrar/acciones";
import { ponerEnFicha } from "./Ficha";
import { useNotificar, type TipoAviso } from "./Notificaciones";
import * as t2 from "./tanda2";
import { rejillaEnPantalla } from "../FocoRejilla";
import * as lec from "./lectores";
import * as lec2 from "./lectores2";
import { blobAFichero, enviarFichero, ErrorFichero, ficheroABlob, pedirJson, traerFichero } from "../ficheros-cliente";
import { Visor } from "../Visor";

export interface Senal {
  control: string;
  subcontrol?: string;
  senal: string;
}

interface EstadoControles {
  ocultos: Set<string>;
  deshabilitados: Set<string>;
  soloLectura: Map<string, boolean>;
  foco: { id: string; n: number } | null;
  /** «Cambiar texto» y «Destacar» (sin entrada: lo de la definición). */
  textos: Map<string, string>;
  estilos: Map<string, string>;
}

interface ApiEventos {
  /** ¿Hay un manejador conectado a esta señal? */
  tiene(s: Senal): boolean;
  /** Dispara la señal: ejecuta su manejador (null si no hay). */
  disparar(s: Senal, registro: Record<string, unknown> | null): Promise<ResultadoManejador | null>;
  preguntar(texto: string, si?: string, no?: string): Promise<boolean>;
  /** Un componente (p. ej. la selección de una rejilla) da valor a una variable de la página: se convierte a su tipo. */
  ponerVariable(id: string, valor: unknown): void;
  controles: EstadoControles;
  /** Abierta como ventana o panel: aceptarla devolviendo salidas (la ficha lo hace sola al guardar). */
  ventana: { aceptar(salidas: Record<string, unknown>): void } | null;
}

const Ctx = createContext<ApiEventos | null>(null);
export const useEventos = () => useContext(Ctx);

type Dialogo =
  | { tipo: "mensaje"; texto: string; aviso: TipoAviso; titulo?: string; resolver: () => void }
  | { tipo: "pregunta"; texto: string; si: string; no: string; resolver: (r: boolean) => void };

interface Props {
  pagina: string;
  manejadores: Record<string, Manejador>;
  conexiones: Conexion[];
  variables: Record<string, VariablePagina>;
  /** id de página → ruta, para «Navegar». */
  rutas: Record<string, string>;
  valores: ContextoValores;
  /** Origen del editor (vista previa): ahí se envía la traza para su consola. */
  origenesEditor: string[];
  /** Abierta como objeto: id de su ventana y token de sus entradas (OBJETOS-Y-VENTANAS.md). */
  ventana?: { id: string; token: string } | null;
  /** Entradas que le dio quien la abrió (ya convertidas en el servidor): mandan sobre el valor inicial. */
  entradas?: Record<string, unknown>;
  children: ReactNode;
}

const mismaSenal = (c: Conexion, s: Senal) => c.control === s.control && (c.subcontrol ?? "") === (s.subcontrol ?? "") && c.senal === s.senal;

export function AnfitrionEventos(p: Props) {
  const router = useRouter();
  const notificar = useNotificar();
  const [dialogos, setDialogos] = useState<Dialogo[]>([]);
  const [dialogosDatos, setDialogosDatos] = useState<t2.DialogoDatos[]>([]);
  // Lectores y ficheros: un diálogo cada vez (cámara, pistola, RFID, ficheros, foto).
  const [lector, setLector] = useState<
    | { tipo: "escaner"; spec: EspecEscaner; fin: (r: lec.Leido[] | null) => void }
    | { tipo: "rfid"; spec: { con: "teclado" | "serie"; baudios: number; segundos: number; patron: string; titulo?: string }; fin: (r: string[] | null) => void }
    | { tipo: "pdf"; spec: Fichero; fin: (r: null) => void }
    | { tipo: "visor"; spec: Fichero; fin: (r: null) => void }
    | { tipo: "localizar"; spec: { titulo?: string; inicial: string; columnas: string[] }; buscar: (t: string) => Promise<Record<string, unknown>[]>; fin: (r: Record<string, unknown> | null) => void }
    | { tipo: "nfc"; spec: { modo: "leer" | "escribir"; titulo?: string; contenido?: string; tipo?: string }; fin: (r: unknown) => void; fallar: (e: Error) => void }
    | { tipo: "ocr"; spec: { titulo?: string; idioma: string }; fin: (r: string | null) => void }
    | { tipo: "ficheros"; spec: { tipos: string; varios: boolean; maxMb: number; reducir: number; titulo?: string }; fin: (r: Fichero[] | null) => void }
    | { tipo: "foto"; spec: { maxLado: number; calidad: number; titulo?: string }; fin: (r: Fichero | null) => void }
    | null
  >(null);
  const abrirLector = useCallback(
    <T,>(d: { tipo: string; spec: unknown; [k: string]: unknown }) =>
      new Promise<T | null>((resolver, rechazar) =>
        setLector({
          ...d,
          fin: (r: unknown) => {
            setLector(null);
            resolver(r as T | null);
          },
          fallar: (e: Error) => {
            setLector(null);
            rechazar(new ErrorManejador(e.message, "dispositivo"));
          },
        } as never),
      ),
    [],
  );
  const [cargando, setCargando] = useState<string[]>([]);
  const [controles, setControles] = useState<EstadoControles>({ ocultos: new Set(), deshabilitados: new Set(), soloLectura: new Map(), foco: null, textos: new Map(), estilos: new Map() });
  const controlesRef = useRef(controles);
  controlesRef.current = controles;

  // Variables de página: viven mientras la página esté abierta (no repintan: no hay controles ligados todavía).
  const variables = useRef<Record<string, unknown> | null>(null);
  if (variables.current === null) {
    // Con su tipo: el valor inicial (fórmula) convertido al tipo, o el vacío del tipo.
    variables.current = Object.fromEntries(
      Object.entries(p.variables).map(([k, v]) => [
        k,
        p.entradas && k in p.entradas ? p.entradas[k] : v.inicial === undefined ? valorPorDefecto(v) : convertirA(v, evaluarValor(v.inicial, p.valores) as ValorFormula),
      ]),
    );
  }
  const valores = useRef<ContextoValores>({ ...p.valores });

  const traza = useCallback(
    (t: Traza) => {
      if (p.origenesEditor.length) avisarEditor(p.origenesEditor, { vframe: "traza", pagina: p.pagina, ...t, t: Date.now() });
    },
    [p.origenesEditor, p.pagina],
  );

  const preguntar = useCallback(
    (texto: string, si = "Sí", no = "No") => new Promise<boolean>((resolver) => setDialogos((d) => [...d, { tipo: "pregunta", texto, si, no, resolver }])),
    [],
  );

  // Para que un manejador dispare otra señal (la propia de un formulario reutilizable).
  const dispararRef = useRef<((s: Senal, registro: Record<string, unknown> | null) => Promise<ResultadoManejador | null>) | null>(null);
  const disparar = useCallback(
    async (s: Senal, registro: Record<string, unknown> | null): Promise<ResultadoManejador | null> => {
      const cx = p.conexiones.find((c) => mismaSenal(c, s));
      if (!cx) return null;
      const servidor = async (
        cadena: string[],
        ruta: (number | string)[],
        extra: {
          argumentos?: Record<string, unknown>;
          valor?: unknown;
          datos?: ValoresDatos;
          texto?: string;
          filas?: { fuente: string; claves: unknown[]; valores?: Record<string, unknown> };
          procesar?: Record<string, unknown>;
        },
      ) => {
        const r = await comandoServidor({ pagina: p.pagina, conexion: s, cadena, ruta, ...extra });
        if (!r.ok) {
          if (r.codigo === "sesion") window.location.href = `/entrar?volver=${encodeURIComponent(window.location.pathname)}`;
          throw new ErrorManejador(r.mensaje, r.codigo);
        }
        return r;
      };
      const ctl = (f: (c: EstadoControles) => EstadoControles) =>
        setControles((c) => f({ ...c, ocultos: new Set(c.ocultos), deshabilitados: new Set(c.deshabilitados), soloLectura: new Map(c.soloLectura), textos: new Map(c.textos), estilos: new Map(c.estilos) }));
      const anfitrion: Anfitrion = {
        mensaje: (texto, aviso, titulo) => new Promise<void>((resolver) => setDialogos((d) => [...d, { tipo: "mensaje", texto, aviso, ...(titulo ? { titulo } : {}), resolver }])),
        notificar,
        preguntar,
        cargando: async (texto, f) => {
          setCargando((l) => [...l, texto]);
          try {
            return await f();
          } finally {
            setCargando((l) => l.slice(0, -1));
          }
        },
        control: (accion, id) =>
          ctl((c) => {
            if (accion === "mostrar") c.ocultos.delete(id);
            else if (accion === "ocultar") c.ocultos.add(id);
            else if (accion === "habilitar") c.deshabilitados.delete(id);
            else if (accion === "deshabilitar") c.deshabilitados.add(id);
            else c.foco = { id, n: (c.foco?.n ?? 0) + 1 };
            return c;
          }),
        soloLectura: (id, v) =>
          ctl((c) => {
            c.soloLectura.set(id, v);
            return c;
          }),
        refrescar: () =>
          new Promise<void>((resolver) =>
            startTransition(() => {
              router.refresh();
              resolver();
            }),
          ),
        navegar: (pagina, parametros, reemplazar) => {
          const ruta = p.rutas[pagina];
          if (!ruta) throw new ErrorManejador(`La página "${pagina}" no existe`);
          const url = construirRuta(ruta, parametros);
          if (reemplazar) router.replace(url);
          else router.push(url);
        },
        volver: () => router.back(),
        abrirUrl: (url, nueva) => {
          if (!/^(https?:|mailto:|tel:|\/)/i.test(url)) throw new ErrorManejador(`Dirección no permitida: ${url}`);
          if (nueva) window.open(url, "_blank", "noopener,noreferrer");
          else window.location.href = url;
        },
        copiar: async (texto) => {
          await navigator.clipboard.writeText(texto);
        },
        // Tanda 2 (AUDITORIA-COMANDOS.md §2.1)
        ponerEnFicha: (valores) => ponerEnFicha(s.control, valores),
        dispararSenal: async (control, senal) => {
          const fn = dispararRef.current;
          if (!fn) return null;
          const r = await fn({ control, senal }, null);
          return r ? { error: r.error, cancelado: r.cancelado } : null;
        },
        aspectoControl: (id, cambio) =>
          ctl((c) => {
            if ("texto" in cambio) (cambio.texto === null || cambio.texto === undefined ? c.textos.delete(id) : c.textos.set(id, cambio.texto));
            if ("estilo" in cambio) (cambio.estilo === null || cambio.estilo === undefined ? c.estilos.delete(id) : c.estilos.set(id, cambio.estilo));
            return c;
          }),
        estadoControl: (id) => {
          const c = controlesRef.current;
          const el = document.querySelector(`[data-control="${CSS.escape(id)}"]`);
          return {
            visible: !c.ocultos.has(id) && !!el,
            habilitado: !c.deshabilitados.has(id),
            soloLectura: c.soloLectura.get(id) === true,
            foco: !!el && el.contains(document.activeElement),
            texto: c.textos.get(id) ?? "",
            estilo: c.estilos.get(id) ?? "normal",
          };
        },
        pegar: async () => {
          if (!navigator.clipboard?.readText) throw new ErrorManejador("Este navegador no deja leer el portapapeles");
          try {
            return await navigator.clipboard.readText();
          } catch (e) {
            if (e instanceof DOMException && e.name === "NotAllowedError") throw new ErrorManejador("No hay permiso para leer el portapapeles", "cancelado");
            throw e;
          }
        },
        conectado: () => navigator.onLine,
        cambiarEmpresa: async (empresa) => {
          const d = new FormData();
          d.set("empresa", empresa);
          await cambiarEmpresa(d);
        },
        cambiarRol: async (rol) => {
          const d = new FormData();
          d.set("rol", rol);
          await cambiarRol(d);
        },
        esperar: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 600_000))),
        ejecutarProceso: async (q, argumentos) => {
          const r = await servidor(q.cadena, q.ruta, { argumentos });
          return { valor: r.valor, variables: r.variables };
        },
        enviarCorreo: async (q, argumentos) => {
          const r = await servidor(q.cadena, q.ruta, { argumentos });
          return { valor: r.valor, variables: r.variables };
        },
        setSesion: async (q, valor) => {
          await servidor(q.cadena, q.ruta, { valor });
        },
        cerrarSesion: () => salir(),
        traza,
        // Objetos (OBJETOS-Y-VENTANAS.md): abrir páginas, ejecutar procesos y búsquedas, y devolver si es una ventana.
        abrirPagina: (spec, alRecibir) => abrirPaginaComoObjeto(spec, alRecibir),
        // «Abrir pestaña»: la abre el componente Pestañas (que está escuchando).
        abrirPestana: (control, pestana) => window.dispatchEvent(new CustomEvent("vframe:abrir-pestana", { detail: { control, pestana } })),
        // Señal propia de un formulario reutilizable: le llega al componente que lo usa (subvista, pestaña…).
        emitirSenal: async (control, senal) => {
          await dispararRef.current?.({ control, senal }, null);
        },
        objetoServidor: async (q, entradas) => {
          const r = await servidor(q.cadena, q.ruta, { argumentos: entradas });
          return { valor: r.valor, variables: r.variables, ...(r.registros ? { registros: r.registros } : {}), ...(r.total !== undefined ? { total: r.total } : {}) };
        },
        // Rejillas: fila en curso y selección (en el navegador); grabar filas, en el servidor.
        rejilla: rejillaEnPantalla,
        filasRejilla: async (q, filas) => ({ hechas: Number((await servidor(q.cadena, q.ruta, { filas })).valor) || 0 }),
        // «Procesar rejilla»: con «todas», el servidor necesita saber qué ve el usuario (página y estado en la URL).
        procesarRejilla: async (q, peticion) => {
          const extra = peticion.fase === "leer" && "offset" in peticion ? { camino: window.location.pathname, query: Object.fromEntries(new URLSearchParams(window.location.search)) } : {};
          const r = await servidor(q.cadena, q.ruta, { procesar: { ...peticion, ...extra } });
          return r.procesar ? { fichas: r.procesar.fichas, hayMas: r.procesar.hayMas, total: r.procesar.total } : { hechas: Number(r.valor) || 0 };
        },
        // Lectores y ficheros (LECTORES.md).
        escanear: (spec) => abrirLector<lec.Leido[]>({ tipo: "escaner", spec }),
        inventarioRfid: (spec) => abrirLector<string[]>({ tipo: "rfid", spec }),
        generarCodigo: lec.generarCodigo,
        elegirFicheros: (spec) => abrirLector<Fichero[]>({ tipo: "ficheros", spec }),
        hacerFoto: (spec) => abrirLector<Fichero>({ tipo: "foto", spec }),
        descargarDatos: lec.descargarDatos,
        guardarFichero: async (q, v) => {
          const r = await fetch("/api/fichero", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ pagina: p.pagina, conexion: s, cadena: q.cadena, ruta: q.ruta, clave: v.clave, fichero: v.fichero }),
          });
          const j = (await r.json().catch(() => ({ ok: false, mensaje: `Error ${r.status} al guardar el fichero`, codigo: r.status }))) as { ok: boolean; mensaje?: string; codigo?: string | number };
          if (!j.ok) {
            if (j.codigo === "sesion") window.location.href = `/entrar?volver=${encodeURIComponent(window.location.pathname)}`;
            throw new ErrorManejador(j.mensaje ?? "No se pudo guardar el fichero", j.codigo);
          }
        },
        // Disco del servidor (DISCO-VIRTUAL.md): el servidor comprueba instrucción, carpeta y rol.
        disco: async (q, op) => {
          const origen = { pagina: p.pagina, conexion: s, cadena: q.cadena, ruta: q.ruta };
          const nombreOp = OPERACIONES_DISCO[op.cmd].op;
          try {
            if (op.cmd === "subirAlDisco") {
              const r = await enviarFichero("/api/disco/subir", { ...origen, rutaFichero: op.ruta, nombre: op.fichero!.nombre }, ficheroABlob(op.fichero!));
              return { resultado: r.resultado };
            }
            if (op.cmd === "bajarDelDisco") {
              const f = await traerFichero("/api/disco/bajar", { ...origen, rutaFichero: op.ruta });
              return { fichero: await blobAFichero(f.blob, f.nombre, f.tipo) };
            }
            const r = await pedirJson(`/api/disco/${nombreOp}`, { ...origen, rutaFichero: op.ruta, nueva: op.nueva, maximo: op.maximo });
            return { resultado: r.resultado };
          } catch (e) {
            if (e instanceof ErrorFichero) throw new ErrorManejador(e.message, e.codigo);
            throw e;
          }
        },
        verImagen: async (f) => {
          await abrirLector<null>({ tipo: "visor", spec: f });
        },
        // Informes, localizador, NFC y OCR (LECTORES.md §8-§11).
        informe: async (q, argumentos) => {
          const r = await servidor(q.cadena, q.ruta, { argumentos });
          if (!r.pdf) throw new ErrorManejador("El proceso no ha devuelto el PDF", "informe");
          return { nombre: r.pdf.nombre, tipo: "application/pdf", tamano: Math.floor((r.pdf.base64.length * 3) / 4), datos: `data:application/pdf;base64,${r.pdf.base64}` };
        },
        verPdf: async (f) => {
          await abrirLector<null>({ tipo: "pdf", spec: f });
        },
        imprimirPdf: lec2.imprimirPdf,
        localizar: (q, spec) =>
          abrirLector<Record<string, unknown>>({ tipo: "localizar", spec, buscar: async (texto: string) => ((await servidor(q.cadena, q.ruta, { datos: { texto } as never })).datos?.registros ?? []) as Record<string, unknown>[] }),
        ...(lec2.hayNfc()
          ? {
              leerNfc: (spec: { titulo?: string }) => abrirLector<Record<string, unknown>>({ tipo: "nfc", spec: { ...spec, modo: "leer" } }),
              escribirNfc: async (spec: { titulo?: string; contenido: string; tipo: string }) => (await abrirLector<boolean>({ tipo: "nfc", spec: { ...spec, modo: "escribir" } })) === true,
            }
          : {}),
        leerTexto: (spec) => abrirLector<string>({ tipo: "ocr", spec }),
        // Tanda 2 (CATALOGO-COMANDOS.md §6).
        datos: async (q, valores) => (await servidor(q.cadena, q.ruta, { datos: valores })).datos ?? {},
        auditar: async (q, texto) => {
          await servidor(q.cadena, q.ruta, { texto });
        },
        pedirDatos: (spec) => new Promise((resolver) => setDialogosDatos((d) => [...d, { tipo: "pedirDatos", spec, resolver }])),
        confirmarEscribiendo: (texto, palabra) => new Promise((resolver) => setDialogosDatos((d) => [...d, { tipo: "confirmarEscribiendo", texto, palabra, resolver }])),
        recargar: () => window.location.reload(),
        cambiarParametros: (ps, reemplazar) => {
          const url = t2.conParametros(window.location.href, ps);
          if (reemplazar) router.replace(url, { scroll: false });
          else router.push(url, { scroll: false });
        },
        abrirEnPestana: (pagina, parametros) => {
          const ruta = p.rutas[pagina];
          if (!ruta) throw new ErrorManejador(`La página "${pagina}" no existe`);
          window.open(construirRuta(ruta, parametros), "_blank", "noopener");
        },
        desplazar: (id) => document.querySelector(`[data-nodo="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }),
        descargarTexto: t2.descargarTexto,
        descargarObjeto: t2.descargarObjeto,
        imprimir: () => window.print(),
        sonido: t2.sonido,
        pantallaEncendida: t2.pantallaEncendida,
        posicion: t2.posicion,
        infoDispositivo: t2.infoDispositivo,
        preferencias: t2.preferencias(String((p.valores as { usuario?: { id?: unknown } }).usuario?.id ?? "")),
        ventana: p.ventana
          ? {
              aceptar: (salidas) => avisarComoVentana(p.ventana!.id, "aceptar", salidas),
              cancelar: () => avisarComoVentana(p.ventana!.id, "cancelar"),
              emitir: (salidas) => avisarComoVentana(p.ventana!.id, "emitir", salidas),
            }
          : null,
      };
      return ejecutarManejador(cx.manejador, registro, {
        manejadores: p.manejadores,
        variablesPagina: variables.current!,
        declaracionesPagina: p.variables,
        valores: valores.current,
        anfitrion,
      });
    },
    [p.conexiones, p.manejadores, p.pagina, p.rutas, notificar, preguntar, router, traza, abrirLector],
  );

  // «Al escanear» de la página: una pistola o PDA que escribe sin un campo con el foco.
  const conEscaner = p.conexiones.some((c) => c.control === "" && c.senal === "alEscanear");
  useEffect(() => {
    if (!conEscaner) return;
    return lec.escucharTeclado(
      (codigo) => {
        if (lec.lectoresAbiertos.n > 0) return;
        void disparar({ control: "", senal: "alEscanear" }, { CODIGO: codigo, ORIGEN: "teclado" });
      },
      { soloFueraDeCampos: true },
    );
  }, [conEscaner, disparar]);

  // Señal de la página: «Al cargar».
  const cargada = useRef(false);
  useEffect(() => {
    if (cargada.current) return;
    cargada.current = true;
    void disparar({ control: "", senal: "alCargar" }, null);
  }, [disparar]);

  // Abierta como objeto: la superior pide cerrar (×, Esc, «atrás») o cambia una entrada (vista viva).
  useEffect(() => {
    if (!p.ventana) return;
    const v = p.ventana;
    const intentarCerrar = async () => {
      const r = await disparar({ control: "", senal: "antesDeCerrar" }, null);
      avisarComoVentana(v.id, r?.cancelado ? "sigue" : "cancelar");
    };
    const alMensaje = (e: MessageEvent) => {
      if (!esMensajeDeSuperior(e)) return;
      if (e.data.vf === "v-intentar-cerrar") void intentarCerrar();
      else if (e.data.vf === "v-set" && typeof e.data.variable === "string" && p.variables[e.data.variable]?.entrada) {
        ponerVariableRef.current(e.data.variable, e.data.valor);
        // Las entradas también las usa el servidor (fuentes, condiciones): se guardan y se repinta.
        void cambiarEntradaObjeto({ token: v.token, pagina: p.pagina, variable: e.data.variable, valor: e.data.valor }).then((r) => r.ok && router.refresh());
      }
    };
    const alTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".dialogo-fondo")) void intentarCerrar();
    };
    addEventListener("message", alMensaje);
    addEventListener("keydown", alTecla);
    // Ya escucha: desde ahora, cerrar la ventana pasa por «Antes de cerrar».
    avisarComoVentana(v.id, "lista");
    return () => {
      removeEventListener("message", alMensaje);
      removeEventListener("keydown", alTecla);
    };
  }, [p.ventana, p.pagina, p.variables, disparar, router]);

  dispararRef.current = disparar;
  // «Al cambiar la conexión» (señal de la página).
  useEffect(() => {
    if (!p.conexiones.some((c) => c.control === "" && c.senal === "alCambiarConexion")) return;
    const f = () => void disparar({ control: "", senal: "alCambiarConexion" }, null);
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    return () => {
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, [p.conexiones, disparar]);
  const ponerVariable = useCallback(
    (id: string, valor: unknown) => {
      const decl = p.variables[id];
      if (!decl || !variables.current) return; // solo variables declaradas
      variables.current[id] = convertirA(decl, valor as ValorFormula);
    },
    [p.variables],
  );
  const ponerVariableRef = useRef(ponerVariable);
  ponerVariableRef.current = ponerVariable;
  const api = useMemo<ApiEventos>(
    () => ({
      tiene: (s) => p.conexiones.some((c) => mismaSenal(c, s)),
      disparar,
      preguntar,
      ponerVariable,
      controles,
      ventana: p.ventana ? { aceptar: (salidas: Record<string, unknown>) => avisarComoVentana(p.ventana!.id, "aceptar", salidas) } : null,
    }),
    [p.conexiones, disparar, preguntar, ponerVariable, controles, p.ventana],
  );
  const dialogo = dialogos[0];
  const cerrar = () => setDialogos((d) => d.slice(1));

  return (
    <Ctx.Provider value={api}>
      {p.children}
      {!p.ventana && <HostVentanas />}
      {dialogo && (
        <div className="dialogo-fondo">
          <div className={`dialogo dialogo-${dialogo.tipo === "mensaje" ? dialogo.aviso : "pregunta"}`} role="alertdialog" aria-modal="true" aria-labelledby="dialogo-texto">
            {dialogo.tipo === "mensaje" && dialogo.titulo && <h3>{dialogo.titulo}</h3>}
            <p id="dialogo-texto">{dialogo.texto}</p>
            <div className="dialogo-botones">
              {dialogo.tipo === "mensaje" ? (
                <button
                  type="button"
                  className="boton"
                  autoFocus
                  onClick={() => {
                    cerrar();
                    dialogo.resolver();
                  }}
                >
                  Aceptar
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="boton boton-secundario"
                    onClick={() => {
                      cerrar();
                      dialogo.resolver(false);
                    }}
                  >
                    {dialogo.no}
                  </button>
                  <button
                    type="button"
                    className="boton"
                    autoFocus
                    onClick={() => {
                      cerrar();
                      dialogo.resolver(true);
                    }}
                  >
                    {dialogo.si}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {lector && (
        <div className="dialogo-fondo">
          {lector.tipo === "escaner" && <lec.DialogoEscaner spec={lector.spec} terminar={lector.fin} />}
          {lector.tipo === "rfid" && <lec.DialogoRfid spec={lector.spec} terminar={lector.fin} />}
          {lector.tipo === "ficheros" && <lec.DialogoFicheros spec={lector.spec} terminar={lector.fin} />}
          {lector.tipo === "foto" && <lec.DialogoFoto spec={lector.spec} terminar={lector.fin} />}
          {lector.tipo === "pdf" && <lec2.DialogoPdf fichero={lector.spec} cerrar={() => lector.fin(null)} />}
          {lector.tipo === "visor" && <Visor blob={ficheroABlob(lector.spec)} nombre={lector.spec.nombre} cerrar={() => lector.fin(null)} sinFondo />}
          {lector.tipo === "localizar" && <lec2.DialogoLocalizador spec={lector.spec} buscar={lector.buscar} terminar={lector.fin} />}
          {lector.tipo === "nfc" && <lec2.DialogoNfc {...lector.spec} terminar={lector.fin} fallar={lector.fallar} />}
          {lector.tipo === "ocr" && <lec2.DialogoOcr spec={lector.spec} terminar={lector.fin} />}
        </div>
      )}
      {!dialogo && dialogosDatos[0] && (
        <div className="dialogo-fondo">
          <t2.VistaDialogoDatos key={dialogosDatos.length} d={dialogosDatos[0]} cerrar={() => setDialogosDatos((d) => d.slice(1))} />
        </div>
      )}
      {cargando.length > 0 && (
        <div className="cargando-fondo" role="status" aria-live="polite">
          <div className="cargando">
            <span className="cargando-rueda" aria-hidden="true" />
            {cargando.at(-1)}
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}
