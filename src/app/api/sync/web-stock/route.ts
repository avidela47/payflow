import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { SensorFuente } from "@/models/SensorFuente";
import { WebStockMov } from "@/models/WebStockMov";
import { empujarSensoresAWeb } from "@/lib/web-sync";

// Web → PayFlow: cuando en itelsasas.com un pedido pasa a "pagado" (o se
// cancela uno que ya había descontado), la web avisa acá y se descuenta (o
// devuelve) lo mismo en Stock → Sensores y fuentes. Después se le manda a la
// web el stock que queda en PayFlow, que es el que manda.
//
// Body: { ref: string, motivo: string, items: [{ code, delta }] }
// Header: x-sync-key = WEB_SYNC_KEY

export const dynamic = "force-dynamic";

function autorizado(req: NextRequest): boolean {
  const expected = (process.env.WEB_SYNC_KEY || "").trim();
  const provided = req.headers.get("x-sync-key") || "";
  if (!expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return new NextResponse("Unauthorized", { status: 401 });

  let body: { ref?: unknown; motivo?: unknown; items?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const ref = typeof body.ref === "string" ? body.ref.trim() : "";
  const motivo = typeof body.motivo === "string" ? body.motivo : "";
  const items = (Array.isArray(body.items) ? body.items : [])
    .map((i) => ({
      code: String((i as { code?: unknown })?.code ?? "").trim().toUpperCase(),
      delta: Number((i as { delta?: unknown })?.delta),
    }))
    .filter((i) => i.code && Number.isFinite(i.delta) && i.delta !== 0);

  if (!ref) return NextResponse.json({ error: "Falta ref" }, { status: 400 });

  try {
    await connectDB();

    // Primero se registra el aviso (ref único). Si ya estaba aplicado, no se
    // repite; si quedó a medias (error entre el registro y el descuento), se
    // completa ahora.
    try {
      await WebStockMov.create({ ref, motivo, aplicado: false, items: items.map((i) => ({ ...i, encontrado: false })) });
    } catch (err) {
      if ((err as { code?: number })?.code !== 11000) throw err;
      const previo = await WebStockMov.findOne({ ref }).select("aplicado").lean();
      if (previo?.aplicado) return NextResponse.json({ ok: true, duplicado: true });
    }

    const existentes = await SensorFuente.find({ codigo: { $in: items.map((i) => i.code) } })
      .select("codigo")
      .lean();
    const hay = new Set(existentes.map((e) => e.codigo));

    const ops = items
      .filter((i) => hay.has(i.code))
      .map((i) => ({ updateOne: { filter: { codigo: i.code }, update: { $inc: { stockActual: i.delta } } } }));
    if (ops.length > 0) await SensorFuente.bulkWrite(ops);

    await WebStockMov.updateOne(
      { ref },
      { $set: { aplicado: true, items: items.map((i) => ({ ...i, encontrado: hay.has(i.code) })) } }
    );

    // La web queda con el número de PayFlow (fuente de verdad).
    await empujarSensoresAWeb({ codigos: [...hay] });

    const noEncontrados = items.filter((i) => !hay.has(i.code)).map((i) => i.code);
    if (noEncontrados.length) {
      console.warn(`[web-stock] ${ref}: códigos de la web que no están en PayFlow:`, noEncontrados);
    }
    return NextResponse.json({ ok: true, aplicados: ops.length, noEncontrados });
  } catch (err) {
    console.error("[web-stock] error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
