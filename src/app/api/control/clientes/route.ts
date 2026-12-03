import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { Client } from "@/models/Client";
import { getNextSequence } from "@/models/Counter";

// "+ Nuevo cliente" desde Control en vivo: lo da de alta en Clientes de
// PayFlow, con el mismo criterio que clientes/actions.ts (nombre en
// MAYÚSCULA, código CLI-00N). Recibe el _id ya generado en el navegador
// porque el módulo lo usa en el proyecto/obra antes de que esto responda.
const bodySchema = z.object({
  id: z.string().regex(/^[0-9a-f]{24}$/),
  nombre: z.string().min(1).transform((v) => v.trim().toUpperCase()),
  cuit: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session?.user || session.user.restrictedModules?.includes("control")) {
    return NextResponse.json({ ok: false, error: "Sin acceso." }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Datos inválidos." }, { status: 400 });
  }

  try {
    await connectDB();
    const seq = await getNextSequence("client");
    await Client.create({
      _id: new mongoose.Types.ObjectId(parsed.data.id),
      nombre: parsed.data.nombre,
      cuit: parsed.data.cuit || undefined,
      codigo: `CLI-${String(seq).padStart(3, "0")}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      return NextResponse.json({ ok: false, error: "Ya existe un cliente con ese nombre." }, { status: 409 });
    }
    console.error("control/clientes POST:", err);
    return NextResponse.json({ ok: false, error: "No se pudo crear el cliente." }, { status: 500 });
  }
}
