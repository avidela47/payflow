import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { SensorFuente } from "@/models/SensorFuente";

// Sincronización PayFlow → web (itelsasas.com), pedida por Ariel el
// 2026-12-16. PayFlow es la fuente de verdad de Stock → Sensores y fuentes:
// cada vez que cambia el precio o el stock de uno acá, se le manda a la web
// el precio (U$D, igual en las dos) y el stock. Se empareja por código.
// La web solo actualiza productos que ya tiene (no crea nuevos) y muestra 0
// si acá el stock está en negativo.
//
// La vuelta (venta en la web → descuenta acá) está en
// src/app/api/sync/web-stock/route.ts.
//
// Variables en .env (las dos vacías = sincronización apagada):
//   WEB_SYNC_URL=http://127.0.0.1:5000   (backend de la web, mismo VPS)
//   WEB_SYNC_KEY=<la misma clave que PAYFLOW_SYNC_KEY en la web>

// priceUSD queda afuera si en PayFlow es 0 o no es un número: nunca se le
// manda a la web un precio 0 (pedido de Ariel, 2026-12-16). El stock sí va.
export type WebSyncItem = { code: string; priceUSD?: number; stock: number };

export function precioValido(precio: unknown): precio is number {
  return typeof precio === "number" && Number.isFinite(precio) && precio > 0;
}
export type WebSyncResult = {
  ok: boolean;
  actualizados?: string[];
  sinCambios?: string[];
  noEncontrados?: string[];
  errores?: { code: string; error: string }[];
  error?: string;
};

function config() {
  const url = (process.env.WEB_SYNC_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.WEB_SYNC_KEY || "").trim();
  return url && key ? { url, key } : null;
}

export function webSyncActivo(): boolean {
  return config() !== null;
}

export async function enviarItemsAWeb(items: WebSyncItem[]): Promise<WebSyncResult> {
  const cfg = config();
  if (!cfg) return { ok: false, error: "Sincronización con la web apagada (faltan WEB_SYNC_URL/WEB_SYNC_KEY)." };
  if (items.length === 0) return { ok: true, actualizados: [] };
  items = items.map(({ priceUSD, ...rest }) => (precioValido(priceUSD) ? { ...rest, priceUSD } : rest));
  try {
    const res = await fetch(`${cfg.url}/api/sync/products`, {
      method: "PUT",
      headers: { "content-type": "application/json", "x-sync-key": cfg.key },
      body: JSON.stringify({ items }),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as WebSyncResult & { msg?: string };
    if (!res.ok) return { ok: false, error: data.msg || `HTTP ${res.status}` };
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Manda a la web el precio y stock actuales de los sensores/fuentes dados
 * (por _id o por código). Nunca tira error: si la web no responde, se
 * registra en el log y el guardado en PayFlow sigue igual. Para dejar todo
 * parejo después de un corte: `npx tsx src/scripts/sync-web.ts --apply`.
 */
export async function empujarSensoresAWeb(filtro: { ids?: string[]; codigos?: string[] }): Promise<void> {
  if (!webSyncActivo()) return;
  try {
    await connectDB();
    const or: Record<string, unknown>[] = [];
    const ids = (filtro.ids ?? []).filter((id) => mongoose.isValidObjectId(id));
    if (ids.length) or.push({ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) } });
    const codigos = (filtro.codigos ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean);
    if (codigos.length) or.push({ codigo: { $in: codigos } });
    if (or.length === 0) return;

    const docs = await SensorFuente.find({ $or: or }).select("codigo precio stockActual").lean();
    const r = await enviarItemsAWeb(
      docs.map((d) => ({ code: d.codigo, priceUSD: d.precio ?? 0, stock: d.stockActual ?? 0 }))
    );
    if (!r.ok) console.error("[web-sync] no se pudo actualizar la web:", r.error ?? r.errores);
  } catch (err) {
    console.error("[web-sync] error:", err);
  }
}
