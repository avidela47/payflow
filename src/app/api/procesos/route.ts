import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { sesionConProcesos } from "@/lib/procesos-acceso";
import { ProcesosMapa, PROCESOS_KEY } from "@/models/ProcesosMapa";

// Guardado del Mapa de Procesos (lo llama mapa-engine.ts con cada cambio,
// con una pausa de ~1 segundo). Es una ruta y no una server action porque
// el JSON de todos los mapas puede pasar el límite de 1 MB que Next pone a
// las server actions.
//
// Control de versión: el editor manda la `version` que tiene. Si en la
// base ya hay otra (otra persona guardó en el medio), responde 409 y no
// toca nada, para no pisar el trabajo del otro.

const MAX_BYTES = 8 * 1024 * 1024; // muy por debajo de los 16 MB de Mongo

const bodySchema = z.object({
  data: z.string().min(2).max(MAX_BYTES),
  version: z.number().int().min(0),
});

export async function PUT(request: NextRequest) {
  const session = await sesionConProcesos();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Sin acceso al Mapa de Procesos." }, { status: 403 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
    const parsed = JSON.parse(body.data);
    if (!parsed || !Array.isArray(parsed.maps)) throw new Error("formato");
  } catch {
    return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 });
  }

  await connectDB();
  const quien = session.user.name ?? session.user.email ?? "";

  try {
    const doc = await ProcesosMapa.findOneAndUpdate(
      { key: PROCESOS_KEY, version: body.version },
      { $set: { data: body.data, updatedBy: quien }, $inc: { version: 1 } },
      // upsert solo sirve la primera vez (no hay documento todavía y el
      // editor manda version 0). Si ya existe con otra versión, el insert
      // choca con el índice único de `key` → E11000 → conflicto.
      { new: true, upsert: body.version === 0 }
    ).lean();

    if (!doc) {
      return NextResponse.json({ ok: false, conflict: true }, { status: 409 });
    }
    return NextResponse.json({ ok: true, version: doc.version });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      return NextResponse.json({ ok: false, conflict: true }, { status: 409 });
    }
    console.error("procesos PUT:", err);
    return NextResponse.json({ ok: false, error: "No se pudo guardar." }, { status: 500 });
  }
}
