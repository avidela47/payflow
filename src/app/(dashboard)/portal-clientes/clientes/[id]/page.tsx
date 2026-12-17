import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePortalWebPage } from "@/lib/web-portal-acceso";
import {
  portalFetch,
  PortalWebError,
  isObjectId,
  INQUIRY_CATEGORY_LABEL,
  type PortalCliente,
  type PortalConsulta,
  type PortalOrden,
} from "@/lib/web-portal";
import { connectDB } from "@/lib/db";
import { Client } from "@/models/Client";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EstadoConsulta, EstadoOrden, ErrorWeb, Volver, fechaHora } from "../../ui";
import { ReenviarVerificacion } from "./reenviar-verificacion";

export const dynamic = "force-dynamic";

type Detalle = { item: PortalCliente; consultas: PortalConsulta[]; ocs: PortalOrden[] };

export default async function ClienteWebPage({ params }: { params: { id: string } }) {
  await requirePortalWebPage();
  if (!isObjectId(params.id)) notFound();

  let detalle: Detalle | null = null;
  let error = "";
  try {
    detalle = await portalFetch<Detalle>(`/customers/${params.id}`);
  } catch (e) {
    if (e instanceof PortalWebError && e.status === 404) notFound();
    error = e instanceof PortalWebError ? e.message : "No se pudo leer el cliente.";
  }

  await connectDB();
  const ligado = await Client.findOne({ webUserId: params.id }).select("codigo nombre").lean();

  return (
    <div className="flex flex-col gap-4">
      <Volver href="/portal-clientes?tab=clientes">Clientes web</Volver>
      {error || !detalle ? (
        <ErrorWeb mensaje={error || "No se pudo leer el cliente."} />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold">{detalle.item.empresa || detalle.item.username}</h1>
              <p className="text-sm text-muted-foreground">Registrado {fechaHora(detalle.item.createdAt)}</p>
            </div>
            {ligado ? (
              <Badge variant="success">
                En Clientes de PayFlow: {ligado.codigo} · {ligado.nombre}
              </Badge>
            ) : (
              <Badge variant="default">Todavía no está en Clientes de PayFlow</Badge>
            )}
          </div>

          <div className="grid gap-3 rounded-lg border border-border bg-card p-4 text-sm shadow-sm sm:grid-cols-2 lg:grid-cols-5">
            <Dato label="Nombre" value={detalle.item.username} />
            <Dato label="Empresa" value={detalle.item.empresa} />
            <Dato label="CUIT" value={detalle.item.cuit} />
            <Dato label="Email" value={detalle.item.email} />
            <Dato label="Teléfono" value={detalle.item.telefono} />
            {!detalle.item.emailVerified && (
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
                <Badge variant="warning">Sin confirmar email</Badge>
                <ReenviarVerificacion id={detalle.item.id} />
              </div>
            )}
          </div>

          <section className="flex flex-col gap-2">
            <h2 className="font-semibold">Consultas ({detalle.consultas.length})</h2>
            {detalle.consultas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin consultas.</p>
            ) : (
              <Table compact>
                <TableHeader>
                  <TableRow>
                    <TableHead>N°</TableHead>
                    <TableHead>Asunto</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Último mensaje</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detalle.consultas.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="whitespace-nowrap font-medium">
                        <Link href={`/portal-clientes/consultas/${c.id}`} className="text-primary hover:underline">
                          {c.codigo}
                        </Link>
                      </TableCell>
                      <TableCell>
                        {c.asunto}
                        <div className="text-xs text-muted-foreground">
                          {INQUIRY_CATEGORY_LABEL[c.categoria] || c.categoria}
                        </div>
                      </TableCell>
                      <TableCell>
                        <EstadoConsulta estado={c.estado} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {fechaHora(c.lastMessageAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-semibold">Órdenes de compra ({detalle.ocs.length})</h2>
            {detalle.ocs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin órdenes de compra.</p>
            ) : (
              <Table compact>
                <TableHeader>
                  <TableRow>
                    <TableHead>N°</TableHead>
                    <TableHead>N° OC del cliente</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Recibida</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {detalle.ocs.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className="whitespace-nowrap font-medium">
                        <Link href={`/portal-clientes/ordenes/${o.id}`} className="text-primary hover:underline">
                          {o.codigo}
                        </Link>
                      </TableCell>
                      <TableCell>{o.numeroOC || "—"}</TableCell>
                      <TableCell>
                        <EstadoOrden estado={o.estado} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{fechaHora(o.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Dato({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="break-words">{value || "—"}</p>
    </div>
  );
}
