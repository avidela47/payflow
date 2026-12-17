import { notFound } from "next/navigation";
import { Paperclip } from "lucide-react";
import { requirePortalWebPage } from "@/lib/web-portal-acceso";
import {
  portalFetch,
  PortalWebError,
  isObjectId,
  INQUIRY_CATEGORY_LABEL,
  type PortalConsulta,
} from "@/lib/web-portal";
import { cn } from "@/lib/utils";
import { EstadoConsulta, ErrorWeb, Volver, fechaHora, tamano } from "../../ui";
import { ConsultaAcciones } from "./consulta-acciones";

export const dynamic = "force-dynamic";

export default async function ConsultaPage({ params }: { params: { id: string } }) {
  await requirePortalWebPage();
  if (!isObjectId(params.id)) notFound();

  let consulta: PortalConsulta | null = null;
  let error = "";
  try {
    consulta = (await portalFetch<{ item: PortalConsulta }>(`/inquiries/${params.id}`)).item;
  } catch (e) {
    if (e instanceof PortalWebError && e.status === 404) notFound();
    error = e instanceof PortalWebError ? e.message : "No se pudo leer la consulta.";
  }

  return (
    <div className="flex flex-col gap-4">
      <Volver href="/portal-clientes?tab=consultas">Consultas</Volver>
      {error || !consulta ? (
        <ErrorWeb mensaje={error || "No se pudo leer la consulta."} />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">
                {consulta.codigo} · {INQUIRY_CATEGORY_LABEL[consulta.categoria] || consulta.categoria}
              </p>
              <h1 className="text-2xl font-semibold">{consulta.asunto}</h1>
            </div>
            <EstadoConsulta estado={consulta.estado} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
            <div className="flex flex-col gap-3">
              {(consulta.mensajes || []).map((m) => {
                const nuestro = m.autor === "itelsa";
                return (
                  <div
                    key={m.id}
                    className={cn(
                      "max-w-[90%] rounded-lg border p-4 shadow-sm",
                      nuestro ? "ml-auto border-primary/20 bg-primary/5" : "border-border bg-card"
                    )}
                  >
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {nuestro ? m.autorNombre || "ITELSA" : consulta!.cliente?.username || "Cliente"}
                      </span>
                      <span>{fechaHora(m.createdAt)}</span>
                    </div>
                    {m.texto && <p className="whitespace-pre-wrap text-sm">{m.texto}</p>}
                    {m.adjuntos.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {m.adjuntos.map((a) => (
                          <li key={a.id}>
                            <a
                              href={`/api/portal-web/archivo?consulta=${consulta!.id}&archivo=${a.id}`}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs hover:bg-muted"
                            >
                              <Paperclip className="h-3 w-3" />
                              {a.nombre}
                              <span className="text-muted-foreground">({tamano(a.size)})</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}

              <ConsultaAcciones id={consulta.id} estado={consulta.estado} />
            </div>

            <aside className="h-fit rounded-lg border border-border bg-card p-4 text-sm shadow-sm">
              <h2 className="mb-2 font-semibold">Cliente</h2>
              {consulta.cliente ? (
                <dl className="flex flex-col gap-1">
                  <Dato label="Nombre" value={consulta.cliente.username} />
                  <Dato label="Empresa" value={consulta.cliente.empresa} />
                  <Dato label="Email" value={consulta.cliente.email} />
                  <Dato label="Teléfono" value={consulta.cliente.telefono} />
                  <a
                    href={`/portal-clientes/clientes/${consulta.cliente.id}`}
                    className="mt-2 text-primary hover:underline"
                  >
                    Ver toda su actividad
                  </a>
                </dl>
              ) : (
                <p className="text-muted-foreground">Cuenta eliminada.</p>
              )}
              <p className="mt-3 text-xs text-muted-foreground">Creada {fechaHora(consulta.createdAt)}</p>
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
