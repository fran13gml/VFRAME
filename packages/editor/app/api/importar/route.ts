/** Importar apps desde un .zip en la nube (lib/importar-zip.ts). El cuerpo es el zip; ?id= solo si app.json va suelto. */
import { anotarRegistro } from "@/lib/auth/cuentas";
import { almacenes } from "@/lib/almacenes";
import { importarZip } from "@/lib/importar-zip";
import { ZipNoValido } from "@/lib/leer-zip";
import { contextoActual, enNube, exigirRuta } from "@/lib/sesion";

export const dynamic = "force-dynamic";
const MAXIMO = 60 * 1024 * 1024;

export const POST = (req: Request) => exigirRuta("editor", async () => {
    if (!enNube()) return Response.json({ ok: false, mensaje: "En modo ficheros, añade la carpeta de la app a la carpeta de trabajo" }, { status: 400 });
    if (Number(req.headers.get("content-length") ?? 0) > MAXIMO) return Response.json({ ok: false, mensaje: "El zip pasa de 60 MB" }, { status: 413 });
    const zip = Buffer.from(await req.arrayBuffer());
    if (zip.length > MAXIMO) return Response.json({ ok: false, mensaje: "El zip pasa de 60 MB" }, { status: 413 });
    try {
      const id = new URL(req.url).searchParams.get("id") ?? undefined;
      const r = await importarZip(zip, almacenes(), id);
      const ctx = contextoActual();
      if (ctx?.espacio && r.importadas.length) await anotarRegistro(ctx.espacio.id, ctx.cuenta?.id ?? null, "importar", { apps: r.importadas.map((x) => x.app) });
      return Response.json({ ok: true, ...r });
    } catch (e) {
      if (e instanceof ZipNoValido) return Response.json({ ok: false, mensaje: e.message }, { status: 400 });
      throw e;
    }
});
