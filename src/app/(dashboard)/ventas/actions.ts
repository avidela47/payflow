"use server";

import mongoose from "mongoose";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/db";
import { Sale, type ISaleItem } from "@/models/Sale";
import { SensorFuente } from "@/models/SensorFuente";
import { empujarSensoresAWeb } from "@/lib/web-sync";
import { getSession } from "@/lib/auth";
import { descontarStockActivo, ivaDentroDe, round2, subtotalItems, totalConIva } from "@/lib/venta-items";

const itemSchema = z.object({
  sensorFuenteId: z.string().optional(),
  codigo: z.string().trim().default(""),
  descripcion: z.string().trim().min(1, "Hay un ítem sin descripción."),
  cantidad: z.coerce.number().positive("La cantidad de cada ítem tiene que ser mayor a cero."),
  precioUnitario: z.coerce.number().min(0, "El precio no puede ser negativo."),
});

const saleSchema = z.object({
  clientId: z.string().min(1, "Elegí un cliente."),
  saleDate: z.string().min(1, "Falta la fecha de venta."),
  paymentMethod: z.string().optional(),
  expectedCollectionDate: z.string().optional(),
  currency: z.enum(["ARS", "USD"]).default("ARS"),
  // Uno u otro según `currency` — se valida a mano abajo, no acá. Si la
  // venta tiene ítems, el monto se calcula y estos se ignoran.
  amount: z.coerce.number().positive().optional(),
  usdAmount: z.coerce.number().positive().optional(),
  exchangeRate: z.coerce.number().positive().optional(),
  remitoNumber: z.string().optional(),
  invoiceNumber: z.string().optional(),
  purchaseOrderNumber: z.string().optional(),
  notes: z.string().optional(),
  // Canal + desglose. Todo opcional: es informativo, no bloquea el guardado.
  channel: z.enum(["OFICINA", "MERCADO_LIBRE"]).default("OFICINA"),
  mlCommission: z.coerce.number().min(0).optional(),
  mlShipping: z.coerce.number().min(0).optional(),
  mlTaxes: z.coerce.number().min(0).optional(),
  // Oficina — montos fijos en pesos (copiados de la factura).
  profitAmount: z.coerce.number().min(0).optional(),
  iibbAmount: z.coerce.number().min(0).optional(),
  // Solo se usa si no se eligió un IVA en porcentaje (ventas viejas o
  // carga manual). Con porcentaje, el monto de IVA se calcula.
  ivaAmount: z.coerce.number().min(0).optional(),
  otherAmount: z.coerce.number().min(0).optional(),
  ivaPorcentaje: z.coerce.number().min(0).max(100).optional(),
  items: z.array(itemSchema).default([]),
});

type SaleData = z.infer<typeof saleSchema>;

function parseItems(raw: FormDataEntryValue | null): unknown[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseSaleForm(formData: FormData) {
  return saleSchema.safeParse({
    clientId: formData.get("clientId"),
    saleDate: formData.get("saleDate"),
    paymentMethod: formData.get("paymentMethod") || undefined,
    expectedCollectionDate: formData.get("expectedCollectionDate") || undefined,
    currency: formData.get("currency") || "ARS",
    amount: formData.get("amount") || undefined,
    usdAmount: formData.get("usdAmount") || undefined,
    exchangeRate: formData.get("exchangeRate") || undefined,
    remitoNumber: formData.get("remitoNumber") || undefined,
    invoiceNumber: formData.get("invoiceNumber") || undefined,
    purchaseOrderNumber: formData.get("purchaseOrderNumber") || undefined,
    notes: formData.get("notes") || undefined,
    channel: formData.get("channel") || "OFICINA",
    mlCommission: formData.get("mlCommission") || undefined,
    mlShipping: formData.get("mlShipping") || undefined,
    mlTaxes: formData.get("mlTaxes") || undefined,
    profitAmount: formData.get("profitAmount") || undefined,
    iibbAmount: formData.get("iibbAmount") || undefined,
    ivaAmount: formData.get("ivaAmount") || undefined,
    otherAmount: formData.get("otherAmount") || undefined,
    ivaPorcentaje: formData.get("ivaPorcentaje") || undefined,
    items: parseItems(formData.get("items")),
  });
}

type Resolved =
  | {
      ok: true;
      amount: number;
      currency: "ARS" | "USD";
      usdAmount?: number;
      exchangeRate?: number;
      items: ISaleItem[];
      subtotal?: number;
    }
  | { ok: false; error: string };

// Mismo criterio que Costos Fijos: si es USD, exige cotización y calcula el
// equivalente en pesos. Con ítems, el total sale de subtotal + IVA% (en la
// moneda de la venta); sin ítems, del monto cargado a mano.
function resolveAmount(data: SaleData): Resolved {
  const items: ISaleItem[] = data.items.map((it) => ({
    sensorFuente:
      it.sensorFuenteId && mongoose.isValidObjectId(it.sensorFuenteId)
        ? new mongoose.Types.ObjectId(it.sensorFuenteId)
        : null,
    codigo: it.codigo.toUpperCase(),
    descripcion: it.descripcion,
    cantidad: it.cantidad,
    precioUnitario: round2(it.precioUnitario),
  }));

  if (items.length > 0) {
    const subtotal = subtotalItems(items);
    const total = totalConIva(subtotal, data.ivaPorcentaje);
    if (total <= 0) return { ok: false, error: "El total de los ítems tiene que ser mayor a cero." };
    if (data.currency === "USD") {
      if (!data.exchangeRate) return { ok: false, error: "Falta la cotización del dólar." };
      return {
        ok: true,
        amount: round2(total * data.exchangeRate),
        currency: "USD",
        usdAmount: total,
        exchangeRate: data.exchangeRate,
        items,
        subtotal,
      };
    }
    return { ok: true, amount: total, currency: "ARS", items, subtotal };
  }

  if (data.currency === "USD") {
    if (!data.usdAmount || !data.exchangeRate) {
      return { ok: false, error: "Falta el monto en USD o la cotización." };
    }
    return {
      ok: true,
      amount: round2(data.usdAmount * data.exchangeRate),
      currency: "USD",
      usdAmount: data.usdAmount,
      exchangeRate: data.exchangeRate,
      items,
    };
  }

  if (!data.amount) {
    return { ok: false, error: "El monto tiene que ser mayor a cero." };
  }
  return { ok: true, amount: data.amount, currency: "ARS", items };
}

// IVA de Oficina en pesos: si hay porcentaje se calcula sobre el total en
// pesos; si no, queda el monto cargado a mano (como antes).
function ivaOficina(data: SaleData, amountArs: number): number | undefined {
  if (data.ivaPorcentaje != null) return ivaDentroDe(amountArs, data.ivaPorcentaje);
  return data.ivaAmount;
}

// Unidades por ítem de Sensores y fuentes (sumando renglones repetidos).
function cantidadesPorSensor(items: ISaleItem[] | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items ?? []) {
    if (!it.sensorFuente) continue;
    const id = it.sensorFuente.toString();
    m.set(id, (m.get(id) ?? 0) + it.cantidad);
  }
  return m;
}

// Aplica al stock la diferencia entre lo que la venta descontaba antes y lo
// que descuenta ahora. Crear = antes vacío; borrar = ahora vacío.
async function ajustarStock(antes: ISaleItem[] | undefined, ahora: ISaleItem[] | undefined) {
  const a = cantidadesPorSensor(antes);
  const b = cantidadesPorSensor(ahora);
  const ids = new Set([...a.keys(), ...b.keys()]);
  const ops = [...ids]
    .map((id) => ({ id, delta: (a.get(id) ?? 0) - (b.get(id) ?? 0) }))
    .filter((x) => x.delta !== 0)
    .map((x) => ({
      updateOne: {
        filter: { _id: new mongoose.Types.ObjectId(x.id) },
        update: { $inc: { stockActual: x.delta } },
      },
    }));
  if (ops.length > 0) {
    await SensorFuente.bulkWrite(ops);
    // El stock nuevo también va a la web (itelsasas.com).
    await empujarSensoresAWeb({ ids: [...ids] });
  }
  return ops.length > 0;
}

function revalidar(stockTocado: boolean) {
  revalidatePath("/ventas");
  revalidatePath("/");
  if (stockTocado) revalidatePath("/sensores");
}

export async function createSale(formData: FormData) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  const parsed = parseSaleForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const resolved = resolveAmount(parsed.data);
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  let stockTocado = false;
  let id: string;
  const descuenta = descontarStockActivo();
  try {
    await connectDB();
    const sale = await Sale.create({
      client: parsed.data.clientId,
      saleDate: new Date(parsed.data.saleDate),
      paymentMethod: parsed.data.paymentMethod,
      expectedCollectionDate: parsed.data.expectedCollectionDate
        ? new Date(parsed.data.expectedCollectionDate)
        : undefined,
      amount: resolved.amount,
      currency: resolved.currency,
      usdAmount: resolved.usdAmount,
      exchangeRate: resolved.exchangeRate,
      remitoNumber: parsed.data.remitoNumber,
      invoiceNumber: parsed.data.invoiceNumber,
      purchaseOrderNumber: parsed.data.purchaseOrderNumber,
      notes: parsed.data.notes,
      channel: parsed.data.channel,
      items: resolved.items.length > 0 ? resolved.items : undefined,
      subtotal: resolved.subtotal,
      ivaPorcentaje: parsed.data.ivaPorcentaje,
      stockDescontado: descuenta,
      ...(parsed.data.channel === "MERCADO_LIBRE"
        ? {
            mlCommission: parsed.data.mlCommission,
            mlShipping: parsed.data.mlShipping,
            mlTaxes: parsed.data.mlTaxes,
          }
        : {
            profitAmount: parsed.data.profitAmount,
            iibbAmount: parsed.data.iibbAmount,
            ivaAmount: ivaOficina(parsed.data, resolved.amount),
            otherAmount: parsed.data.otherAmount,
          }),
    });
    id = sale._id.toString();
    if (descuenta) stockTocado = await ajustarStock(undefined, resolved.items);
  } catch (err) {
    console.error("createSale error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo crear la venta: ${message}` };
  }

  revalidar(stockTocado);
  return { ok: true, id };
}

export async function updateSale(saleId: string, formData: FormData) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  const parsed = parseSaleForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const resolved = resolveAmount(parsed.data);
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  // $set/$unset explícitos (igual que con USD/ARS) para poder limpiar los
  // campos del canal que no corresponde cuando se cambia de uno a otro.
  const setFields: Record<string, unknown> = {
    client: parsed.data.clientId,
    saleDate: new Date(parsed.data.saleDate),
    paymentMethod: parsed.data.paymentMethod,
    expectedCollectionDate: parsed.data.expectedCollectionDate
      ? new Date(parsed.data.expectedCollectionDate)
      : undefined,
    amount: resolved.amount,
    currency: resolved.currency,
    remitoNumber: parsed.data.remitoNumber,
    invoiceNumber: parsed.data.invoiceNumber,
    purchaseOrderNumber: parsed.data.purchaseOrderNumber,
    notes: parsed.data.notes,
    channel: parsed.data.channel,
  };

  const unsetFields: Record<string, ""> = {};

  if (resolved.currency === "USD") {
    setFields.usdAmount = resolved.usdAmount;
    setFields.exchangeRate = resolved.exchangeRate;
  } else {
    unsetFields.usdAmount = "";
    unsetFields.exchangeRate = "";
  }

  if (resolved.items.length > 0) {
    setFields.items = resolved.items;
    setFields.subtotal = resolved.subtotal;
  } else {
    unsetFields.items = "";
    unsetFields.subtotal = "";
  }
  if (parsed.data.ivaPorcentaje != null) setFields.ivaPorcentaje = parsed.data.ivaPorcentaje;
  else unsetFields.ivaPorcentaje = "";

  if (parsed.data.channel === "MERCADO_LIBRE") {
    setFields.mlCommission = parsed.data.mlCommission;
    setFields.mlShipping = parsed.data.mlShipping;
    setFields.mlTaxes = parsed.data.mlTaxes;
    unsetFields.profitAmount = "";
    unsetFields.iibbAmount = "";
    unsetFields.ivaAmount = "";
    unsetFields.otherAmount = "";
  } else {
    setFields.profitAmount = parsed.data.profitAmount;
    setFields.iibbAmount = parsed.data.iibbAmount;
    setFields.ivaAmount = ivaOficina(parsed.data, resolved.amount);
    setFields.otherAmount = parsed.data.otherAmount;
    unsetFields.mlCommission = "";
    unsetFields.mlShipping = "";
    unsetFields.mlTaxes = "";
  }

  let stockTocado = false;
  try {
    await connectDB();
    const anterior = await Sale.findById(saleId).lean();
    if (!anterior) return { ok: false, error: "La venta ya no existe." };
    await Sale.findByIdAndUpdate(saleId, {
      $set: setFields,
      $unset: unsetFields,
    });
    // Solo las ventas que descontaron al crearse ajustan stock al editarse.
    if (anterior.stockDescontado) stockTocado = await ajustarStock(anterior.items, resolved.items);
  } catch (err) {
    console.error("updateSale error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo editar la venta: ${message}` };
  }

  revalidar(stockTocado);
  return { ok: true, id: saleId };
}

export async function setSaleCollected(saleId: string, collected: boolean) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  try {
    await connectDB();
    if (collected) {
      await Sale.findByIdAndUpdate(saleId, { collected: true, collectedDate: new Date() });
    } else {
      await Sale.findByIdAndUpdate(saleId, { collected: false, $unset: { collectedDate: "" } });
    }
  } catch (err) {
    console.error("setSaleCollected error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo cambiar el estado: ${message}` };
  }

  revalidatePath("/ventas");
  revalidatePath("/");
  return { ok: true };
}

export async function deleteSale(saleId: string) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  let stockTocado = false;
  try {
    await connectDB();
    const borrada = await Sale.findByIdAndDelete(saleId).lean();
    // Devuelve al stock lo que la venta había descontado.
    if (borrada?.stockDescontado) stockTocado = await ajustarStock(borrada.items, undefined);
  } catch (err) {
    console.error("deleteSale error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo borrar la venta: ${message}` };
  }

  revalidar(stockTocado);
  return { ok: true };
}
