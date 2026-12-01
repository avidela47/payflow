"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { obtenerConfiguracion } from "@/lib/configuracion";

// Solo OWNER — es un ajuste global de toda la empresa, no un módulo por
// usuario (no usa RestrictableModule). Mismo criterio que "esAdmin" en
// fabrica-proyectos/page.tsx.
export async function actualizarStockMinimoFabricacion(formData: FormData) {
  const session = await getSession();
  if (!session?.user || session.user.role !== "OWNER") {
    return { ok: false, error: "No autorizado." };
  }

  const raw = formData.get("stockMinimoFabricacion");
  const valor = Number(raw);
  if (!Number.isFinite(valor) || valor < 0 || !Number.isInteger(valor)) {
    return { ok: false, error: "Ingresá un número entero mayor o igual a 0." };
  }

  try {
    const config = await obtenerConfiguracion();
    config.stockMinimoFabricacion = valor;
    await config.save();
  } catch (err) {
    console.error("actualizarStockMinimoFabricacion error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo guardar: ${message}` };
  }

  revalidatePath("/configuracion");
  return { ok: true };
}
