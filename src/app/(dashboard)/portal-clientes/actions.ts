"use server";

import { revalidatePath } from "next/cache";
import { sesionConPortalWeb, nombreActor } from "@/lib/web-portal-acceso";
import {
  portalFetch,
  PortalWebError,
  isObjectId,
  INQUIRY_STATUSES,
  PO_ADMIN_STATUSES,
  type InquiryStatus,
  type PoStatus,
} from "@/lib/web-portal";

type Resultado = { ok: true; message?: string } | { ok: false; error: string };

const fallo = (e: unknown): Resultado => ({
  ok: false,
  error: e instanceof PortalWebError ? e.message : "No se pudo guardar. Probá de nuevo.",
});

export async function cambiarEstadoConsulta(id: string, estado: InquiryStatus): Promise<Resultado> {
  const session = await sesionConPortalWeb();
  if (!session) return { ok: false, error: "No tenés acceso al Portal de clientes." };
  if (!isObjectId(id) || !INQUIRY_STATUSES.includes(estado)) return { ok: false, error: "Datos inválidos." };
  try {
    await portalFetch(`/inquiries/${id}`, { method: "PATCH", json: { estado }, actor: nombreActor(session) });
  } catch (e) {
    return fallo(e);
  }
  revalidatePath(`/portal-clientes/consultas/${id}`);
  return { ok: true };
}

export async function actualizarOrden(
  id: string,
  datos: { estado: PoStatus; nota: string; notificar: boolean }
): Promise<Resultado> {
  const session = await sesionConPortalWeb();
  if (!session) return { ok: false, error: "No tenés acceso al Portal de clientes." };
  if (!isObjectId(id) || !(PO_ADMIN_STATUSES as readonly string[]).includes(datos.estado)) {
    return { ok: false, error: "Datos inválidos." };
  }
  try {
    await portalFetch(`/purchase-orders/${id}`, {
      method: "PATCH",
      json: { estado: datos.estado, nota: (datos.nota || "").slice(0, 2000), notificar: datos.notificar },
      actor: nombreActor(session),
    });
  } catch (e) {
    return fallo(e);
  }
  revalidatePath(`/portal-clientes/ordenes/${id}`);
  return { ok: true };
}

export async function reenviarVerificacion(id: string): Promise<Resultado> {
  const session = await sesionConPortalWeb();
  if (!session) return { ok: false, error: "No tenés acceso al Portal de clientes." };
  if (!isObjectId(id)) return { ok: false, error: "Datos inválidos." };
  try {
    const r = await portalFetch<{ message?: string }>(`/customers/${id}/resend-verification`, {
      method: "POST",
      actor: nombreActor(session),
    });
    return { ok: true, message: r.message };
  } catch (e) {
    return fallo(e);
  }
}
