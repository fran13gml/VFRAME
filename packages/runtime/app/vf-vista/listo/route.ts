/** La vista previa de la nube está lista (el editor espera a esta carga en un marco oculto). */
export const dynamic = "force-dynamic";
export function GET() {
  return new Response("lista", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
