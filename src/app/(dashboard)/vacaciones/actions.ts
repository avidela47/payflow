"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/db";
import { puedeUsarVacaciones } from "@/lib/vacaciones-acceso";
import { Vacacion } from "@/models/Vacacion";

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");

// Los períodos llegan como JSON (el formulario arma la lista en el cliente:
// cantidad variable de filas desde/hasta). Un período sin ninguna de las
// dos fechas se descarta (fila vacía); uno con solo una fecha, o con
// "hasta" antes de "desde", es error.
const vacacionSchema = z.object({
  employee: z.string().regex(/^[0-9a-f]{24}$/, "Elegí un empleado."),
  apodo: z.string().trim().max(30).optional().default(""),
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
    employee: formData.get("employee"),
    apodo: formData.get("apodo") ?? "",
    color: formData.get("color"),
    periodos,
  });
}

function errorDeGuardado(err: unknown) {
  // Índice único en `employee`: una sola ficha por persona.
  if (err && typeof err === "object" && "code" in err && (err as { code?: number }).code === 11000) {
    return "Ese empleado ya tiene su ficha de vacaciones. Editala desde la tabla.";
  }
  const message = err instanceof Error ? err.message : String(err);
  return `No se pudo guardar: ${message}`;
}

export async function createVacacion(formData: FormData) {
  if (!(await puedeUsarVacaciones())) return { ok: false, error: "No autorizado." };

  const parsed = parseForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  try {
    await connectDB();
    await Vacacion.create(parsed.data);
  } catch (err) {
    console.error("createVacacion error:", err);
    return { ok: false, error: errorDeGuardado(err) };
  }

  revalidatePath("/vacaciones");
  return { ok: true };
}

export async function updateVacacion(id: string, formData: FormData) {
  if (!(await puedeUsarVacaciones())) return { ok: false, error: "No autorizado." };

  const parsed = parseForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  try {
    await connectDB();
    await Vacacion.findByIdAndUpdate(id, parsed.data, { runValidators: true });
  } catch (err) {
    console.error("updateVacacion error:", err);
    return { ok: false, error: errorDeGuardado(err) };
  }

  revalidatePath("/vacaciones");
  return { ok: true };
}

export async function deleteVacacion(id: string) {
  if (!(await puedeUsarVacaciones())) return { ok: false, error: "No autorizado." };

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
