"use client";
/**
 * Pestaña «Roles»: los roles de la app y su alcance real.
 * - Crear, renombrar y borrar (con su variable VELNEO_KEY_… y aviso de dónde se usa).
 * - Qué páginas y opciones de menú ve; qué tablas, procesos y búsquedas usan esas páginas y si su clave de Velneo
 *   lo permite (permisos importados con el esquema).
 * - Lo que falta en Velneo: perfil y clave en vAdmin, la clave en el .env y el rol en los usuarios.
 * - «Ver la app como el rol»: el lienzo pinta lo que ve ese rol.
 * Las claves nunca pasan por aquí: solo se mira si la variable tiene valor en el .env (accionClavesRoles).
 */
import { alcanceRoles, envDeRol, ficheroDe, idRolDeNombre, usosDelRol, validarEstructura, type AlcanceRol, type Operacion } from "@velneo-builder/modelo";
import { AlertTriangle, CheckCircle2, CircleDashed, Eye, KeyRound, ListChecks, Menu as IconoMenu, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { accionClavesRoles } from "@/app/acciones";
import { useEditor } from "./estado";

const VERBO: Record<string, string> = { GET: "leer", POST: "altas", PATCH: "modificar", DELETE: "eliminar" };

export function VistaRoles() {
  const ed = useEditor();
  const { app, esquema, hacer } = ed;
  const roles = app.app.roles;
  const [sel, setSel] = useState<string>(roles[0]?.id ?? "");
  const [claves, setClaves] = useState<string[] | null>(null);
  const [nuevo, setNuevo] = useState("");
  useEffect(() => {
    let vivo = true;
    accionClavesRoles(ed.appId)
      .then((c) => vivo && setClaves(c))
      .catch(() => vivo && setClaves(null));
    return () => {
      vivo = false;
    };
  }, [ed.appId, esquema]);

  // El editor trabaja con la app tal cual (sin valores por defecto): se analiza la versión cargada, como al validar.
  const alcance = useMemo(() => {
    const cargada = validarEstructura(app.app, app.paginas.map((p) => ({ fichero: ficheroDe(p), datos: p }))).cargada;
    try {
      return cargada ? alcanceRoles(cargada, esquema) : [];
    } catch {
      return [];
    }
  }, [app, esquema]);
  const actual = alcance.find((a) => a.id === sel) ?? alcance[0];

  const crear = () => {
    const nombre = nuevo.trim();
    if (!nombre) return;
    const id = idRolDeNombre(nombre, roles.map((r) => r.id));
    hacer({ op: "cambiarApp", ruta: ["roles"], valor: [...roles, { id, nombre, apiKeyEnv: envDeRol(id) }] }, `Nuevo rol ${nombre}`);
    setNuevo("");
    setSel(id);
  };

  return (
    <section className="propios roles-vista" aria-label="Roles de la app">
      <aside className="propios-lista">
        <div className="propios-cabecera">
          <strong>Roles</strong>
        </div>
        {alcance.map((a) => {
          const estado = estadoRol(a, claves);
          return (
            <button key={a.id} type="button" className={`propios-item ${actual?.id === a.id ? "activo" : ""}`} onClick={() => setSel(a.id)} data-rol={a.id}>
              <Users size={14} />
              <span>{a.nombre}</span>
              <small className={`rol-estado rol-estado-${estado.tipo}`}>{estado.texto}</small>
            </button>
          );
        })}
        <form
          className="roles-nuevo"
          onSubmit={(e) => {
            e.preventDefault();
            crear();
          }}
        >
          <input className="entrada" placeholder="Nuevo rol (p. ej. Almacén)" aria-label="Nombre del rol nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          <button type="submit" className="boton-icono" title="Crear el rol" aria-label="Crear el rol" disabled={!nuevo.trim()}>
            <Plus size={14} />
          </button>
        </form>
        <p className="prop-ayuda">Cada rol entra en Velneo con su propia clave (un perfil de seguridad de la ruta): lo que no permite su perfil, no lo puede hacer nadie con ese rol.</p>
      </aside>
      <div className="propios-detalle">{actual ? <DetalleRol a={actual} claves={claves} hacer={hacer} /> : <p className="prop-ayuda">La app no tiene roles: crea el primero a la izquierda.</p>}</div>
    </section>
  );
}

function estadoRol(a: AlcanceRol, claves: string[] | null): { tipo: "ok" | "falta" | "aviso"; texto: string } {
  if (claves && !claves.includes(a.apiKeyEnv)) return { tipo: "falta", texto: "Falta su clave en el .env" };
  if (!a.permisos) return { tipo: "falta", texto: "Sin permisos leídos" };
  const n = a.tablas.filter((t) => t.faltan.length).length + a.procesos.filter((p) => !p.permitido).length + a.busquedas.filter((b) => !b.permitido).length;
  if (n) return { tipo: "aviso", texto: `${n} ${n === 1 ? "permiso falta" : "permisos faltan"}` };
  return { tipo: "ok", texto: `${a.paginas.length} ${a.paginas.length === 1 ? "página" : "páginas"}` };
}

function DetalleRol({ a, claves, hacer }: { a: AlcanceRol; claves: string[] | null; hacer: (ops: Operacion | Operacion[], etiqueta: string) => void }) {
  const ed = useEditor();
  const { app } = ed;
  const [confirmar, setConfirmar] = useState(false);
  const usos = useMemo(() => usosDelRol(app, a.id), [app, a.id]);
  const indice = app.app.roles.findIndex((r) => r.id === a.id);
  const tieneClave = claves?.includes(a.apiKeyEnv) ?? null;

  const renombrar = (nombre: string) => hacer({ op: "cambiarApp", ruta: ["roles", indice, "nombre"], valor: nombre }, `Rol: nombre`);
  const borrar = () => {
    // Quita el rol y todas sus menciones (páginas, nodos, menú), en una sola operación que se deshace con Ctrl+Z.
    const ops: Operacion[] = [{ op: "cambiarApp", ruta: ["roles"], valor: app.app.roles.filter((r) => r.id !== a.id) }];
    const menu = app.app.navegacion?.menu ?? [];
    if (menu.some((m) => m.roles?.includes(a.id)))
      ops.push({ op: "cambiarApp", ruta: ["navegacion", "menu"], valor: menu.map((m) => (m.roles?.includes(a.id) ? { ...m, roles: m.roles.filter((r) => r !== a.id) } : m)) });
    for (const p of app.paginas) {
      if (p.roles?.includes(a.id)) ops.push({ op: "cambiarPagina", pagina: p.id, ruta: ["roles"], valor: p.roles.filter((r) => r !== a.id).length ? p.roles.filter((r) => r !== a.id) : undefined });
      const visitar = (n: { id: string; roles?: string[] | undefined; rolesEdicion?: string[] | undefined; hijos?: unknown[] | undefined }) => {
        for (const k of ["roles", "rolesEdicion"] as const) {
          const l = n[k];
          if (l?.includes(a.id)) ops.push({ op: "cambiarNodo", pagina: p.id, nodo: n.id, ruta: [k], valor: l.filter((r) => r !== a.id).length ? l.filter((r) => r !== a.id) : undefined });
        }
        for (const h of (n.hijos ?? []) as (typeof n)[]) visitar(h);
      };
      visitar(p.raiz as never);
    }
    hacer(ops, `Borrar el rol ${a.nombre}`);
    setConfirmar(false);
  };
  const verComo = () => {
    ed.setRolVista(a.id);
    ed.setCentro("diseno");
  };

  return (
    <div className="roles-detalle">
      <div className="propios-editor-cabecera">
        <input className="entrada roles-nombre" aria-label="Nombre del rol" value={a.nombre} onChange={(e) => e.target.value.trim() && renombrar(e.target.value)} />
        <code title="Id del rol: es lo que se pone en los usuarios de Velneo (FWK_ROLES)">{a.id}</code>
        <button type="button" className="boton-secundario" onClick={verComo} title="El lienzo pinta las páginas como las ve este rol">
          <Eye size={14} /> Ver la app como {a.nombre}
        </button>
        <button type="button" className="boton-icono" aria-label="Borrar el rol" title="Borrar el rol" disabled={app.app.roles.length <= 1} onClick={() => setConfirmar(true)}>
          <Trash2 size={14} />
        </button>
      </div>
      {confirmar && (
        <div className="diag-nota diag-i-error" role="alertdialog">
          {usos.length ? `Se usa en ${usos.length} sitios (${usos.slice(0, 4).join(", ")}${usos.length > 4 ? "…" : ""}): se quitará de todos. ` : ""}¿Borrar el rol «{a.nombre}»? (Ctrl+Z lo recupera)
          <button type="button" className="boton-secundario" onClick={borrar}>
            Borrar
          </button>
          <button type="button" className="boton-secundario" onClick={() => setConfirmar(false)}>
            Cancelar
          </button>
        </div>
      )}

      <div className="roles-tarjetas">
        <section className="roles-tarjeta">
          <h3>
            <KeyRound size={14} /> Clave en Velneo
          </h3>
          <p>
            Variable <code>{a.apiKeyEnv}</code> en el .env:{" "}
            {tieneClave === null ? "…" : tieneClave ? <span className="rol-ok">puesta</span> : <span className="rol-falta">falta</span>}
          </p>
          <p>
            Permisos leídos de Velneo:{" "}
            {a.permisos ? (
              <span className="rol-ok">
                {Object.keys(a.permisos.tablas).length} tablas, {a.permisos.procesos.length} procesos, {a.permisos.busquedas.length} búsquedas
              </span>
            ) : (
              <span className="rol-falta">ninguno todavía</span>
            )}
          </p>
        </section>
        <section className="roles-tarjeta">
          <h3>
            <IconoMenu size={14} /> Lo que ve
          </h3>
          <p>
            {a.paginas.length} {a.paginas.length === 1 ? "página" : "páginas"} y {a.menu.length} opciones de menú
            {a.ocultas.length ? ` · no ve ${a.ocultas.length}` : ""}
          </p>
          <ul className="roles-chips">
            {a.paginas.map((p) => (
              <li key={p.id}>
                <button type="button" className="chip" onClick={() => ed.seleccionar({ tipo: "pagina", pagina: p.id })} title="Seleccionar la página">
                  {p.titulo}
                </button>
              </li>
            ))}
            {a.ocultas.map((p) => (
              <li key={p.id}>
                <span className="chip chip-oculto" title="Esta página tiene roles y este no está">
                  {p.titulo}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {a.pendientes.length > 0 && (
        <section className="roles-pendientes">
          <h3>
            <ListChecks size={14} /> Pendiente en Velneo
          </h3>
          <ol>
            {a.pendientes.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h3 className="roles-h">
          <ShieldCheck size={14} /> Lo que usa y lo que permite su clave
        </h3>
        {!a.tablas.length && !a.procesos.length && !a.busquedas.length ? (
          <p className="prop-ayuda">Las páginas que ve todavía no leen ni graban nada de Velneo.</p>
        ) : (
          <table className="roles-tabla">
            <thead>
              <tr>
                <th>Objeto</th>
                <th>La app necesita</th>
                <th>Su clave permite</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {a.tablas.map((t) => (
                <tr key={t.id} className={t.faltan.length ? "falta" : ""}>
                  <td>
                    <code>{t.id}</code>
                  </td>
                  <td>{t.necesita.map((v) => VERBO[v]).join(", ")}</td>
                  <td>{t.permite === null ? "—" : t.permite.filter((v) => VERBO[v]).map((v) => VERBO[v]).join(", ") || "nada"}</td>
                  <td>{t.permite === null ? <CircleDashed size={14} /> : t.faltan.length ? <span title={`Falta: ${t.faltan.map((v) => VERBO[v]).join(", ")}`}><AlertTriangle size={14} className="rol-falta" /></span> : <CheckCircle2 size={14} className="rol-ok" />}</td>
                </tr>
              ))}
              {[...a.procesos.map((p) => ({ ...p, que: "proceso" })), ...a.busquedas.map((b) => ({ ...b, que: "búsqueda" }))].map((p) => (
                <tr key={`${p.que}-${p.id}`} className={p.permitido === false ? "falta" : ""}>
                  <td>
                    <code>{p.id}</code> <small>{p.que}</small>
                  </td>
                  <td>ejecutar</td>
                  <td>{p.permitido === null ? "—" : p.permitido ? "ejecutar" : "no"}</td>
                  <td>{p.permitido === null ? <CircleDashed size={14} /> : p.permitido ? <CheckCircle2 size={14} className="rol-ok" /> : <AlertTriangle size={14} className="rol-falta" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
