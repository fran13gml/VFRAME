/**
 * El almacén en ficheros (modo ficheros, NUBE-MINIMA.md N1.1): la carpeta de trabajo con una carpeta por app. Es el
 * mismo formato de siempre, para que las apps sigan viajando con git y el runtime las lea igual:
 *
 *   carpeta de trabajo/
 *   ├─ .vframe-activa             app que sigue la vista previa
 *   ├─ .vframe-firma/privada.pem  clave del espacio para firmar versiones (0600)
 *   ├─ temas/<id>.json            sistemas de diseño propios
 *   └─ <app>/
 *      ├─ app.json · paginas/ · formularios/ · recursos/ · esquema.lock.json
 *      ├─ .env                    conexión de desarrollo y tokens de destinos (nunca en git)
 *      ├─ destinos.json · publicadas/NNNN.vframe.json
 *      └─ .vframe/                diario, historial, ia, propuestas, equipo.json
 */
import "server-only";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { EsquemaLock } from "@velneo-builder/conector";
import { nombreVersion, PaqueteVersion, SistemaDiseno } from "@velneo-builder/modelo";
import { generarClaves } from "@velneo-builder/modelo/servidor";
import { AlmacenFicheros } from "./almacen";
import type { AlmacenDeApp, Almacenes, Destino, ResumenApp } from "./almacenes";
import { carpetaApps, carpetaDe } from "./carpetas";
import { anotarDiario, leerDiario } from "./diario";
import { formatoEnv, leerEnv, ponerEnTextoEnv } from "./env";
import { anotarHistorial, inicioHistorial, leerHistorial } from "./historial";
import { anotarIA, gastoDeHoyPersona, leerRegistroIA } from "./ia/registro";
import { ID_APP } from "./id-app";
import { almacenPropuestas, guardarAjustesEquipo, leerAjustesEquipo } from "./propuestas";

/** Mismo nombre que lee el runtime (runtime/lib/app.ts). */
export const FICHERO_ACTIVA = ".vframe-activa";
const RE_DESTINO = /^[a-z][a-z0-9-]{0,30}$/;
const RE_RECURSO = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i;

/** Escritura atómica: quien lee (el runtime, otra pestaña) nunca ve un fichero a medias. */
function escribirAtomico(f: string, contenido: string | Buffer, modo?: number) {
  writeFileSync(`${f}.tmp`, contenido, modo ? { mode: modo } : undefined);
  renameSync(`${f}.tmp`, f);
}
const leerJson = <T>(f: string): T | null => {
  try {
    return JSON.parse(readFileSync(f, "utf8")) as T;
  } catch {
    return null;
  }
};

export function appActivaFicheros(): string | null {
  const f = join(carpetaApps(), FICHERO_ACTIVA);
  return existsSync(f) ? readFileSync(f, "utf8").trim() || null : null;
}

function listarApps(): ResumenApp[] {
  const base = carpetaApps();
  if (!existsSync(base)) return [];
  const activa = appActivaFicheros();
  const out: ResumenApp[] = [];
  for (const nombre of readdirSync(base)) {
    const dir = join(base, nombre);
    if (!ID_APP.test(nombre) || !existsSync(join(dir, "app.json"))) continue;
    try {
      const app = JSON.parse(readFileSync(join(dir, "app.json"), "utf8")) as { nombre?: string };
      const dirPaginas = join(dir, "paginas");
      const paginas = existsSync(dirPaginas) ? readdirSync(dirPaginas).filter((f) => f.endsWith(".json")) : [];
      let instancia: string | null = null;
      if (existsSync(join(dir, "esquema.lock.json"))) {
        const e = JSON.parse(readFileSync(join(dir, "esquema.lock.json"), "utf8")) as EsquemaLock;
        instancia = e.origen?.titulo ?? e.origen?.url ?? null;
      }
      const mtimes = [join(dir, "app.json"), ...paginas.map((f) => join(dirPaginas, f))].map((f) => statSync(f).mtimeMs);
      out.push({
        id: nombre,
        nombre: app.nombre ?? nombre,
        paginas: paginas.length,
        instancia,
        conEsquema: instancia !== null,
        conClave: existsSync(join(dir, ".env")),
        modificada: new Date(Math.max(...mtimes)).toISOString(),
        activa: activa === nombre,
      });
    } catch {
      // Una app ilegible no impide ver las demás.
    }
  }
  return out.sort((a, b) => b.modificada.localeCompare(a.modificada));
}

function deApp(id: string): AlmacenDeApp {
  const dir = carpetaDe(id);
  const rutaEnv = join(dir, ".env");
  const rutaEsquema = join(dir, "esquema.lock.json");
  const rutaDestinos = join(dir, "destinos.json");
  const dirPublicadas = join(dir, "publicadas");
  const dirRecursos = join(dir, "recursos");
  const recursos = (): { ruta: string; bytes: number; fichero: string }[] => {
    if (!existsSync(dirRecursos)) return [];
    const out: { ruta: string; bytes: number; fichero: string }[] = [];
    const ver = (d: string) => {
      for (const f of readdirSync(d)) {
        const r = join(d, f);
        const st = statSync(r);
        if (st.isDirectory()) ver(r);
        else {
          const rel = relative(dirRecursos, r).split(sep).join("/");
          if (RE_RECURSO.test(rel)) out.push({ ruta: rel, bytes: st.size, fichero: r });
        }
      }
    };
    ver(dirRecursos);
    return out.sort((a, b) => a.ruta.localeCompare(b.ruta));
  };
  return {
    definicion: new AlmacenFicheros(dir),
    esquema: {
      leer: async () => (existsSync(rutaEsquema) ? leerJson<EsquemaLock>(rutaEsquema) : null),
      guardar: async (e) => escribirAtomico(rutaEsquema, `${JSON.stringify(e, null, 2)}\n`),
    },
    secretos: {
      leer: async () => (existsSync(rutaEnv) ? leerEnv(readFileSync(rutaEnv, "utf8")) : null),
      poner: async (nombre, valor) => {
        const texto = existsSync(rutaEnv) ? readFileSync(rutaEnv, "utf8") : "";
        escribirAtomico(rutaEnv, ponerEnTextoEnv(texto, nombre, valor), 0o600);
      },
    },
    destinos: {
      leer: async () => {
        const d = existsSync(rutaDestinos) ? leerJson<Destino[]>(rutaDestinos) : null;
        return Array.isArray(d) ? d.filter((x) => RE_DESTINO.test(x.id) && typeof x.url === "string") : [];
      },
      guardar: async (lista) => writeFileSync(rutaDestinos, `${JSON.stringify(lista, null, 2)}\n`, "utf8"),
    },
    versiones: {
      listar: async () => {
        if (!existsSync(dirPublicadas)) return [];
        return readdirSync(dirPublicadas)
          .filter((f) => /^\d{4,}\.vframe\.json$/.test(f))
          .flatMap((f) => {
            const p = leerJson<PaqueteVersion>(join(dirPublicadas, f));
            return p ? [p] : [];
          })
          .sort((a, b) => b.version - a.version);
      },
      leer: async (n) => {
        const f = join(dirPublicadas, `${nombreVersion(n)}.vframe.json`);
        if (!existsSync(f)) return null;
        const r = PaqueteVersion.safeParse(leerJson(f));
        return r.success ? r.data : null;
      },
      guardar: async (p) => {
        mkdirSync(dirPublicadas, { recursive: true });
        writeFileSync(join(dirPublicadas, `${nombreVersion(p.version)}.vframe.json`), JSON.stringify(p), "utf8");
      },
    },
    recursos: {
      listar: async () => recursos().map(({ ruta, bytes }) => ({ ruta, bytes })),
      leer: async (ruta) => {
        const r = recursos().find((x) => x.ruta === ruta);
        return r ? readFileSync(r.fichero) : null;
      },
      guardar: async (ruta, datos) => {
        if (!RE_RECURSO.test(ruta)) throw new Error(`Ruta de recurso no válida: «${ruta}»`);
        const f = join(dirRecursos, ...ruta.split("/"));
        mkdirSync(join(f, ".."), { recursive: true });
        escribirAtomico(f, datos);
      },
    },
    diario: { anotar: (e) => anotarDiario(id, e), leer: (meses) => leerDiario(id, meses) },
    historial: { anotar: (g) => anotarHistorial(id, g), leer: (desde) => leerHistorial(id, desde), inicio: () => inicioHistorial(id) },
    ia: { anotar: (e) => anotarIA(id, e), leer: (dias) => leerRegistroIA(id, dias) },
    propuestas: almacenPropuestas(id),
    equipo: { leer: () => leerAjustesEquipo(id), guardar: (a) => guardarAjustesEquipo(id, a) },
  };
}

const carpetaTemas = () => join(carpetaApps(), "temas");
function leerTema(id: string): SistemaDiseno | null {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return null;
  const f = join(carpetaTemas(), `${id}.json`);
  if (!existsSync(f)) return null;
  const r = SistemaDiseno.safeParse(leerJson(f));
  return r.success ? r.data : null;
}

export function almacenesFicheros(): Almacenes {
  return {
    get origen() {
      return carpetaApps();
    },
    apps: {
      listar: async () => listarApps(),
      existe: async (id) => existsSync(carpetaDe(id)),
      crear: async (id, a) => {
        const dir = carpetaDe(id);
        if (existsSync(dir)) throw new Error(`Ya hay una app «${id}»`);
        const tmp = join(carpetaApps(), `.creando-${id}`);
        try {
          for (const c of ["paginas", "formularios"]) mkdirSync(join(tmp, c), { recursive: true });
          const escribir = (fich: string, datos: unknown) => writeFileSync(join(tmp, fich), typeof datos === "string" ? datos : `${JSON.stringify(datos, null, 2)}\n`, "utf8");
          escribir("app.json", a.app);
          for (const p of a.paginas) escribir(p.fichero, p.datos);
          if (a.esquema) escribir("esquema.lock.json", a.esquema);
          escribir(".env", formatoEnv(a.secretos));
          escribir(".gitignore", ".env\n");
          renameSync(tmp, dir);
        } catch (e) {
          rmSync(tmp, { recursive: true, force: true });
          throw e;
        }
      },
      marcarActiva: async (id) => {
        carpetaDe(id);
        mkdirSync(carpetaApps(), { recursive: true });
        escribirAtomico(join(carpetaApps(), FICHERO_ACTIVA), `${id}\n`);
      },
    },
    app: deApp,
    temas: {
      leer: async (id) => leerTema(id),
      listar: async () => {
        const d = carpetaTemas();
        if (!existsSync(d)) return [];
        return readdirSync(d)
          .filter((f) => f.endsWith(".json"))
          .map((f) => leerTema(f.slice(0, -5)))
          .filter((s): s is SistemaDiseno => !!s);
      },
      guardar: async (s) => {
        mkdirSync(carpetaTemas(), { recursive: true });
        escribirAtomico(join(carpetaTemas(), `${s.id}.json`), `${JSON.stringify(s, null, 2)}\n`);
      },
    },
    clavePrivada: async () => {
      const dir = join(carpetaApps(), ".vframe-firma");
      const r = join(dir, "privada.pem");
      if (existsSync(r)) return readFileSync(r, "utf8");
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const { privada } = generarClaves();
      writeFileSync(r, privada, { encoding: "utf8", mode: 0o600 });
      try {
        chmodSync(r, 0o600);
      } catch {
        /* Windows */
      }
      return privada;
    },
    gastoDeHoyPersona,
  };
}
