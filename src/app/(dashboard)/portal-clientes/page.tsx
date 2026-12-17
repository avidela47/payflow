import Link from "next/link";
import { Search, Paperclip } from "lucide-react";
import { requirePortalWebPage } from "@/lib/web-portal-acceso";
import {
  portalFetch,
  queryString,
  PortalWebError,
  INQUIRY_STATUSES,
  INQUIRY_STATUS_LABEL,
  INQUIRY_CATEGORY_LABEL,
  PO_STATUSES,
  PO_STATUS_LABEL,
  type PortalCliente,
  type PortalConsulta,
  type PortalOrden,
  type PortalResumen,
} from "@/lib/web-portal";
import { vincularClientesWeb, type ClienteLigado } from "@/lib/web-portal-clientes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { EstadoConsulta, EstadoOrden, ErrorWeb, fechaHora } from "./ui";

export const dynamic = "force-dynamic";

type Tab = "consultas" | "ordenes" | "clientes";
const TABS: { key: Tab; label: string }[] = [
  { key: "consultas", label: "Consultas" },
  { key: "ordenes", label: "Órdenes de compra" },
  { key: "clientes", label: "Clientes web" },
];

type SP = { tab?: string; estado?: string; q?: string };

export default async function PortalClientesPage({ searchParams }: { searchParams: SP }) {
  await requirePortalWebPage();

  const tab: Tab = TABS.some((t) => t.key === searchParams.tab) ? (searchParams.tab as Tab) : "consultas";
  const q = (searchParams.q || "").trim().slice(0, 80);
  const estado = searchParams.estado || "";

  let resumen: PortalResumen | null = null;
  let consultas: PortalConsulta[] = [];
  let ordenes: PortalOrden[] = [];
  let clientes: PortalCliente[] = [];
  let ligados = new Map<string, ClienteLigado>();
  let error = "";

  try {
    const [r, cl] = await Promise.all([
      portalFetch<PortalResumen>("/summary"),
      portalFetch<{ items: PortalCliente[] }>("/customers?rol=user"),
    ]);
    resumen = r;
    // Cada vez que se entra al módulo, los clientes nuevos de la web (con
    // el email confirmado) quedan dados de alta en Clientes de PayFlow.
    ligados = await vincularClientesWeb(cl.items);

    if (tab === "consultas") {
      const est = (INQUIRY_STATUSES as readonly string[]).includes(estado) ? estado : undefined;
      consultas = (await portalFetch<{ items: PortalConsulta[] }>(`/inquiries${queryString({ estado: est, q })}`)).items;
    } else if (tab === "ordenes") {
      const est = (PO_STATUSES as readonly string[]).includes(estado) ? estado : undefined;
      ordenes = (await portalFetch<{ items: PortalOrden[] }>(`/purchase-orders${queryString({ estado: est, q })}`)).items;
    } else {
      const ver = estado === "si" || estado === "no" ? estado : undefined;
      clientes = (
        await portalFetch<{ items: PortalCliente[] }>(`/customers${queryString({ rol: "user", verificado: ver, q })}`)
      ).items;
    }
  } catch (e) {
    error = e instanceof PortalWebError ? e.message : "No se pudo leer el portal de la web.";
    console.error("[portal-clientes]", e);
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Portal de clientes</h1>
        <p className="text-sm text-muted-foreground">
          Consultas y órdenes de compra que llegan desde itelsasas.com. Lo que hacés acá se ve en la web al instante.
        </p>
      </div>

      {resumen && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Consultas abiertas" value={resumen.consultasAbiertas} alert={resumen.consultasAbiertas > 0} />
          <Kpi label="OC pendientes" value={resumen.ocPendientes} alert={resumen.ocPendientes > 0} />
          <Kpi label="Clientes registrados" value={resumen.clientes} />
          <Kpi label="Sin confirmar email" value={resumen.clientesSinVerificar} />
        </div>
      )}

      <nav className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/portal-clientes?tab=${t.key}`}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === t.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <form method="get" className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input type="hidden" name="tab" value={tab} />
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={q}
            placeholder={
              tab === "clientes" ? "Buscar por nombre, empresa, CUIT o email" : "Buscar por número, cliente o empresa"
            }
            className="pl-9"
          />
        </div>
        <div className="sm:w-56">
          <Select name="estado" defaultValue={estado} aria-label="Estado">
            <option value="">Todos los estados</option>
            {tab === "consultas" &&
              INQUIRY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {INQUIRY_STATUS_LABEL[s]}
                </option>
              ))}
            {tab === "ordenes" &&
              PO_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PO_STATUS_LABEL[s]}
                </option>
              ))}
            {tab === "clientes" && (
              <>
                <option value="si">Email confirmado</option>
                <option value="no">Sin confirmar</option>
              </>
            )}
          </Select>
        </div>
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </form>

      {error ? (
        <ErrorWeb mensaje={error} />
      ) : tab === "consultas" ? (
        <TablaConsultas items={consultas} />
      ) : tab === "ordenes" ? (
        <TablaOrdenes items={ordenes} />
      ) : (
        <TablaClientes items={clientes} ligados={ligados} />
      )}
    </div>
  );
}

function Kpi({ label, value, alert = false }: { label: string; value: number; alert?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("text-2xl font-semibold tracking-tight", alert && "text-warning")}>{value}</p>
    </div>
  );
}

function Vacio({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function TablaConsultas({ items }: { items: PortalConsulta[] }) {
  if (items.length === 0) return <Vacio>No hay consultas con ese filtro.</Vacio>;
  return (
    <Table compact>
      <TableHeader>
        <TableRow>
          <TableHead>N°</TableHead>
          <TableHead>Asunto</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Último mensaje</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((c) => (
          <TableRow key={c.id}>
            <TableCell className="whitespace-nowrap font-medium">
              <Link href={`/portal-clientes/consultas/${c.id}`} className="text-primary hover:underline">
                {c.codigo}
              </Link>
            </TableCell>
            <TableCell>
              <Link href={`/portal-clientes/consultas/${c.id}`} className="hover:underline">
                {c.asunto}
              </Link>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {INQUIRY_CATEGORY_LABEL[c.categoria] || c.categoria}
                {c.cantidadAdjuntos > 0 && (
                  <span className="inline-flex items-center gap-0.5">
                    <Paperclip className="h-3 w-3" />
                    {c.cantidadAdjuntos}
                  </span>
                )}
              </div>
            </TableCell>
            <TableCell>
              <div>{c.cliente?.empresa || c.cliente?.username || "—"}</div>
              {c.cliente?.empresa && <div className="text-xs text-muted-foreground">{c.cliente.username}</div>}
            </TableCell>
            <TableCell>
              <div className="flex flex-col items-start gap-1">
                <EstadoConsulta estado={c.estado} />
                {c.estado !== "cerrada" && c.ultimoAutor === "cliente" && (
                  <span className="text-xs font-medium text-warning">Espera respuesta</span>
                )}
              </div>
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{fechaHora(c.lastMessageAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function TablaOrdenes({ items }: { items: PortalOrden[] }) {
  if (items.length === 0) return <Vacio>No hay órdenes de compra con ese filtro.</Vacio>;
  return (
    <Table compact>
      <TableHeader>
        <TableRow>
          <TableHead>N°</TableHead>
          <TableHead>N° OC del cliente</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Recibida</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((o) => (
          <TableRow key={o.id}>
            <TableCell className="whitespace-nowrap font-medium">
              <Link href={`/portal-clientes/ordenes/${o.id}`} className="text-primary hover:underline">
                {o.codigo}
              </Link>
            </TableCell>
            <TableCell>{o.numeroOC || "—"}</TableCell>
            <TableCell>
              <div>{o.cliente?.empresa || o.cliente?.username || "—"}</div>
              {o.cliente?.cuit && <div className="text-xs text-muted-foreground">{o.cliente.cuit}</div>}
            </TableCell>
            <TableCell>
              <EstadoOrden estado={o.estado} />
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{fechaHora(o.createdAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function TablaClientes({ items, ligados }: { items: PortalCliente[]; ligados: Map<string, ClienteLigado> }) {
  if (items.length === 0) return <Vacio>No hay clientes con ese filtro.</Vacio>;
  return (
    <Table compact>
      <TableHeader>
        <TableRow>
          <TableHead>Cliente</TableHead>
          <TableHead>CUIT</TableHead>
          <TableHead>Contacto</TableHead>
          <TableHead>Actividad</TableHead>
          <TableHead>En PayFlow</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((c) => {
          const ligado = ligados.get(c.id);
          return (
            <TableRow key={c.id}>
              <TableCell>
                <Link href={`/portal-clientes/clientes/${c.id}`} className="font-medium text-primary hover:underline">
                  {c.empresa || c.username}
                </Link>
                <div className="text-xs text-muted-foreground">
                  {c.empresa ? `${c.username} · ` : ""}registrado {fechaHora(c.createdAt).split(",")[0]}
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">{c.cuit || "—"}</TableCell>
              <TableCell>
                <div>{c.email}</div>
                {c.telefono && <div className="text-xs text-muted-foreground">{c.telefono}</div>}
                {!c.emailVerified && (
                  <Badge variant="warning" className="mt-1">
                    Sin confirmar email
                  </Badge>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap text-xs">
                <div>
                  {c.consultas} consultas{c.consultasAbiertas > 0 && <span className="text-warning"> ({c.consultasAbiertas} abiertas)</span>}
                </div>
                <div>
                  {c.ocs} OC{c.ocsPendientes > 0 && <span className="text-warning"> ({c.ocsPendientes} pendientes)</span>}
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {ligado ? (
                  <Badge variant="success">{ligado.codigo}</Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {c.emailVerified ? "Revisar a mano" : "Al confirmar email"}
                  </span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
