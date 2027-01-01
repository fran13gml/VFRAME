/**
 * Comprobación de salud del runtime (para el agente, los balanceadores y las pruebas de punta a punta).
 * No toca Velneo ni la sesión: solo dice que el proceso responde y si la definición de la app se carga.
 */
import { cargarApp } from "@/lib/app";
import { informeApps, leerConfAgente, modoAgente, ultimaSincronizacion } from "@/lib/agente";
import { vistaRemota } from "@/lib/vista-remota";

export const dynamic = "force-dynamic";

export function GET() {
  // Vista previa de la nube: no hay una app fija; el proceso está sano si responde.
  if (vistaRemota()) return Response.json({ ok: true, vista: true }, { headers: { "cache-control": "no-store" } });
  // Agente: sano si responde; dice si está emparejado, cuántas apps tiene y cómo fue la última vuelta (sin claves).
  if (modoAgente()) return Response.json({ ok: true, agente: { emparejado: !!leerConfAgente(), apps: informeApps().length, ultima: ultimaSincronizacion() } }, { headers: { "cache-control": "no-store" } });
  const r = cargarApp();
  const ok = r.ok;
  return Response.json({ ok, ...(ok ? {} : { problema: "La definición de la app no se carga" }) }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
