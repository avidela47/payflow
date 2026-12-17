import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  INQUIRY_STATUS_LABEL,
  PO_STATUS_LABEL,
  type InquiryStatus,
  type PoStatus,
} from "@/lib/web-portal-tipos";

// Piezas visuales compartidas por las pantallas del Portal de clientes.

export function fechaHora(d?: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function tamano(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const INQ_VARIANT: Record<InquiryStatus, "warning" | "success" | "default"> = {
  abierta: "warning",
  respondida: "success",
  cerrada: "default",
};

export function EstadoConsulta({ estado }: { estado: InquiryStatus }) {
  return <Badge variant={INQ_VARIANT[estado]}>{INQUIRY_STATUS_LABEL[estado]}</Badge>;
}

const PO_VARIANT: Record<PoStatus, "warning" | "success" | "default" | "primary" | "destructive"> = {
  enviada: "warning",
  recibida: "warning",
  en_revision: "primary",
  aceptada: "success",
  en_curso: "primary",
  finalizada: "default",
  rechazada: "destructive",
};

export function EstadoOrden({ estado }: { estado: PoStatus }) {
  return <Badge variant={PO_VARIANT[estado]}>{PO_STATUS_LABEL[estado]}</Badge>;
}

export function Volver({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" />
      {children}
    </Link>
  );
}

export function ErrorWeb({ mensaje }: { mensaje: string }) {
  return (
    <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      {mensaje}
    </div>
  );
}
