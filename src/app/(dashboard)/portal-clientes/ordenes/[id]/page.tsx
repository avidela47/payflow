import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requirePortalWebPage, nombreActor } from "@/lib/web-portal-acceso";
import { portalFetch, PortalWebError, isObjectId, PO_STATUS_LABEL, type PortalOrden } from "@/lib/web-portal";
import { EstadoOrden, ErrorWeb, Volver, fechaHora, tamano } from "../../ui";
import { OrdenAcciones } from "./orden-acciones";

export const dynamic = "force-dynamic";

export default async function OrdenPage({ params }: { params: { id: string } }) {
  const session = await requirePortalWebPage();
  if (!isObjectId(params.id)) notFound();

  let orden: PortalOrden | null = null;
  let error = "";
  try {
    // Igual que en la web: abrir el detalle marca la OC como "recibida" si
    // todavía estaba "enviada" (el cliente lo ve en su portal).
    orden = (
      await portalFetch<{ item: PortalOrden }>(`/purchase-orders/${params.id}/open`, {
        method: "POST",
        actor: nombreActor(session),
      })
    ).item;
  } catch (e) {
    if (e instanceof PortalWebError && e.status === 404) notFound();
    error = e instanceof PortalWebError ? e.message : "No se pudo leer la orden de compra.";
  }

  return (
    <div className="flex flex-col gap-4">
      <Volver href="/portal-clientes?tab=ordenes">Órdenes de compra</Volver>
      {error || !orden ? (
        <ErrorWeb mensaje={error || "No se pudo leer la orden de compra."} />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">Recibida {fechaHora(orden.createdAt)}</p>
              <h1 className="text-2xl font-semibold">
                {orden.codigo}
                {orden.numeroOC && <span className="text-muted-foreground"> · OC {orden.numeroOC}</span>}
              </h1>
            </div>
            <EstadoOrden estado={orden.estado} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
            <div className="flex flex-col gap-4">
              <a
                href={`/api/portal-web/archivo?oc=${orden.id}`}
                className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 shadow-sm hover:bg-muted"
              >
                <FileText className="h-8 w-8 text-destructive" />
                <div className="min-w-0">
                  <p className="truncate font-medium">{orden.archivo.nombre}</p>
                  <p className="text-xs text-muted-foreground">PDF · {tamano(orden.archivo.size)} · Descargar</p>
                </div>
              </a>

              {orden.nota && (
                <div className="rounded-lg border border-border bg-card p-4 text-sm shadow-sm">
                  <p className="mb-1 text-xs text-muted-foreground">Nota del cliente</p>
                  <p className="whitespace-pre-wrap">{orden.nota}</p>
                </div>
              )}

              <OrdenAcciones id={orden.id} estado={orden.estado} />

              <div className="rounded-lg border border-border bg-card p-4 text-sm shadow-sm">
                <h2 className="mb-3 font-semibold">Historial</h2>
                <ol className="flex flex-col gap-3 border-l border-border pl-4">
                  {[...orden.historial].reverse().map((h, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                      <p className="font-medium">{PO_STATUS_LABEL[h.estado]}</p>
                      <p className="text-xs text-muted-foreground">
                        {fechaHora(h.createdAt)}
                        {h.por ? ` · ${h.por}` : ""}
                      </p>
                      {h.nota && <p className="mt-1 whitespace-pre-wrap">{h.nota}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <aside className="h-fit rounded-lg border border-border bg-card p-4 text-sm shadow-sm">
              <h2 className="mb-2 font-semibold">Cliente</h2>
              {orden.cliente ? (
                <dl className="flex flex-col gap-1">
                  <Dato label="Nombre" value={orden.cliente.username} />
                  <Dato label="Empresa" value={orden.cliente.empresa} />
                  <Dato label="CUIT" value={orden.cliente.cuit} />
                  <Dato label="Email" value={orden.cliente.email} />
                  <Dato label="Teléfono" value={orden.cliente.telefono} />
                  <a href={`/portal-clientes/clientes/${orden.cliente.id}`} className="mt-2 text-primary hover:underline">
                    Ver toda su actividad
                  </a>
                </dl>
              ) : (
                <p className="text-muted-foreground">Cuenta eliminada.</p>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function Dato({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{value || "—"}</dd>
    </div>
  );
}
