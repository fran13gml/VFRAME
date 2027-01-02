/**
 * Temas y sistema de diseño (ESTILOS.md). Un SISTEMA DE DISEÑO es un tema con nombre que comparten varias apps; la
 * app lo usa (`tema.sistema`) y lo retoca con los mismos campos. Aquí: formato, temas de serie, resolución
 * (sistema + retoques), oscuro derivado y las variables CSS (también las derivadas: texto sobre el color
 * principal, fondos suaves de los estados…). Puro: lo usan el editor, el runtime y el validador.
 */
import { z } from "zod";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "color en hexadecimal (#1a2b3c)");

export const CLAVES_PALETA = ["principal", "acento", "fondo", "superficie", "texto", "suave", "borde", "exito", "aviso", "error", "info"] as const;
export type ClavePaleta = (typeof CLAVES_PALETA)[number];
export type Paleta = Record<ClavePaleta, string>;
const PaletaParcial = z.object(Object.fromEntries(CLAVES_PALETA.map((k) => [k, color.optional()])) as Record<ClavePaleta, z.ZodOptional<typeof color>>).strict();

export const FUENTES = {
  sistema: { nombre: "Sistema", pila: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
  humanista: { nombre: "Humanista", pila: '"Segoe UI", "Gill Sans", "Trebuchet MS", Calibri, "Noto Sans", sans-serif' },
  geometrica: { nombre: "Geométrica", pila: 'Avenir, "Avenir Next", Montserrat, Futura, "Century Gothic", "Noto Sans", sans-serif' },
  serif: { nombre: "Serif", pila: 'Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif' },
  redondeada: { nombre: "Redondeada", pila: 'ui-rounded, "Hiragino Maru Gothic ProN", Quicksand, Comfortaa, Manjari, "Arial Rounded MT", "Arial Rounded MT Bold", Calibri, sans-serif' },
  mono: { nombre: "Monoespaciada", pila: 'ui-monospace, "Cascadia Code", "Source Code Pro", Menlo, Consolas, "DejaVu Sans Mono", monospace' },
} as const;
export type Familia = keyof typeof FUENTES;
const familia = z.enum(Object.keys(FUENTES) as [Familia, ...Familia[]]);

const recurso = z.string().regex(/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.(png|jpe?g|gif|webp|svg|avif)$/i, "fichero de recursos/ (imagen)");

const objetoSuelto = z.record(z.string(), z.unknown());
const CasaSuelta = z
  .object({ estilos: z.record(z.string(), objetoSuelto).optional(), cabeceraPagina: objetoSuelto.optional(), piePagina: objetoSuelto.optional(), margenes: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional() })
  .strict();
export type CasaSuelta = z.infer<typeof CasaSuelta>;

/** Campos de un tema: los del sistema de diseño y los retoques de la app (todos opcionales). */
const camposTema = {
  colores: z.object({ claro: PaletaParcial.optional(), oscuro: PaletaParcial.optional() }).strict().optional(),
  tipografia: z.object({ familia: familia.optional(), titulos: familia.optional(), tamano: z.number().int().min(12).max(20).optional() }).strict().optional(),
  forma: z.object({ radio: z.number().int().min(0).max(24).optional(), sombra: z.enum(["ninguna", "suave", "marcada"]).optional() }).strict().optional(),
  densidad: z.enum(["compacta", "comoda"]).optional(),
  cabecera: z.enum(["principal", "superficie", "oscura"]).optional(),
  menu: z.enum(["claro", "oscuro", "principal"]).optional(),
  /** Modo con el que abre la app si el usuario no ha elegido. */
  modo: z.enum(["claro", "oscuro", "automatico"]).optional(),
  logo: recurso.optional(),
  favicon: recurso.optional(),
  /** Variantes por componente: valores por defecto de las propiedades de aspecto de cada tipo. */
  componentes: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  /**
   * «Estilo de la casa» de los informes (I5b): estilos con nombre, cabecera y pie de página, márgenes. Aquí con su
   * forma suelta (el tema no depende del formato de los informes); lo comprueba `estiloCasaDeTema` y el validador.
   */
  informes: CasaSuelta.optional(),
};

export const TemaParcial = z.object(camposTema).strict();
export type TemaParcial = z.infer<typeof TemaParcial>;

/** `app.json › tema`: un sistema de diseño (opcional) + retoques. `base` y `colorPrincipal`: formato antiguo. */
export const TemaApp = z
  .object({
    sistema: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
    ...camposTema,
    base: z.enum(["claro", "oscuro"]).optional(),
    colorPrincipal: color.optional(),
  })
  .strict();
export type TemaApp = z.infer<typeof TemaApp>;

export const SistemaDiseno = z
  .object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/), nombre: z.string().min(1), descripcion: z.string().optional(), ...camposTema })
  .strict();
export type SistemaDiseno = z.infer<typeof SistemaDiseno>;

export interface TemaResuelto {
  sistema: string | null;
  claro: Paleta;
  oscuro: Paleta;
  tipografia: { familia: Familia; titulos: Familia; tamano: number };
  forma: { radio: number; sombra: "ninguna" | "suave" | "marcada" };
  densidad: "compacta" | "comoda";
  cabecera: "principal" | "superficie" | "oscura";
  menu: "claro" | "oscuro" | "principal";
  modo: "claro" | "oscuro" | "automatico";
  logo?: string;
  favicon?: string;
  componentes: Record<string, Record<string, unknown>>;
  informes?: CasaSuelta;
}

// ---------------------------------------------------------------- color

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const aHex = (r: number[]) => `#${r.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`;
/** Mezcla `a` con `b` (p = 0 → a; 1 → b). */
export const mezclar = (a: string, b: string, p: number) => {
  const x = hex(a);
  const y = hex(b);
  return aHex(x.map((v, i) => v + (y[i]! - v) * p));
};
/** Luminancia relativa (WCAG). */
export function luminancia(c: string): number {
  const [r, g, b] = hex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}
/** Texto legible sobre un color: blanco o casi negro, el que más contraste dé. */
export const textoSobre = (fondo: string) => (contraste(fondo, "#ffffff") >= contraste(fondo, "#111418") ? "#ffffff" : "#111418");

// ---------------------------------------------------------------- de serie

const NEUTROS_CLAROS = { fondo: "#f6f7f9", superficie: "#ffffff", texto: "#1d2329", suave: "#5f6b76", borde: "#e1e5ea", exito: "#1e7b4c", aviso: "#8a5a00", error: "#b3261e", info: "#1d5fa8" };

export const TEMAS_DE_SERIE: SistemaDiseno[] = [
  // Por defecto, la identidad de Velella (IDENTIDAD-VFRAME.md): menú grafito, cabecera clara y acción en coral fuerte.
  {
    id: "vframe",
    nombre: "Velella",
    descripcion: "Grafito y coral: sobrio, claro y con la acción principal bien visible.",
    colores: { claro: { principal: "#c2410c", acento: "#1f2937", ...NEUTROS_CLAROS, fondo: "#f3f4f6", texto: "#111827", suave: "#4b5563", borde: "#e5e7eb" } },
    forma: { radio: 6 },
    cabecera: "superficie",
    menu: "oscuro",
  },
  { id: "vframe-azul", nombre: "Azul Velella", descripcion: "El de antes: claro y neutro, con la cabecera azul.", colores: { claro: { principal: "#185fa5", acento: "#e8590c", ...NEUTROS_CLAROS } } },
  { id: "vframe-campo", nombre: "Campo", descripcion: "Verde natural: agro, granjas, alimentación.", colores: { claro: { principal: "#2f6b3a", acento: "#c58b1b", ...NEUTROS_CLAROS, fondo: "#f5f6f1" } }, forma: { radio: 10 } },
  { id: "vframe-grafito", nombre: "Grafito", descripcion: "Sobrio y serio: despachos, administración.", colores: { claro: { principal: "#2b3440", acento: "#3b82c4", ...NEUTROS_CLAROS } }, forma: { radio: 4, sombra: "ninguna" }, cabecera: "superficie", menu: "oscuro" },
  { id: "vframe-burdeos", nombre: "Burdeos", descripcion: "Cálido y elegante: cárnicas, bodegas, alimentación gourmet.", colores: { claro: { principal: "#7d1f2c", acento: "#b8860b", ...NEUTROS_CLAROS, fondo: "#f8f5f3" } }, tipografia: { titulos: "serif" } },
  { id: "vframe-salud", nombre: "Salud", descripcion: "Limpio y tranquilo: clínicas, prevención, laboratorio.", colores: { claro: { principal: "#0f766e", acento: "#2563eb", ...NEUTROS_CLAROS, fondo: "#f4f8f8" } }, forma: { radio: 12 }, tipografia: { familia: "humanista" } },
  { id: "vframe-industria", nombre: "Industria", descripcion: "Contraste alto para planta y almacén: grande y compacto a la vez.", colores: { claro: { principal: "#c2410c", acento: "#1f2937", ...NEUTROS_CLAROS } }, densidad: "compacta", forma: { radio: 6, sombra: "marcada" }, tipografia: { tamano: 16 } },
];

const BASE: Omit<TemaResuelto, "claro" | "oscuro" | "sistema"> = {
  tipografia: { familia: "sistema", titulos: "sistema", tamano: 15 },
  forma: { radio: 8, sombra: "suave" },
  densidad: "comoda",
  cabecera: "principal",
  menu: "claro",
  modo: "claro",
  componentes: {},
};

/** Oscuro a partir del claro: neutros oscuros; el principal y los estados, aclarados para que se lean sobre oscuro. */
export function derivarOscuro(c: Paleta): Paleta {
  const fondo = mezclar("#0f1216", c.principal, 0.06);
  const superficie = mezclar("#181c21", c.principal, 0.06);
  const aclarar = (x: string) => {
    let y = x;
    for (let i = 0; i < 8 && contraste(y, superficie) < 4.5; i++) y = mezclar(y, "#ffffff", 0.18);
    return y;
  };
  return { principal: aclarar(c.principal), acento: aclarar(c.acento), fondo, superficie, texto: "#e7eaee", suave: "#a3adb8", borde: mezclar(superficie, "#ffffff", 0.12), exito: aclarar(c.exito), aviso: aclarar(c.aviso), error: aclarar(c.error), info: aclarar(c.info) };
}

const quitarIndefinidos = <T extends object>(o: T | undefined): Partial<T> => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Mezcla un tema parcial encima de otro (campos sueltos y paletas por clave). */
export function encima(a: TemaParcial, b: TemaParcial): TemaParcial {
  const comps: Record<string, Record<string, unknown>> = { ...(a.componentes ?? {}) };
  for (const [k, v] of Object.entries(b.componentes ?? {})) comps[k] = { ...(comps[k] ?? {}), ...v };
  return {
    ...quitarIndefinidos(a),
    ...quitarIndefinidos(b),
    colores: { claro: { ...quitarIndefinidos(a.colores?.claro), ...quitarIndefinidos(b.colores?.claro) }, oscuro: { ...quitarIndefinidos(a.colores?.oscuro), ...quitarIndefinidos(b.colores?.oscuro) } },
    tipografia: { ...quitarIndefinidos(a.tipografia), ...quitarIndefinidos(b.tipografia) },
    forma: { ...quitarIndefinidos(a.forma), ...quitarIndefinidos(b.forma) },
    componentes: comps,
    ...(a.informes || b.informes ? { informes: { ...quitarIndefinidos(a.informes), ...quitarIndefinidos(b.informes), estilos: { ...(a.informes?.estilos ?? {}), ...(b.informes?.estilos ?? {}) } } } : {}),
  };
}

/** El tema de la app como tema parcial (con el formato antiguo convertido). */
export function temaDeApp(t: TemaApp | undefined): TemaParcial {
  if (!t) return {};
  const { sistema: _s, base, colorPrincipal, ...resto } = t;
  const p: TemaParcial = { ...resto };
  if (colorPrincipal) p.colores = { ...p.colores, claro: { principal: colorPrincipal, ...(p.colores?.claro ?? {}) } };
  if (base && !p.modo) p.modo = base;
  return p;
}

/**
 * Tema final: base de Velella + sistema de diseño (de serie o de la carpeta de trabajo) + retoques de la app.
 * `buscar` da un sistema por id (los de serie ya los resuelve esto). Si el sistema no existe, se avisa y se sigue
 * con la base.
 */
export function resolverTema(t: TemaApp | undefined, buscar: (id: string) => SistemaDiseno | null = () => null): { tema: TemaResuelto; aviso?: string } {
  const id = t?.sistema ?? null;
  const sistema = id ? (TEMAS_DE_SERIE.find((s) => s.id === id) ?? buscar(id)) : null;
  // Sin sistema: el de Velella (el primero). Con sistema: encima del azul de antes, como siempre, para que los
  // sistemas que no dicen su cabecera o su menú no hereden los de Velella.
  const serie = sistema ? TEMAS_DE_SERIE.find((s) => s.id === "vframe-azul")! : TEMAS_DE_SERIE[0]!;
  const { id: _i, nombre: _n, descripcion: _d, ...base } = sistema ?? serie;
  const p = encima(sistema ? encima(serie, base) : serie, temaDeApp(t));
  const claro = { ...(serie.colores!.claro as Paleta), ...quitarIndefinidos(p.colores?.claro) } as Paleta;
  const oscuro = { ...derivarOscuro(claro), ...quitarIndefinidos(p.colores?.oscuro) } as Paleta;
  const tema: TemaResuelto = {
    sistema: sistema ? id : null,
    claro,
    oscuro,
    tipografia: { ...BASE.tipografia, ...quitarIndefinidos(p.tipografia) } as TemaResuelto["tipografia"],
    forma: { ...BASE.forma, ...quitarIndefinidos(p.forma) } as TemaResuelto["forma"],
    densidad: p.densidad ?? BASE.densidad,
    cabecera: p.cabecera ?? BASE.cabecera,
    menu: p.menu ?? BASE.menu,
    modo: p.modo ?? BASE.modo,
    ...(p.logo ? { logo: p.logo } : {}),
    ...(p.favicon ? { favicon: p.favicon } : {}),
    componentes: p.componentes ?? {},
    ...(p.informes ? { informes: p.informes } : {}),
  };
  return { tema, ...(id && !sistema ? { aviso: `El sistema de diseño «${id}» no existe: se usa el de serie` } : {}) };
}

/** Lo que viaja en la versión publicada: el tema ya resuelto (sin depender de la carpeta de temas). */
export function temaParaPublicar(t: TemaResuelto): TemaApp {
  return {
    colores: { claro: t.claro, oscuro: t.oscuro },
    tipografia: t.tipografia,
    forma: t.forma,
    densidad: t.densidad,
    cabecera: t.cabecera,
    menu: t.menu,
    modo: t.modo,
    ...(t.logo ? { logo: t.logo } : {}),
    ...(t.favicon ? { favicon: t.favicon } : {}),
    ...(Object.keys(t.componentes).length ? { componentes: t.componentes } : {}),
    ...(t.informes ? { informes: t.informes } : {}),
  };
}

// ---------------------------------------------------------------- CSS

const SOMBRAS = { ninguna: "none", suave: "0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)", marcada: "0 4px 12px rgba(16,24,40,.12), 0 2px 4px rgba(16,24,40,.08)" };

/** Variables CSS de una paleta (y las derivadas). */
export function variablesPaleta(c: Paleta, oscuro: boolean, t: Pick<TemaResuelto, "cabecera" | "menu">): Record<string, string> {
  const suave = (x: string) => mezclar(c.superficie, x, oscuro ? 0.2 : 0.1);
  // En oscuro, la cabecera de color usa el principal oscurecido (el aclarado es para texto y botones).
  const cabecera = t.cabecera === "principal" ? (oscuro ? mezclar(c.principal, "#000000", 0.55) : c.principal) : t.cabecera === "oscura" ? (oscuro ? mezclar(c.superficie, "#000000", 0.35) : "#1f2933") : c.superficie;
  const menu = t.menu === "oscuro" ? (oscuro ? mezclar(c.superficie, "#000000", 0.25) : "#1f2933") : t.menu === "principal" ? mezclar(c.principal, "#000000", 0.15) : c.superficie;
  return {
    "--principal": c.principal,
    "--sobre-principal": textoSobre(c.principal),
    "--principal-suave": suave(c.principal),
    "--acento": c.acento,
    "--sobre-acento": textoSobre(c.acento),
    "--fondo": c.fondo,
    "--superficie": c.superficie,
    "--superficie-2": mezclar(c.superficie, c.texto, oscuro ? 0.06 : 0.035),
    "--hover": mezclar(c.superficie, c.texto, oscuro ? 0.1 : 0.06),
    "--texto": c.texto,
    "--suave": c.suave,
    "--borde": c.borde,
    "--borde-fuerte": mezclar(c.borde, c.texto, 0.2),
    "--exito": c.exito,
    "--exito-suave": suave(c.exito),
    "--aviso": c.aviso,
    "--avisoc": c.aviso,
    "--aviso-suave": suave(c.aviso),
    "--error": c.error,
    "--error-suave": suave(c.error),
    "--info": c.info,
    "--info-suave": suave(c.info),
    "--cabecera": cabecera,
    "--sobre-cabecera": textoSobre(cabecera),
    "--menu": menu,
    "--sobre-menu": textoSobre(menu),
    "--menu-activo": t.menu === "claro" ? suave(c.principal) : "rgba(255,255,255,.14)",
    "--sobre-menu-activo": t.menu === "claro" ? c.principal : textoSobre(menu),
    "--sombra-color": oscuro ? "rgba(0,0,0,.5)" : "rgba(16,24,40,.12)",
  };
}

const bloque = (sel: string, v: Record<string, string>) => `${sel}{${Object.entries(v).map(([k, x]) => `${k}:${x}`).join(";")}}`;

/**
 * Hoja del tema: variables comunes, claro en :root, oscuro con data-aspecto="oscuro" y, en automático, según el
 * sistema. `color-scheme` para que los controles nativos (fechas, barras) sigan al modo.
 */
export function cssTema(t: TemaResuelto): string {
  const comunes = {
    "--fuente": FUENTES[t.tipografia.familia].pila,
    "--fuente-titulos": FUENTES[t.tipografia.titulos].pila,
    "--tamano": `${t.tipografia.tamano}px`,
    "--radio": `${t.forma.radio}px`,
    "--radio-p": `${Math.round(t.forma.radio / 2)}px`,
    "--sombra": SOMBRAS[t.forma.sombra],
    "--espacio": t.densidad === "compacta" ? "0.75" : "1",
  };
  const claro = variablesPaleta(t.claro, false, t);
  const oscuro = variablesPaleta(t.oscuro, true, t);
  return [
    bloque(":root", { ...comunes, ...claro, "color-scheme": "light" }),
    bloque(':root[data-aspecto="oscuro"]', { ...oscuro, "color-scheme": "dark" }),
    `@media (prefers-color-scheme: dark){${bloque(':root[data-aspecto="automatico"]', { ...oscuro, "color-scheme": "dark" })}}`,
  ].join("\n");
}

/** Problemas de un tema (para el validador): sistema que no existe, recursos que faltan… */
export function avisosTema(t: TemaApp | undefined, sistemas: readonly string[]): string[] {
  const out: string[] = [];
  if (t?.sistema && !TEMAS_DE_SERIE.some((s) => s.id === t.sistema) && !sistemas.includes(t.sistema)) out.push(`El sistema de diseño «${t.sistema}» no existe`);
  return out;
}

// ---------------------------------------------------------------- tema desde el logo (ESTILOS.md §5)

function aHsl(r: number, g: number, b: number): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}


/** Oscurece un color hasta que el texto blanco encima se lea (contraste ≥ 4.5). */
function legibleConBlanco(c: string): string {
  let x = c;
  for (let i = 0; i < 12 && contraste(x, "#ffffff") < 4.5; i++) x = mezclar(x, "#000000", 0.12);
  return x;
}

/**
 * Colores principal y acento de un logo a partir de sus píxeles RGBA (los lee el navegador con un canvas). Se
 * agrupan los píxeles con color (se ignoran transparentes, casi blancos, casi negros y grises) por tono; el grupo
 * más abundante da el principal y el más abundante con un tono distinto (≥ 40°), el acento. Si el logo no tiene
 * color, el principal es su tono oscuro y el acento se deja como el del tema.
 */
export function paletaDePixeles(px: ArrayLike<number>): { principal: string; acento?: string } | null {
  const grupos = new Map<number, { n: number; r: number; g: number; b: number; h: number }>();
  let oscuro: { n: number; r: number; g: number; b: number } = { n: 0, r: 0, g: 0, b: 0 };
  for (let i = 0; i + 3 < px.length; i += 4) {
    const r = px[i]!, g = px[i + 1]!, b = px[i + 2]!, a = px[i + 3]!;
    if (a < 128) continue;
    const [h, s, l] = aHsl(r, g, b);
    if (l > 0.94) continue;
    if (s < 0.22 || l < 0.08) {
      if (l < 0.6) oscuro = { n: oscuro.n + 1, r: oscuro.r + r, g: oscuro.g + g, b: oscuro.b + b };
      continue;
    }
    const k = Math.round(h / 15) % 24;
    const gr = grupos.get(k) ?? { n: 0, r: 0, g: 0, b: 0, h };
    grupos.set(k, { n: gr.n + 1, r: gr.r + r, g: gr.g + g, b: gr.b + b, h: gr.h });
  }
  const orden = [...grupos.values()].filter((x) => x.n >= 3).sort((a, b) => b.n - a.n);
  const media = (x: { n: number; r: number; g: number; b: number }) => aHex([x.r / x.n, x.g / x.n, x.b / x.n]);
  if (!orden.length) return oscuro.n ? { principal: legibleConBlanco(media(oscuro)) } : null;
  const p = orden[0]!;
  const dist = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const ac = orden.find((x) => dist(x.h, p.h) >= 40 && x.n >= p.n * 0.05);
  return { principal: legibleConBlanco(media(p)), ...(ac ? { acento: media(ac) } : {}) };
}
