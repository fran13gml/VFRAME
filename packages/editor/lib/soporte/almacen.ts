/**
 * Soporte (E4): incidencias, su conversación y los canales con los runtimes de producción, en PostgreSQL
 * (solo en la nube, decisión de Frankie). Todo lo de un espacio va con seguridad por fila; el canal se busca por la
 * huella de su token, como las sesiones.
 */
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type pg from "pg";
import { enContexto, enEspacio } from "../postgres/bd";
import {
  caduca,
  DIAS_CIERRE,
  metricas,
  sePublica,
  TIPO_INICIAL,
  trasCliente,
  trasCrearPropuesta,
  trasPedirRevision,
  type EstadoIncidencia,
  type Metricas,
  type MotivoIncidencia,
  type RespuestaCliente,
  type TipoIncidencia,
} from "./reglas";

export interface Incidencia {
  numero: number;
  app: string;
  destino: string | null;
  titulo: string;
  motivo: MotivoIncidencia;
  tipo: TipoIncidencia;
  estado: EstadoIncidencia;
  asignado: { id: string; nombre: string } | null;
  usuario: { id: string; nombre: string };
  rol: string;
  contexto: Record<string, unknown>;
  propuesta: string | null;
  version: number | null;
  creada: string;
  actualizada: string;
  primeraRespuesta: string | null;
  publicada: string | null;
  cerrada: string | null;
  reaperturas: number;
  /** Mensajes del cliente sin contestar por el equipo (para el tablero). */
  pendiente?: boolean;
}

export interface Mensaje {
  n: number;
  autor: "cliente" | "equipo" | "sistema";
  nombre: string;
  texto: string;
  interno: boolean;
  cuando: string;
}

export interface Canal {
  espacio: string;
  app: string;
  destino: string;
}

const huella = (token: string) => createHash("sha256").update(token).digest();
export const nuevoTokenSoporte = () => randomBytes(32).toString("base64url");

const FILA = `i.numero, i.app, i.destino, i.titulo, i.motivo, i.tipo, i.estado, i.asignado, c.nombre AS asignado_nombre, i.usuario_id,
  i.usuario_nombre, i.rol, i.contexto, i.propuesta, i.version, i.creada, i.actualizada, i.primera_respuesta, i.publicada, i.cerrada, i.reaperturas`;

type Fila = {
  numero: number;
  app: string;
  destino: string | null;
  titulo: string;
  motivo: MotivoIncidencia;
  tipo: TipoIncidencia;
  estado: EstadoIncidencia;
  asignado: string | null;
  asignado_nombre: string | null;
  usuario_id: string;
  usuario_nombre: string;
  rol: string;
  contexto: Record<string, unknown>;
  propuesta: string | null;
  version: number | null;
  creada: Date;
  actualizada: Date;
  primera_respuesta: Date | null;
  publicada: Date | null;
  cerrada: Date | null;
  reaperturas: number;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
const deFila = (f: Fila): Incidencia => ({
  numero: f.numero,
  app: f.app,
  destino: f.destino,
  titulo: f.titulo,
  motivo: f.motivo,
  tipo: f.tipo,
  estado: f.estado,
  asignado: f.asignado ? { id: f.asignado, nombre: f.asignado_nombre ?? "" } : null,
  usuario: { id: f.usuario_id, nombre: f.usuario_nombre },
  rol: f.rol,
  contexto: f.contexto ?? {},
  propuesta: f.propuesta,
  version: f.version,
  creada: iso(f.creada)!,
  actualizada: iso(f.actualizada)!,
  primeraRespuesta: iso(f.primera_respuesta),
  publicada: iso(f.publicada),
  cerrada: iso(f.cerrada),
  reaperturas: f.reaperturas,
});

async function mensajes(c: pg.PoolClient, espacio: string, numero: number, conInternos: boolean): Promise<Mensaje[]> {
  const r = await c.query<{ n: string; autor: Mensaje["autor"]; nombre: string; texto: string; interno: boolean; cuando: Date }>(
    `SELECT n, autor, nombre, texto, interno, cuando FROM incidencia_mensajes WHERE espacio = $1 AND numero = $2 ${conInternos ? "" : "AND NOT interno"} ORDER BY n`,
    [espacio, numero],
  );
  return r.rows.map((m) => ({ n: Number(m.n), autor: m.autor, nombre: m.nombre, texto: m.texto, interno: m.interno, cuando: iso(m.cuando)! }));
}

async function escribir(c: pg.PoolClient, espacio: string, numero: number, m: { autor: Mensaje["autor"]; cuenta?: string | null; nombre?: string; texto: string; interno?: boolean }) {
  await c.query("INSERT INTO incidencia_mensajes (espacio, numero, autor, cuenta, nombre, texto, interno) VALUES ($1, $2, $3, $4, $5, $6, $7)", [
    espacio,
    numero,
    m.autor,
    m.cuenta ?? null,
    (m.nombre ?? "").slice(0, 80),
    m.texto.slice(0, 5000),
    !!m.interno,
  ]);
}

// ---------------------------------------------------------------- canales (runtime ↔ nube)

/** Pone (o cambia) el canal de una app × destino con un token nuevo. El anterior deja de valer. */
export async function ponerCanal(espacio: string, app: string, destino: string, token: string, activo = true) {
  await enEspacio(espacio, async (c) => {
    await c.query("DELETE FROM canales_soporte WHERE espacio = $1 AND app = $2 AND destino = $3", [espacio, app, destino]);
    await c.query("INSERT INTO canales_soporte (huella, espacio, app, destino, activo) VALUES ($1, $2, $3, $4, $5)", [huella(token), espacio, app, destino, activo]);
  });
}

export async function activarCanal(espacio: string, app: string, destino: string, activo: boolean): Promise<boolean> {
  return enEspacio(espacio, async (c) => ((await c.query("UPDATE canales_soporte SET activo = $4 WHERE espacio = $1 AND app = $2 AND destino = $3", [espacio, app, destino, activo])).rowCount ?? 0) > 0);
}

export async function canalesDe(espacio: string, app: string): Promise<{ destino: string; activo: boolean; usado: string | null }[]> {
  return enEspacio(espacio, async (c) =>
    (await c.query<{ destino: string; activo: boolean; usado: Date | null }>("SELECT destino, activo, usado FROM canales_soporte WHERE espacio = $1 AND app = $2 ORDER BY destino", [espacio, app])).rows.map((f) => ({
      destino: f.destino,
      activo: f.activo,
      usado: iso(f.usado),
    })),
  );
}

/** El canal de un token (solo si está activo). */
export async function canalDeToken(token: string | null | undefined): Promise<Canal | null> {
  if (!token || token.length < 30 || token.length > 100) return null;
  return enContexto({}, async (c) => {
    const f = (await c.query<Canal>("SELECT espacio, app, destino FROM canales_soporte WHERE huella = $1 AND activo", [huella(token)])).rows[0];
    if (!f) return null;
    await c.query("UPDATE canales_soporte SET usado = now() WHERE huella = $1 AND (usado IS NULL OR usado < now() - interval '1 minute')", [huella(token)]);
    return { espacio: f.espacio, app: f.app, destino: f.destino };
  });
}

// ---------------------------------------------------------------- lado del cliente (llega por el runtime)

export interface NuevaDesdeCliente {
  motivo: MotivoIncidencia;
  texto: string;
  usuario: { id: string; nombre: string };
  rol: string;
  contexto: Record<string, unknown>;
}

/** Cierra las que llevan DIAS_CIERRE días publicadas sin que el cliente conteste. */
async function cerrarCaducadas(c: pg.PoolClient, espacio: string) {
  const r = await c.query<{ numero: number; publicada: Date; ultimo: Date | null }>(
    `SELECT i.numero, i.publicada, (SELECT max(m.cuando) FROM incidencia_mensajes m WHERE m.espacio = i.espacio AND m.numero = i.numero AND m.autor = 'cliente') AS ultimo
     FROM incidencias i WHERE i.espacio = $1 AND i.estado = 'publicada' AND i.publicada < now() - make_interval(days => $2)`,
    [espacio, DIAS_CIERRE],
  );
  for (const f of r.rows)
    if (caduca("publicada", f.publicada, f.ultimo)) {
      await c.query("UPDATE incidencias SET estado = 'cerrada', cerrada = now(), actualizada = now() WHERE espacio = $1 AND numero = $2", [espacio, f.numero]);
      await escribir(c, espacio, f.numero, { autor: "sistema", texto: `Cerrada sola: ${DIAS_CIERRE} días sin respuesta después de publicarse. Si vuelve a pasar, escribe aquí y se reabre.` });
    }
}

export async function crearDesdeCliente(canal: Canal, n: NuevaDesdeCliente): Promise<number> {
  const texto = n.texto.trim().slice(0, 5000);
  const titulo = (texto.split("\n")[0] ?? "").trim().slice(0, 120) || "Sin título";
  return enEspacio(canal.espacio, async (c) => {
    // El número es correlativo por espacio (INC-1, INC-2…): un cerrojo de la transacción evita repetirlo.
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`incidencias:${canal.espacio}`]);
    const numero = Number((await c.query<{ n: number }>("SELECT coalesce(max(numero), 0) + 1 AS n FROM incidencias WHERE espacio = $1", [canal.espacio])).rows[0]!.n);
    await c.query(
      `INSERT INTO incidencias (espacio, numero, app, destino, titulo, motivo, tipo, usuario_id, usuario_nombre, rol, contexto)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [canal.espacio, numero, canal.app, canal.destino, titulo, n.motivo, TIPO_INICIAL[n.motivo], n.usuario.id.slice(0, 200), n.usuario.nombre.slice(0, 80), n.rol.slice(0, 60), JSON.stringify(n.contexto)],
    );
    await escribir(c, canal.espacio, numero, { autor: "cliente", nombre: n.usuario.nombre, texto });
    return numero;
  });
}

export interface ResumenCliente {
  numero: number;
  titulo: string;
  estado: EstadoIncidencia;
  actualizada: string;
  /** Hay algo del equipo (o del sistema) después del último mensaje del cliente. */
  respuesta: boolean;
}

/** Las incidencias de ESTE usuario en esta app y destino. */
export async function listarDeUsuario(canal: Canal, usuario: string): Promise<ResumenCliente[]> {
  return enEspacio(canal.espacio, async (c) => {
    await cerrarCaducadas(c, canal.espacio);
    const r = await c.query<{ numero: number; titulo: string; estado: EstadoIncidencia; actualizada: Date; ultimo_cliente: Date | null; ultimo_otro: Date | null }>(
      `SELECT i.numero, i.titulo, i.estado, i.actualizada,
         (SELECT max(m.cuando) FROM incidencia_mensajes m WHERE m.espacio = i.espacio AND m.numero = i.numero AND m.autor = 'cliente') AS ultimo_cliente,
         (SELECT max(m.cuando) FROM incidencia_mensajes m WHERE m.espacio = i.espacio AND m.numero = i.numero AND m.autor <> 'cliente' AND NOT m.interno) AS ultimo_otro
       FROM incidencias i WHERE i.espacio = $1 AND i.app = $2 AND i.destino = $3 AND i.usuario_id = $4 ORDER BY i.actualizada DESC LIMIT 50`,
      [canal.espacio, canal.app, canal.destino, usuario],
    );
    return r.rows.map((f) => ({
      numero: f.numero,
      titulo: f.titulo,
      estado: f.estado,
      actualizada: iso(f.actualizada)!,
      respuesta: !!f.ultimo_otro && (!f.ultimo_cliente || f.ultimo_otro > f.ultimo_cliente),
    }));
  });
}

/** Una incidencia de este usuario, con la conversación visible para él (sin notas internas ni datos del equipo). */
export async function verDeUsuario(canal: Canal, usuario: string, numero: number): Promise<{ numero: number; titulo: string; estado: EstadoIncidencia; version: number | null; mensajes: Mensaje[] } | null> {
  return enEspacio(canal.espacio, async (c) => {
    await cerrarCaducadas(c, canal.espacio);
    const f = (
      await c.query<{ numero: number; titulo: string; estado: EstadoIncidencia; version: number | null }>(
        "SELECT numero, titulo, estado, version FROM incidencias WHERE espacio = $1 AND numero = $2 AND app = $3 AND destino = $4 AND usuario_id = $5",
        [canal.espacio, numero, canal.app, canal.destino, usuario],
      )
    ).rows[0];
    if (!f) return null;
    return { ...f, mensajes: await mensajes(c, canal.espacio, numero, false) };
  });
}

/** El cliente escribe (o confirma que está resuelto, o dice que sigue pasando). */
export async function escribirCliente(canal: Canal, usuario: { id: string; nombre: string }, numero: number, texto: string, r: RespuestaCliente): Promise<{ ok: true; estado: EstadoIncidencia; asignado: string | null } | { ok: false }> {
  return enEspacio(canal.espacio, async (c) => {
    const f = (
      await c.query<{ estado: EstadoIncidencia; asignado: string | null }>("SELECT estado, asignado FROM incidencias WHERE espacio = $1 AND numero = $2 AND app = $3 AND destino = $4 AND usuario_id = $5 FOR UPDATE", [
        canal.espacio,
        numero,
        canal.app,
        canal.destino,
        usuario.id,
      ])
    ).rows[0];
    if (!f) return { ok: false as const };
    const t = texto.trim() || (r === "resuelto" ? "Resuelto, gracias." : r === "sigue" ? "Sigue pasando." : "");
    if (!t) return { ok: false as const };
    await escribir(c, canal.espacio, numero, { autor: "cliente", nombre: usuario.nombre, texto: t });
    const sig = trasCliente(f.estado, r);
    await c.query(
      `UPDATE incidencias SET estado = $3, actualizada = now(), reaperturas = reaperturas + $4,
         cerrada = CASE WHEN $3 = 'cerrada' THEN now() ELSE NULL END,
         publicada = CASE WHEN $4 = 1 THEN NULL ELSE publicada END
       WHERE espacio = $1 AND numero = $2`,
      [canal.espacio, numero, sig.estado, sig.reabre ? 1 : 0],
    );
    if (sig.reabre) await escribir(c, canal.espacio, numero, { autor: "sistema", texto: "Reabierta: el cliente dice que sigue pasando." });
    return { ok: true as const, estado: sig.estado, asignado: f.asignado };
  });
}

// ---------------------------------------------------------------- lado del equipo (editor)

/** Todas las del tablero del espacio (las cerradas, solo las de los últimos 30 días). */
export async function tablero(espacio: string): Promise<Incidencia[]> {
  return enEspacio(espacio, async (c) => {
    await cerrarCaducadas(c, espacio);
    const r = await c.query<Fila & { pendiente: boolean }>(
      `SELECT ${FILA},
         coalesce((SELECT m.autor = 'cliente' FROM incidencia_mensajes m WHERE m.espacio = i.espacio AND m.numero = i.numero AND NOT m.interno ORDER BY m.n DESC LIMIT 1), false) AS pendiente
       FROM incidencias i LEFT JOIN cuentas c ON c.id = i.asignado
       WHERE i.espacio = $1 AND (i.estado <> 'cerrada' OR i.cerrada > now() - interval '30 days')
       ORDER BY i.actualizada DESC LIMIT 500`,
      [espacio],
    );
    return r.rows.map((f) => ({ ...deFila(f), pendiente: f.pendiente }));
  });
}

export async function detalle(espacio: string, numero: number): Promise<{ incidencia: Incidencia; mensajes: Mensaje[] } | null> {
  return enEspacio(espacio, async (c) => {
    const f = (await c.query<Fila>(`SELECT ${FILA} FROM incidencias i LEFT JOIN cuentas c ON c.id = i.asignado WHERE i.espacio = $1 AND i.numero = $2`, [espacio, numero])).rows[0];
    if (!f) return null;
    return { incidencia: deFila(f), mensajes: await mensajes(c, espacio, numero, true) };
  });
}

/** Cambios del equipo en la tarjeta. Devuelve false si no existe. */
export async function cambiar(espacio: string, numero: number, cambio: { estado?: EstadoIncidencia; tipo?: TipoIncidencia; asignado?: string | null }): Promise<boolean> {
  return enEspacio(espacio, async (c) => {
    const f = (await c.query<{ estado: EstadoIncidencia }>("SELECT estado FROM incidencias WHERE espacio = $1 AND numero = $2 FOR UPDATE", [espacio, numero])).rows[0];
    if (!f) return false;
    if (cambio.asignado) {
      // Solo se asigna a alguien del espacio.
      const es = (await c.query("SELECT 1 FROM miembros WHERE espacio = $1 AND cuenta = $2", [espacio, cambio.asignado])).rowCount;
      if (!es) return false;
    }
    const sets: string[] = ["actualizada = now()"];
    const vals: unknown[] = [espacio, numero];
    const poner = (col: string, v: unknown) => {
      vals.push(v);
      sets.push(`${col} = $${vals.length}`);
    };
    if (cambio.estado && cambio.estado !== f.estado) {
      poner("estado", cambio.estado);
      if (cambio.estado === "cerrada") sets.push("cerrada = now()");
      else sets.push("cerrada = NULL");
      if (cambio.estado === "publicada") sets.push("publicada = coalesce(publicada, now())");
    }
    if (cambio.tipo) poner("tipo", cambio.tipo);
    if (cambio.asignado !== undefined) poner("asignado", cambio.asignado);
    await c.query(`UPDATE incidencias SET ${sets.join(", ")} WHERE espacio = $1 AND numero = $2`, vals);
    return true;
  });
}

/** El equipo escribe: al cliente (y cuenta como primera respuesta) o una nota interna. */
export async function responder(espacio: string, numero: number, cuenta: { id: string; nombre: string }, texto: string, interno: boolean): Promise<boolean> {
  const t = texto.trim();
  if (!t) return false;
  return enEspacio(espacio, async (c) => {
    const f = (await c.query<{ estado: EstadoIncidencia }>("SELECT estado FROM incidencias WHERE espacio = $1 AND numero = $2 FOR UPDATE", [espacio, numero])).rows[0];
    if (!f) return false;
    await escribir(c, espacio, numero, { autor: "equipo", cuenta: cuenta.id, nombre: cuenta.nombre, texto: t, interno });
    await c.query(
      `UPDATE incidencias SET actualizada = now() ${interno ? "" : ", primera_respuesta = coalesce(primera_respuesta, now())"},
         estado = CASE WHEN estado = 'nueva' THEN 'analisis' ELSE estado END
       WHERE espacio = $1 AND numero = $2`,
      [espacio, numero],
    );
    return true;
  });
}

/** Enlaza la propuesta creada desde la incidencia (y pasa a En curso). */
export async function enlazarPropuesta(espacio: string, numero: number, propuesta: string, cuenta: { id: string; nombre: string }): Promise<boolean> {
  return enEspacio(espacio, async (c) => {
    const f = (await c.query<{ estado: EstadoIncidencia }>("SELECT estado FROM incidencias WHERE espacio = $1 AND numero = $2 FOR UPDATE", [espacio, numero])).rows[0];
    if (!f) return false;
    await c.query("UPDATE incidencias SET propuesta = $3, estado = $4, actualizada = now() WHERE espacio = $1 AND numero = $2", [espacio, numero, propuesta, trasCrearPropuesta(f.estado)]);
    await escribir(c, espacio, numero, { autor: "sistema", interno: true, texto: `${cuenta.nombre} crea la propuesta de cambio «${propuesta}».` });
    return true;
  });
}

/** Las incidencias enlazadas a una propuesta (para enseñarlas en ella). */
export async function deLaPropuesta(espacio: string, app: string, propuesta: string): Promise<{ numero: number; titulo: string; estado: EstadoIncidencia }[]> {
  return enEspacio(espacio, async (c) =>
    (await c.query<{ numero: number; titulo: string; estado: EstadoIncidencia }>("SELECT numero, titulo, estado FROM incidencias WHERE espacio = $1 AND app = $2 AND propuesta = $3 ORDER BY numero", [espacio, app, propuesta])).rows,
  );
}

/** «Pedir revisión» en la propuesta: sus incidencias pasan a En revisión. */
export async function pedirRevision(espacio: string, app: string, propuesta: string): Promise<number[]> {
  return enEspacio(espacio, async (c) => {
    const r = await c.query<{ numero: number; estado: EstadoIncidencia }>("SELECT numero, estado FROM incidencias WHERE espacio = $1 AND app = $2 AND propuesta = $3 FOR UPDATE", [espacio, app, propuesta]);
    const hechas: number[] = [];
    for (const f of r.rows) {
      const e = trasPedirRevision(f.estado);
      if (e === f.estado) continue;
      await c.query("UPDATE incidencias SET estado = $3, actualizada = now() WHERE espacio = $1 AND numero = $2", [espacio, f.numero, e]);
      hechas.push(f.numero);
    }
    return hechas;
  });
}

/**
 * Tras publicar una versión de la app en un destino: las incidencias de ese destino (o sin destino) cuya propuesta
 * ya está fusionada pasan a Publicada y el cliente recibe el aviso en su conversación.
 */
export async function alPublicar(espacio: string, app: string, destino: string, version: number, fusionadas: ReadonlySet<string>): Promise<number[]> {
  return enEspacio(espacio, async (c) => {
    const r = await c.query<{ numero: number; estado: EstadoIncidencia; propuesta: string | null }>(
      "SELECT numero, estado, propuesta FROM incidencias WHERE espacio = $1 AND app = $2 AND (destino = $3 OR destino IS NULL) AND propuesta IS NOT NULL FOR UPDATE",
      [espacio, app, destino],
    );
    const hechas: number[] = [];
    for (const f of r.rows) {
      if (!sePublica(f.estado, fusionadas.has(f.propuesta!))) continue;
      await c.query("UPDATE incidencias SET estado = 'publicada', publicada = now(), version = $3, actualizada = now() WHERE espacio = $1 AND numero = $2", [espacio, f.numero, version]);
      await escribir(c, espacio, f.numero, {
        autor: "sistema",
        texto: `Ya está resuelto en la versión ${version} de la app. ¿Se ha solucionado? Pulsa «Resuelto» o «Sigue pasando». Si no contestas, se cerrará en ${DIAS_CIERRE} días.`,
      });
      hechas.push(f.numero);
    }
    return hechas;
  });
}

export async function metricasDe(espacio: string, dias = 90): Promise<Metricas> {
  return enEspacio(espacio, async (c) => {
    const r = await c.query<{ estado: EstadoIncidencia; tipo: string; app: string; creada: Date; primera_respuesta: Date | null; publicada: Date | null; reaperturas: number }>(
      "SELECT estado, tipo, app, creada, primera_respuesta, publicada, reaperturas FROM incidencias WHERE espacio = $1 AND creada > now() - make_interval(days => $2)",
      [espacio, dias],
    );
    return metricas(r.rows.map((f) => ({ estado: f.estado, tipo: f.tipo, app: f.app, creada: new Date(f.creada), primeraRespuesta: f.primera_respuesta ? new Date(f.primera_respuesta) : null, publicada: f.publicada ? new Date(f.publicada) : null, reaperturas: f.reaperturas })));
  });
}

/** Cuántas piden atención (nuevas o con el último mensaje del cliente sin contestar): para el aviso del menú. */
export async function pendientesDe(espacio: string): Promise<number> {
  return enEspacio(espacio, async (c) =>
    Number(
      (
        await c.query<{ n: string }>(
          `SELECT count(*) AS n FROM incidencias i WHERE i.espacio = $1 AND i.estado <> 'cerrada' AND (i.estado = 'nueva' OR
             coalesce((SELECT m.autor = 'cliente' FROM incidencia_mensajes m WHERE m.espacio = i.espacio AND m.numero = i.numero AND NOT m.interno ORDER BY m.n DESC LIMIT 1), false))`,
          [espacio],
        )
      ).rows[0]!.n,
    ),
  );
}
