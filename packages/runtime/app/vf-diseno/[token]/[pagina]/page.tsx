/**
 * Lienzo del editor (modo diseño, lib/diseno.ts): la página del BORRADOR pintada con el renderizador de la app.
 * Sin eventos ni login: es para diseñar. El puente cuenta al editor dónde queda cada componente.
 */
import { origenesEditor } from "@/lib/origen-editor";
import { notFound } from "next/navigation";
import { CSS_MAQUETACION, cumpleCondicion, fuentesDiferidas, pestanasActivas, parametrosRuta, RAIZ, type ContextoValores, contextosDePagina } from "@velneo-builder/modelo";
import { Marco } from "@/componentes/Marco";
import { EstiloTema } from "@/componentes/EstiloTema";
import { temaDe } from "@/lib/tema";
import { datosNavegacion } from "@/lib/navegacion";
import { PuenteDiseno } from "@/componentes/PuenteDiseno";
import { Renderizar } from "@/componentes/Renderizador";
import type { DatosDiseno } from "@/lib/app";
import { variablesDeEntrada, variablesIncluidas } from "@/lib/objetos";
import { cargarFuentes, filtrosUsuarioDePagina, panelDePagina, valoresDeFuentes } from "@/lib/datos";
import { appDeBorrador, disenoActivo } from "@/lib/diseno";
import { camposExtraDePagina, limitesDePagina } from "@/lib/personalizacion";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ token: string; pagina: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const MODOS: DatosDiseno[] = ["muestra", "reales", "vacio", "error"];

export default async function PaginaDiseno({ params, searchParams }: Props) {
  if (!disenoActivo()) notFound();
  const { token, pagina: id } = await params;
  const sp = await searchParams;
  const query = Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
  // Datos reales solo en desarrollo (sin login de por medio). Deuda: en la nube, con la sesión del desarrollador.
  let modo = MODOS.find((m) => m === query.datos) ?? "muestra";
  if (modo === "reales" && process.env.NODE_ENV === "production") modo = "muestra";
  const r = await appDeBorrador(token, modo);
  if (!r.ok) return <Aviso texto={r.mensaje} />;
  const app = r.app;
  const pagina = app.paginas.find((p) => p.id === id);
  if (!pagina) return <Aviso texto={`No hay ninguna página «${id}» en el borrador`} />;
  const rol = app.app.roles.find((x) => x.id === query.rol) ?? app.app.roles[0]!;
  // Parámetros de la ruta: los que diga el lienzo, o «1» (una ficha enseña el primer registro de muestra).
  const param = Object.fromEntries(parametrosRuta(pagina.ruta).map((n) => [n, query[`p.${n}`] ?? "1"]));
  const valores: ContextoValores & { usuario: { rol: string } } = { param, usuario: { rol: rol.id, id: "diseno", nombre: "Diseño" }, sesion: {}, zonaHoraria: app.app.zonaHoraria, contextosDatos: contextosDePagina(app.app, pagina) };
  // Entradas de la página como objeto: en el lienzo, su valor inicial (o el vacío de su tipo).
  const deEntrada = variablesDeEntrada(pagina, valores, null);
  if (deEntrada) valores.variables = deEntrada;
  const incluidas = variablesIncluidas(app, pagina, valores);
  if (Object.keys(incluidas).length) valores.variables = { ...(valores.variables ?? {}), ...incluidas };
  // Pestañas (pestanas.ts): la abierta de cada una, una sola vez para los datos y el dibujo; con carga
  // diferida, lo de las cerradas no se pide (y de sus contadores, solo el total).
  const pestanas = pestanasActivas(pagina, query, rol.id, (n) => query.ocultos === "1" || cumpleCondicion(n.visibleSi, valores, true), { todoAbierto: true });
  const diferidas = fuentesDiferidas(pagina, query, rol.id, pestanas);
  // Paneles de filtros: sus valores se ven en las fórmulas (filtros.fecha.desde) antes de pedir las fuentes.
  const panel = panelDePagina(app, pagina, query, rol.id);
  valores.filtros = panel.valores as Record<string, unknown>;
  valores.filtrosAnteriores = panel.valoresAnterior as Record<string, unknown>;
  const datos = await cargarFuentes(
    app,
    pagina,
    valores,
    () => 1,
    filtrosUsuarioDePagina(app, pagina, query, rol.id, {}),
    diferidas.omitir,
    query,
    camposExtraDePagina(app, pagina, query, rol.id, {}),
    limitesDePagina(app, pagina, query, rol.id, {}),
    diferidas.soloTotal,
    panel,
  );
  // Los componentes ven las fuentes en sus fórmulas: fuentes.lista.total, fuentes.pedido.NUM.
  valores.fuentes = valoresDeFuentes(datos);
  const navegacion = datosNavegacion(app, rol.id, "", "/");
  return (
    <>
      <Marco nombre={app.app.nombre} navegacion={{ ...navegacion, favoritos: [], recientes: [] }} actual={null} rol={rol.nombre} usuario={null} color={undefined} logo={temaDe(app).logo} diseno>
        <style>{CSS_MAQUETACION}</style>
        <EstiloTema tema={temaDe(app)} fijo={query.aspecto === "oscuro" ? "oscuro" : "claro"} />
        <div className="vf-pagina">
          <Renderizar nodo={pagina.raiz} ctx={{ app, pagina, datos, query, valores, pestanas, panel, padre: { ...RAIZ, roles: pagina.roles }, camino: `/vf-diseno/${token}/${id}`, preferencias: {}, compartidas: {}, diseno: { ocultos: query.ocultos === "1" } }} />
        </div>
      </Marco>
      <PuenteDiseno origenes={origenesEditor(process.env.VFRAME_EDITOR_ORIGIN)} />
    </>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <>
      <div className="aviso aviso-error" style={{ margin: 24 }}>
        {texto}
      </div>
      <PuenteDiseno origenes={origenesEditor(process.env.VFRAME_EDITOR_ORIGIN)} />
    </>
  );
}
