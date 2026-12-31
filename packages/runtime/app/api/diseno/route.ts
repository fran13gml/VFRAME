/** Recibe el borrador del lienzo del editor (modo diseño, lib/diseno.ts). */
import { NextResponse } from "next/server";
import { disenoActivo, guardarBorrador, secretoValido } from "@/lib/diseno";

const LIMITE = 4 * 1024 * 1024;

export async function POST(req: Request) {
  if (!disenoActivo()) return new NextResponse(null, { status: 404 });
  if (!secretoValido(req.headers.get("x-vframe-diseno"))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const texto = await req.text();
  if (texto.length > LIMITE) return NextResponse.json({ error: "Borrador demasiado grande" }, { status: 413 });
  let d: { token?: unknown; appId?: unknown; app?: unknown; paginas?: unknown; vistaId?: unknown };
  try {
    d = JSON.parse(texto);
  } catch {
    return NextResponse.json({ error: "JSON no válido" }, { status: 400 });
  }
  if (typeof d.appId !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(d.appId) || typeof d.app !== "object" || !d.app || !Array.isArray(d.paginas)) {
    return NextResponse.json({ error: "Borrador incompleto" }, { status: 400 });
  }
  const token = guardarBorrador(typeof d.token === "string" ? d.token : null, { appId: d.appId, app: d.app as Record<string, unknown>, paginas: d.paginas as Record<string, unknown>[], ...(typeof d.vistaId === "string" && /^[a-f0-9]{32,64}$/.test(d.vistaId) ? { vistaId: d.vistaId } : {}) });
  return NextResponse.json({ token });
}
