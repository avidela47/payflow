import { NextRequest, NextResponse } from "next/server";
import { sesionConPortalWeb, nombreActor } from "@/lib/web-portal-acceso";
import { portalFetch, PortalWebError, isObjectId } from "@/lib/web-portal";

// Respuesta a una consulta del portal, con adjuntos opcionales. Va por una
// ruta y no por server action porque los adjuntos pueden sumar hasta 7 MB
// (las server actions están limitadas a 2 MB en next.config.js). Se
// reenvía tal cual a la web, que valida tipo, tamaño y firma de cada archivo.

export const dynamic = "force-dynamic";

const MAX_ARCHIVOS = 3;
const MAX_TOTAL = 7 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await sesionConPortalWeb();
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!isObjectId(params.id)) return NextResponse.json({ error: "Consulta inválida." }, { status: 400 });

  let entrada: FormData;
  try {
    entrada = await req.formData();
  } catch {
    return NextResponse.json({ error: "No se pudo leer el formulario." }, { status: 400 });
  }

  const texto = String(entrada.get("texto") || "").slice(0, 5000);
  const cerrar = entrada.get("cerrar") === "true";
  const archivos = entrada.getAll("archivos").filter((f): f is File => f instanceof File && f.size > 0);
  if (archivos.length > MAX_ARCHIVOS) {
    return NextResponse.json({ error: `Podés adjuntar hasta ${MAX_ARCHIVOS} archivos.` }, { status: 400 });
  }
  if (archivos.reduce((acc, f) => acc + f.size, 0) > MAX_TOTAL) {
    return NextResponse.json({ error: "Los archivos juntos superan los 7 MB." }, { status: 400 });
  }

  const salida = new FormData();
  salida.set("texto", texto);
  salida.set("cerrar", cerrar ? "true" : "false");
  for (const f of archivos) salida.append("archivos", f, f.name);

  try {
    await portalFetch(`/inquiries/${params.id}/messages`, {
      method: "POST",
      body: salida,
      actor: nombreActor(session),
      timeoutMs: 30000,
    });
  } catch (e) {
    const status = e instanceof PortalWebError && e.status < 500 ? e.status : 502;
    const error = e instanceof PortalWebError ? e.message : "No se pudo enviar la respuesta.";
    return NextResponse.json({ error }, { status });
  }
  return NextResponse.json({ ok: true });
}
