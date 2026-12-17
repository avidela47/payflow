// Estados, etiquetas y tipos del portal de clientes de la web (ver
// lib/web-portal.ts). Separado para que los componentes "use client" lo
// puedan importar sin arrastrar el código que habla con la web.

export const INQUIRY_STATUSES = ["abierta", "respondida", "cerrada"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
  abierta: "Abierta",
  respondida: "Respondida",
  cerrada: "Cerrada",
};

export const PO_STATUSES = [
  "enviada",
  "recibida",
  "en_revision",
  "aceptada",
  "en_curso",
  "finalizada",
  "rechazada",
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];
// "enviada" la pone la web al crearla; a mano se elige cualquiera de las otras.
export const PO_ADMIN_STATUSES = PO_STATUSES.filter((s) => s !== "enviada");
export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  enviada: "Enviada",
  recibida: "Recibida",
  en_revision: "En revisión",
  aceptada: "Aceptada",
  en_curso: "En curso",
  finalizada: "Finalizada",
  rechazada: "Rechazada",
};

export const INQUIRY_CATEGORY_LABEL: Record<string, string> = {
  tecnica: "Consulta técnica",
  comercial: "Consulta comercial",
  cotizacion: "Pedido de cotización",
  postventa: "Postventa / garantía",
  otra: "Otra",
};

export type PortalClienteRef = {
  id: string;
  username: string;
  email: string;
  empresa: string;
  cuit?: string;
  telefono: string;
};

export type PortalAdjunto = { id: string; nombre: string; mime: string; size: number };

export type PortalMensaje = {
  id: string;
  autor: "cliente" | "itelsa";
  autorNombre?: string;
  texto: string;
  createdAt: string;
  adjuntos: PortalAdjunto[];
};

export type PortalConsulta = {
  id: string;
  numero: number;
  codigo: string;
  categoria: string;
  asunto: string;
  estado: InquiryStatus;
  createdAt: string;
  lastMessageAt: string;
  cantidadMensajes: number;
  ultimoAutor: "cliente" | "itelsa" | null;
  cantidadAdjuntos: number;
  cliente?: PortalClienteRef;
  mensajes?: PortalMensaje[];
};

export type PortalOrden = {
  id: string;
  numero: number;
  codigo: string;
  numeroOC: string;
  nota: string;
  estado: PoStatus;
  respuesta: string;
  archivo: { nombre: string; size: number };
  historial: { estado: PoStatus; nota: string; por?: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
  cliente?: PortalClienteRef;
};

export type PortalCliente = {
  id: string;
  username: string;
  email: string;
  role: "user" | "admin";
  empresa: string;
  cuit: string;
  telefono: string;
  emailVerified: boolean;
  createdAt: string;
  consultas: number;
  consultasAbiertas: number;
  ocs: number;
  ocsPendientes: number;
  ultimaActividad: string | null;
};

export type PortalResumen = {
  consultasAbiertas: number;
  ocPendientes: number;
  clientes: number;
  clientesSinVerificar: number;
};
