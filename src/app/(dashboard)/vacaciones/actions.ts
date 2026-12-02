"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { Vacacion } from "@/models/Vacacion";

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");

// Los períodos llegan como JSON (el formulario arma la lista en el cliente:
// cantidad variable de filas desde/hasta). Un período sin ninguna de las
// dos fechas se descarta (fila vacía); uno con solo una fecha, o con
// "hasta" antes de "desde", es error.
const vacacionSchema = z.object({
  nombre: z.string().trim().min(1, "Falta el nombre."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color inválido."),
  periodos: z
    .array(z.object({ desde: z.string(), hasta: z.string() }))
    .transform((list) => list.filter((p) => p.desde || p.hasta))
    .pipe(
      z.array(
        z
          .object({ desde: fecha, hasta: fecha })
          .refine((p) => p.hasta >= p.desde, "Hay un período con la fecha 'hasta' antes que 'desde'.")
      )
    ),
});

function parseForm(formData: FormData) {
  let periodos: unknown = [];
  try {
    periodos = JSON.parse(String(formData.get("periodos") ?? "[]"));
  } catch {
    periodos = [];
  }
  return vacacionSchema.safeParse({
    nombre: formData.get("nombre"),
    color: formData.get("color"),
    periodos,
  });
}

export async function createVacacion(formData: FormData) {
  const session = await getSession();
  if (!session?.user) return { ok: false, error: "No autenticado." };

  const parsed = parseForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  try {
    await connectDB();
    await Vacacion.create(parsed.data);
  } catch (err) {
    console.error("createVacacion error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo guardar: ${message}` };
  }

  revalidatePath("/vacaciones");
  return { ok: true };
}

export async function updateVacacion(id: string, formData: FormData) {
  const session = await getSession();
  if (!session?.user) return { ok: false, error: "No autenticado." };

  const parsed = parseForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  try {
    await connectDB();
    await Vacacion.findByIdAndUpdate(id, parsed.data);
  } catch (err) {
    console.error("updateVacacion error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo guardar: ${message}` };
  }

  revalidatePath("/vacaciones");
  return { ok: true };
}

export async function deleteVacacion(id: string) {
  const session = await getSession();
  if (!session?.user) return { ok: false, error: "No autenticado." };

  try {
    await connectDB();
    await Vacacion.findByIdAndDelete(id);
  } catch (err) {
    console.error("deleteVacacion error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo borrar: ${message}` };
  }

  revalidatePath("/vacaciones");
  return { ok: true };
}
