import { NextRequest, NextResponse } from "next/server";
import { sesionConPortalWeb, nombreActor } from "@/lib/web-portal-acceso";
import { portalFetchRaw, PortalWebError, isObjectId } from "@/lib/web-portal";

// Descarga de archivos privados del portal (PDF de OC y adjuntos de
// consultas). Los archivos están en el disco del backend de la web; acá
// solo se pasan tal cual a quien tiene acceso al módulo.
//   ?oc=<id>                       → PDF de la orden de compra
//   ?consulta=<id>&archivo=<id>    → adjunto de una consulta

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await sesionConPortalWeb();
  if (!session) return new NextResponse("No autorizado", { status: 401 });

  const sp = req.nextUrl.searchParams;
  const oc = sp.get("oc") || "";
  const consulta = sp.get("consulta") || "";
  const archivo = sp.get("archivo") || "";

  let path: string;
  if (isObjectId(oc)) path = `/purchase-orders/${oc}/file`;
  else if (isObjectId(consulta) && isObjectId(archivo)) path = `/inquiries/${consulta}/files/${archivo}`;
  else return new NextResponse("Pedido inválido", { status: 400 });

  try {
    const res = await portalFetchRaw(path, { actor: nombreActor(session), timeoutMs: 30000 });
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      return new NextResponse(data.message || "No se pudo bajar el archivo", { status: res.status || 502 });
    }
    const headers = new Headers({
      "Content-Type": res.headers.get("content-type") || "application/octet-stream",
      "Content-Disposition": res.headers.get("content-disposition") || "attachment",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    const len = res.headers.get("content-length");
    if (len) headers.set("Content-Length", len);
    return new NextResponse(res.body, { status: 200, headers });
  } catch (e) {
    const msg = e instanceof PortalWebError ? e.message : "No se pudo bajar el archivo";
    return new NextResponse(msg, { status: 502 });
  }
}
