/**
 * El almacén en PostgreSQL (NUBE-MINIMA.md §7): la misma interfaz que el de ficheros (`almacenes.ts`), para un
 * espacio de trabajo. Cada operación va en una transacción del espacio (`enEspacio`): la seguridad por fila de la
 * base de datos impide ver o tocar otro espacio aunque aquí hubiera un error.
 */
import "server-only";
import type pg from "pg";
import type { EsquemaLock } from "@velneo-builder/conector";
import { ficheroDe, igualContenido, MAX_RECURSOS, migrarApp, PaqueteVersion, SistemaDiseno, type EntradaDiario, type GuardadoHistorial, type Propuesta } from "@velneo-builder/modelo";
import { generarClaves } from "@velneo-builder/modelo/servidor";
import { ConflictoGuardado, type Almacen, type Definicion, type OpcionesGuardar, type ResultadoAlmacen } from "../almacen";
import type { AjustesEquipo, AlmacenDeApp, Almacenes, Destino, EntradaRegistroIA, NuevaApp, ResumenApp } from "../almacenes";
import { idAppValido } from "../id-app";
import { enEspacio } from "./bd";
import { cifrar, descifrar } from "./cifrado";

type Crudo = Record<string, unknown>;
const docDe = (p: Crudo) => `pagina:${String(p.id)}`;
const diaUTC = (d: Date) => d.toISOString().slice(0, 10);
const RE_RECURSO = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i;

/** Una app que no existe en el espacio: el mismo error que daría el modo ficheros. */
async function exigirApp(c: pg.PoolClient, app: string) {
  const r = await c.query("SELECT 1 FROM apps WHERE id = $1", [app]);
  if (!r.rowCount) throw new Error(`No hay ninguna app «${app}» en este espacio`);
}

class DefinicionPostgres implements Almacen {
  constructor(
    readonly espacio: string,
    readonly app: string,
  ) {}

  async cargar(): Promise<Definicion> {
    return enEspacio(this.espacio, async (c) => {
      await exigirApp(c, this.app);
      const docs = (await c.query<{ doc: string; contenido: Crudo; revision: number }>("SELECT doc, contenido, revision FROM documentos WHERE app = $1", [this.app])).rows;
      const appDoc = docs.find((d) => d.doc === "app");
      if (!appDoc) throw new Error(`La app «${this.app}» no tiene app.json`);
      // El mismo orden que en ficheros: páginas y luego formularios, por nombre de fichero.
      const paginas = docs
        .filter((d) => d.doc !== "app")
        .map((d) => ({ fichero: ficheroDe(d.contenido), datos: d.contenido }))
        .sort((a, b) => (a.fichero.startsWith("formularios/") === b.fichero.startsWith("formularios/") ? a.fichero.localeCompare(b.fichero) : a.fichero.startsWith("formularios/") ? 1 : -1));
      const m = migrarApp({ app: appDoc.contenido, paginas });
      if (m.error) throw new Error(m.error);
      const avisos = m.aplicadas.length ? [`Formato migrado (${m.aplicadas.join(", ")}): se guardará en la versión actual`, ...m.avisos] : [];
      const esq = (await c.query<{ contenido: EsquemaLock }>("SELECT contenido FROM esquemas WHERE app = $1", [this.app])).rows[0];
      if (!esq) avisos.push("Sin esquema: no se comprueban tablas, campos ni procesos");
      return {
        origen: `espacio ${this.espacio}`,
        app: m.app.app,
        paginas: m.app.paginas.map((p) => p.datos as Crudo),
        esquema: esq?.contenido ?? null,
        avisos,
        revisiones: Object.fromEntries(docs.map((d) => [d.doc, d.revision])),
      };
    });
  }

  /**
   * Guarda solo los documentos que cambian (como en ficheros) y devuelve cómo estaban. Con `revisiones`, si otra
   * persona guardó alguno de los que cambian, no escribe nada y lanza ConflictoGuardado.
   */
  async guardar(app: Crudo, paginas: Crudo[], o: OpcionesGuardar = {}): Promise<ResultadoAlmacen> {
    for (const p of paginas) if (!/^[a-z][a-zA-Z0-9_]*$/.test(String(p.id ?? ""))) throw new Error(`Id de página no válido: "${String(p.id)}"`);
    return enEspacio(this.espacio, async (c) => {
      await exigirApp(c, this.app);
      // FOR UPDATE: dos guardados a la vez de la misma app van uno detrás de otro.
      const filas = (await c.query<{ doc: string; contenido: Crudo; revision: number; autor: string | null }>("SELECT doc, contenido, revision, autor FROM documentos WHERE app = $1 FOR UPDATE", [this.app])).rows;
      const viejos = new Map(filas.map((f) => [f.doc, f]));
      const nuevos = new Map<string, Crudo>([["app", app], ...paginas.map((p) => [docDe(p), p] as [string, Crudo])]);
      const cambian = [...nuevos].filter(([doc, v]) => !igualContenido(viejos.get(doc)?.contenido, v)).map(([doc]) => doc);
      const borrar = [...viejos.keys()].filter((d) => d !== "app" && !nuevos.has(d));
      if (o.revisiones) {
        const choques = [...cambian, ...borrar].filter((d) => viejos.has(d) && o.revisiones![d] !== viejos.get(d)!.revision);
        if (choques.length) throw new ConflictoGuardado(choques, Object.fromEntries(choques.map((d) => [d, viejos.get(d)!.autor])));
      }
      for (const doc of cambian)
        await c.query(
          `INSERT INTO documentos (espacio, app, doc, contenido, autor) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3, $4)
           ON CONFLICT (espacio, app, doc) DO UPDATE SET contenido = EXCLUDED.contenido, revision = documentos.revision + 1, actualizado = now(), autor = EXCLUDED.autor`,
          [this.app, doc, JSON.stringify(nuevos.get(doc)), o.autor ?? null],
        );
      if (borrar.length) await c.query("DELETE FROM documentos WHERE app = $1 AND doc = ANY($2)", [this.app, borrar]);
      if (cambian.includes("app")) await c.query("UPDATE apps SET nombre = $2 WHERE id = $1", [this.app, String(app.nombre ?? this.app)]);
      const revisiones = Object.fromEntries((await c.query<{ doc: string; revision: number }>("SELECT doc, revision FROM documentos WHERE app = $1", [this.app])).rows.map((r) => [r.doc, r.revision]));
      const appAntes = viejos.get("app")?.contenido;
      const antes = appAntes ? { app: appAntes, paginas: filas.filter((f) => f.doc !== "app").map((f) => f.contenido) } : null;
      return { antes, escritos: cambian.length + borrar.length, revisiones };
    });
  }
}

function deApp(espacio: string, id: string): AlmacenDeApp {
  idAppValido(id);
  const en = <T>(fn: (c: pg.PoolClient) => Promise<T>) => enEspacio(espacio, fn);
  const sitio = (nombre: string) => `${espacio}/${id}/${nombre}`;
  return {
    definicion: new DefinicionPostgres(espacio, id),
    esquema: {
      leer: () => en(async (c) => (await c.query<{ contenido: EsquemaLock }>("SELECT contenido FROM esquemas WHERE app = $1", [id])).rows[0]?.contenido ?? null),
      guardar: (e) =>
        en(async (c) => {
          await c.query(
            `INSERT INTO esquemas (espacio, app, contenido) VALUES (current_setting('vframe.espacio')::uuid, $1, $2)
             ON CONFLICT (espacio, app) DO UPDATE SET contenido = EXCLUDED.contenido, actualizado = now()`,
            [id, JSON.stringify(e)],
          );
        }),
    },
    secretos: {
      leer: () =>
        en(async (c) => {
          const filas = (await c.query<{ nombre: string; valor: Buffer }>("SELECT nombre, valor FROM secretos WHERE app = $1 ORDER BY nombre", [id])).rows;
          if (!filas.length) return null;
          return Object.fromEntries(filas.map((f) => [f.nombre, descifrar(f.valor, sitio(f.nombre))]));
        }),
      poner: (nombre, valor) =>
        en(async (c) => {
          if (valor === null) await c.query("DELETE FROM secretos WHERE app = $1 AND nombre = $2", [id, nombre]);
          else
            await c.query(
              `INSERT INTO secretos (espacio, app, nombre, valor) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3)
               ON CONFLICT (espacio, app, nombre) DO UPDATE SET valor = EXCLUDED.valor`,
              [id, nombre, cifrar(valor, sitio(nombre))],
            );
        }),
    },
    destinos: {
      leer: () => en(async (c) => (await c.query<Destino>("SELECT id, nombre, url FROM destinos WHERE app = $1 ORDER BY orden, id", [id])).rows),
      guardar: (lista) =>
        en(async (c) => {
          await c.query("DELETE FROM destinos WHERE app = $1", [id]);
          for (const [i, d] of lista.entries()) await c.query("INSERT INTO destinos (espacio, app, id, nombre, url, orden) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3, $4, $5)", [id, d.id, d.nombre, d.url, i]);
        }),
    },
    versiones: {
      listar: () => en(async (c) => (await c.query<{ paquete: PaqueteVersion }>("SELECT paquete FROM versiones WHERE app = $1 ORDER BY version DESC", [id])).rows.map((r) => r.paquete)),
      leer: (n) =>
        en(async (c) => {
          const p = (await c.query<{ paquete: unknown }>("SELECT paquete FROM versiones WHERE app = $1 AND version = $2", [id, n])).rows[0]?.paquete;
          const r = p ? PaqueteVersion.safeParse(p) : null;
          return r?.success ? r.data : null;
        }),
      guardar: (p) =>
        en(async (c) => {
          // jsonb reordena las claves: da igual, la firma va sobre el JSON canónico (claves ordenadas).
          await c.query(
            `INSERT INTO versiones (espacio, app, version, paquete) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3)
             ON CONFLICT (espacio, app, version) DO UPDATE SET paquete = EXCLUDED.paquete`,
            [id, p.version, JSON.stringify(p)],
          );
        }),
    },
    recursos: {
      listar: () => en(async (c) => (await c.query<{ ruta: string; bytes: number }>("SELECT ruta, octet_length(datos)::int AS bytes FROM recursos WHERE app = $1 ORDER BY ruta", [id])).rows),
      leer: (ruta) => en(async (c) => (await c.query<{ datos: Buffer }>("SELECT datos FROM recursos WHERE app = $1 AND ruta = $2", [id, ruta])).rows[0]?.datos ?? null),
      guardar: (ruta, datos) =>
        en(async (c) => {
          if (!RE_RECURSO.test(ruta)) throw new Error(`Ruta de recurso no válida: «${ruta}»`);
          const total = Number((await c.query<{ n: string }>("SELECT coalesce(sum(octet_length(datos)), 0) AS n FROM recursos WHERE app = $1 AND ruta <> $2", [id, ruta])).rows[0]!.n);
          if (total + datos.length > MAX_RECURSOS) throw new Error("Los recursos de la app pasan de 20 MB");
          await c.query(
            `INSERT INTO recursos (espacio, app, ruta, datos) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3)
             ON CONFLICT (espacio, app, ruta) DO UPDATE SET datos = EXCLUDED.datos`,
            [id, ruta, datos],
          );
        }),
    },
    diario: {
      anotar: (e) => en(async (c) => void (await c.query("INSERT INTO diario (espacio, app, cuando, autor, entrada) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3, $4)", [id, e.cuando, e.autor, JSON.stringify(e)]))),
      leer: (meses = 3) =>
        en(async (c) => {
          const desde = new Date();
          desde.setUTCDate(1);
          desde.setUTCMonth(desde.getUTCMonth() - (meses - 1));
          return (await c.query<{ entrada: EntradaDiario }>("SELECT entrada FROM diario WHERE app = $1 AND cuando >= $2 ORDER BY cuando, n", [id, `${desde.toISOString().slice(0, 7)}-01T00:00:00Z`])).rows.map((r) => r.entrada);
        }),
    },
    historial: {
      anotar: (g) => en(async (c) => void (await c.query("INSERT INTO historial (espacio, app, cuando, autor, guardado) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3, $4)", [id, g.cuando, g.autor, JSON.stringify(g)]))),
      leer: (desde = "") =>
        en(async (c) => (await c.query<{ guardado: GuardadoHistorial }>("SELECT guardado FROM historial WHERE app = $1 AND ($2 = '' OR cuando >= $2::timestamptz) ORDER BY cuando, n", [id, desde])).rows.map((r) => r.guardado)),
      inicio: () => en(async (c) => (await c.query<{ guardado: GuardadoHistorial }>("SELECT guardado FROM historial WHERE app = $1 ORDER BY cuando, n LIMIT 1", [id])).rows[0]?.guardado.cuando ?? null),
    },
    ia: {
      anotar: (e) => en(async (c) => void (await c.query("INSERT INTO registro_ia (espacio, app, cuando, autor, entrada) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3, $4)", [id, e.cuando, e.autor ?? null, JSON.stringify(e)]))),
      leer: (dias = 30) =>
        en(async (c) => {
          const desde = diaUTC(new Date(Date.now() - (dias - 1) * 86_400_000));
          return (await c.query<{ entrada: EntradaRegistroIA }>("SELECT entrada FROM registro_ia WHERE app = $1 AND cuando >= $2 ORDER BY cuando, n", [id, `${desde}T00:00:00Z`])).rows.map((r) => r.entrada);
        }),
    },
    propuestas: {
      listar: () => en(async (c) => (await c.query<{ contenido: Propuesta }>("SELECT contenido FROM propuestas WHERE app = $1 ORDER BY actualizada DESC", [id])).rows.map((r) => r.contenido)),
      leer: (pid) => en(async (c) => (await c.query<{ contenido: Propuesta }>("SELECT contenido FROM propuestas WHERE app = $1 AND id = $2", [id, pid])).rows[0]?.contenido ?? null),
      guardar: (p) =>
        en(async (c) => {
          await c.query(
            `INSERT INTO propuestas (espacio, app, id, contenido, actualizada) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3, $4)
             ON CONFLICT (espacio, app, id) DO UPDATE SET contenido = EXCLUDED.contenido, actualizada = EXCLUDED.actualizada`,
            [id, p.id, JSON.stringify(p), p.actualizada],
          );
        }),
    },
    equipo: {
      leer: () => en(async (c) => ({ proteger: (await c.query<{ ajustes: AjustesEquipo }>("SELECT ajustes FROM equipo WHERE app = $1", [id])).rows[0]?.ajustes.proteger === true })),
      guardar: (a) =>
        en(async (c) => {
          await c.query(
            `INSERT INTO equipo (espacio, app, ajustes) VALUES (current_setting('vframe.espacio')::uuid, $1, $2)
             ON CONFLICT (espacio, app) DO UPDATE SET ajustes = EXCLUDED.ajustes`,
            [id, JSON.stringify(a)],
          );
        }),
    },
  };
}

/** Crear un espacio (con N1.3, al dar de alta una cuenta o desde el panel del propietario). */
export async function crearEspacio(id: string, nombre: string): Promise<void> {
  await enEspacio(id, async (c) => void (await c.query("INSERT INTO espacios (id, nombre) VALUES ($1, $2)", [id, nombre])));
}

export function almacenesPostgres(espacio: string): Almacenes {
  const en = <T>(fn: (c: pg.PoolClient) => Promise<T>) => enEspacio(espacio, fn);
  return {
    origen: `espacio ${espacio}`,
    apps: {
      listar: () =>
        en(async (c) => {
          const filas = (
            await c.query<{ id: string; nombre: string; paginas: number; esquema: EsquemaLock["origen"] | null; con_esquema: boolean; con_clave: boolean; modificada: Date }>(
              `SELECT a.id, a.nombre,
                 (SELECT count(*)::int FROM documentos d WHERE d.app = a.id AND d.doc <> 'app' AND coalesce(d.contenido->>'tipo', '') <> 'formulario') AS paginas,
                 (SELECT e.contenido->'origen' FROM esquemas e WHERE e.app = a.id) AS esquema,
                 EXISTS (SELECT 1 FROM esquemas e WHERE e.app = a.id) AS con_esquema,
                 EXISTS (SELECT 1 FROM secretos s WHERE s.app = a.id) AS con_clave,
                 coalesce((SELECT max(d.actualizado) FROM documentos d WHERE d.app = a.id), a.creada) AS modificada
               FROM apps a`,
            )
          ).rows;
          return filas
            .map(
              (f): ResumenApp => ({
                id: f.id,
                nombre: f.nombre,
                paginas: f.paginas,
                instancia: f.esquema?.titulo ?? f.esquema?.url ?? null,
                conEsquema: f.con_esquema,
                conClave: f.con_clave,
                modificada: new Date(f.modificada).toISOString(),
                activa: false,
              }),
            )
            .sort((a, b) => b.modificada.localeCompare(a.modificada));
        }),
      existe: (id) => en(async (c) => !!(await c.query("SELECT 1 FROM apps WHERE id = $1", [idAppValido(id)])).rowCount),
      crear: (id, a: NuevaApp) =>
        en(async (c) => {
          idAppValido(id);
          if ((await c.query("SELECT 1 FROM apps WHERE id = $1", [id])).rowCount) throw new Error(`Ya hay una app «${id}»`);
          await c.query("INSERT INTO apps (espacio, id, nombre) VALUES (current_setting('vframe.espacio')::uuid, $1, $2)", [id, String(a.app.nombre ?? id)]);
          await c.query("INSERT INTO documentos (espacio, app, doc, contenido) VALUES (current_setting('vframe.espacio')::uuid, $1, 'app', $2)", [id, JSON.stringify(a.app)]);
          for (const p of a.paginas) await c.query("INSERT INTO documentos (espacio, app, doc, contenido) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3)", [id, docDe(p.datos), JSON.stringify(p.datos)]);
          if (a.esquema) await c.query("INSERT INTO esquemas (espacio, app, contenido) VALUES (current_setting('vframe.espacio')::uuid, $1, $2)", [id, JSON.stringify(a.esquema)]);
          for (const [nombre, valor] of Object.entries(a.secretos))
            await c.query("INSERT INTO secretos (espacio, app, nombre, valor) VALUES (current_setting('vframe.espacio')::uuid, $1, $2, $3)", [id, nombre, cifrar(valor, `${espacio}/${id}/${nombre}`)]);
        }),
      // En la nube no hay «app activa»: la vista previa va por borradores de cada sesión (N1.4).
      marcarActiva: async () => undefined,
    },
    app: (id) => deApp(espacio, id),
    temas: {
      leer: (id) =>
        en(async (c) => {
          const r = SistemaDiseno.safeParse((await c.query<{ contenido: unknown }>("SELECT contenido FROM temas WHERE id = $1", [id])).rows[0]?.contenido);
          return r.success ? r.data : null;
        }),
      listar: () => en(async (c) => (await c.query<{ contenido: unknown }>("SELECT contenido FROM temas ORDER BY id")).rows.flatMap((r) => { const s = SistemaDiseno.safeParse(r.contenido); return s.success ? [s.data] : []; })),
      guardar: (s) =>
        en(async (c) => {
          await c.query(
            `INSERT INTO temas (espacio, id, contenido) VALUES (current_setting('vframe.espacio')::uuid, $1, $2)
             ON CONFLICT (espacio, id) DO UPDATE SET contenido = EXCLUDED.contenido`,
            [s.id, JSON.stringify(s)],
          );
        }),
    },
    clavePrivada: () =>
      en(async (c) => {
        const sitio = `${espacio}/firma`;
        const ya = (await c.query<{ privada: Buffer }>("SELECT privada FROM firma")).rows[0];
        if (ya) return descifrar(ya.privada, sitio);
        const { privada } = generarClaves();
        await c.query("INSERT INTO firma (espacio, privada) VALUES (current_setting('vframe.espacio')::uuid, $1) ON CONFLICT (espacio) DO NOTHING", [cifrar(privada, sitio)]);
        // Si otro la creó a la vez, gana la suya.
        return descifrar((await c.query<{ privada: Buffer }>("SELECT privada FROM firma")).rows[0]!.privada, sitio);
      }),
    gastoDeHoyPersona: (autor) =>
      en(async (c) => Number((await c.query<{ total: string | null }>("SELECT sum((entrada->>'costeUSD')::float8) AS total FROM registro_ia WHERE autor = $1 AND cuando >= $2", [autor, `${diaUTC(new Date())}T00:00:00Z`])).rows[0]?.total ?? 0)),
  };
}
