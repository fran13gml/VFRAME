/**
 * Comprobación de salud del runtime (para el agente, los balanceadores y las pruebas de punta a punta).
 * No toca Velneo ni la sesión: solo dice que el proceso responde y si la definición de la app se carga.
 */
import { cargarApp } from "@/lib/app";

export const dynamic = "force-dynamic";

export function GET() {
  const r = cargarApp();
  const ok = r.ok;
  return Response.json({ ok, ...(ok ? {} : { problema: "La definición de la app no se carga" }) }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
