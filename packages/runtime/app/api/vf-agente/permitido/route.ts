/**
 * Caddy («on demand TLS») pregunta aquí antes de pedir un certificado: solo para los subdominios de las apps de este
 * agente. Así nadie puede hacer que el servidor pida certificados para nombres ajenos.
 */
import { hostDe, hostsAgente, modoAgente } from "@/lib/agente";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  if (!modoAgente()) return new Response(null, { status: 404 });
  const host = hostDe(new URL(req.url).searchParams.get("domain"));
  return new Response(null, { status: host && hostsAgente()[host] ? 200 : 404 });
}
