"use server";
/**
 * Acciones del marco: favoritos y buscador universal de registros (ENTRADA-Y-NAVEGACION.md §5). Del navegador solo
 * llega lo escrito (o el enlace del favorito); tablas, campos, búsquedas y columnas salen de `navegacion.buscador`
 * y del rol de la sesión. Las reglas de datos de la app se aplican como en cualquier lectura.
 */
import { buscadorDeRol, campoClaveDurable, construirRuta, peticionDatos } from "@velneo-builder/modelo";
import { appDeLaPeticion } from "@/lib/app-peticion";
import { ejecutarDatos } from "@/lib/comandos-datos";
import { limites, textoEspera } from "@/lib/limites";
import { alternarFavoritoDe } from "@/lib/navegacion";
import { sesionActual } from "@/lib/sesion";
import { clienteVelneo, reglasDe } from "@/lib/velneo";

export async function alternarFavorito(href: string): Promise<{ ok: boolean; puesto?: boolean }> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { ok: false };
  const sesion = await sesionActual(carga.app);
  if (!sesion) return { ok: false };
  const r = alternarFavoritoDe(carga.app, sesion.usuario.id, sesion.usuario.rol, String(href ?? ""));
  return r === null ? { ok: false } : { ok: true, puesto: r };
}

export interface ResultadoBusqueda {
  tabla: string;
  texto: string;
  icono?: string;
  resultados: { titulo: string; detalle: string; href: string }[];
  error?: string;
}

const POR_TABLA = 5;

export async function buscarRegistros(escrito: string): Promise<{ ok: true; grupos: ResultadoBusqueda[] } | { ok: false; mensaje: string }> {
  const carga = await appDeLaPeticion();
  if (!carga.ok) return { ok: false, mensaje: "La app tiene errores de definición" };
  const app = carga.app;
  const sesion = await sesionActual(app);
  if (!sesion) return { ok: false, mensaje: "Tu sesión ha caducado. Vuelve a entrar" };
  const texto = String(escrito ?? "").trim().slice(0, 100);
  const rol = sesion.usuario.rol;
  const tablas = buscadorDeRol(app.app, rol, app.paginas).filter((b) => texto.length >= b.minimo);
  if (!tablas.length) return { ok: true, grupos: [] };
  // Cada tecla no es una consulta libre: mismo límite que las lecturas de los localizadores.
  const permiso = limites.busquedas.intentar(`${app.app.id}|${sesion.usuario.id || `rol:${rol}`}`);
  if (!permiso.ok) return { ok: false, mensaje: textoEspera(permiso.esperaSegundos) };
  const ctx = { usuario: { rol, id: sesion.usuario.id, nombre: sesion.usuario.nombre }, sesion: sesion.variables, zonaHoraria: app.app.zonaHoraria };
  const cliente = clienteVelneo(app, rol, ctx);
  const reglas = reglasDe(app, rol, ctx);
  const esquemaTablas = app.esquema?.tablas ?? [];
  const grupos = await Promise.all(
    tablas.map(async (b): Promise<ResultadoBusqueda> => {
      const base = { tabla: b.id, texto: b.texto, ...(b.icono ? { icono: b.icono } : {}), resultados: [] };
      const t = esquemaTablas.find((x) => x.id === b.tabla);
      const clave = campoClaveDurable(t);
      const pagina = app.paginas.find((p) => p.id === b.pagina);
      if (!clave || !pagina) return { ...base, error: "No disponible" };
      const pseudo = b.busqueda
        ? { cmd: "cargarLista", origen: "busqueda", busqueda: b.busqueda, tablaBusqueda: b.tabla, variables: { [b.variable!]: "texto" }, variable: "L", limite: POR_TABLA }
        : { cmd: "cargarLista", tabla: b.tabla, filtros: [{ campo: b.campo, op: "contains", valor: "texto" }], orden: [], campos: [...new Set([...b.columnas, clave])], variable: "L", limite: POR_TABLA };
      const pd = peticionDatos(pseudo, b.busqueda ? { variables: { [b.variable!]: texto } } : { filtros: [texto] });
      if (!pd.ok) return { ...base, error: pd.motivo };
      try {
        const r = await ejecutarDatos(cliente, reglas, esquemaTablas, pd.peticion);
        const resultados = (r.registros ?? []).slice(0, POR_TABLA).flatMap((reg) => {
          const k = reg[clave];
          if (k === null || k === undefined || k === "") return [];
          const [primera, ...resto] = b.columnas.map((c) => reg[c]).map((v) => (v === null || v === undefined ? "" : String(v)));
          return [{ titulo: primera || String(k), detalle: resto.filter(Boolean).join(" · "), href: construirRuta(pagina.ruta, { [b.parametro]: String(k) }) }];
        });
        return { ...base, resultados };
      } catch {
        return { ...base, error: "No se pudo buscar en Velneo" };
      }
    }),
  );
  return { ok: true, grupos };
}
