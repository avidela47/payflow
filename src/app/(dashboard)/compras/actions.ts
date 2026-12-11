"use server";

import mongoose from "mongoose";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/db";
import {
  Purchase,
  PURCHASE_RECEIPT_STATUSES,
  type IPurchaseItem,
  type PurchaseReceiptStatus,
} from "@/models/Purchase";
import { getSession } from "@/lib/auth";
import { ivaDentroDe, round2, subtotalItems, totalConIva } from "@/lib/venta-items";

// Mismos ítems que Ventas (2026-12-11). Compras NO toca stock.
const itemSchema = z.object({
  sensorFuenteId: z.string().optional(),
  codigo: z.string().trim().default(""),
  descripcion: z.string().trim().min(1, "Hay un ítem sin descripción."),
  cantidad: z.coerce.number().positive("La cantidad de cada ítem tiene que ser mayor a cero."),
  precioUnitario: z.coerce.number().min(0, "El precio no puede ser negativo."),
});

const purchaseSchema = z.object({
  providerId: z.string().min(1, "Elegí un proveedor."),
  purchaseDate: z.string().min(1, "Falta la fecha de compra."),
  paymentMethod: z.string().optional(),
  expectedPaymentDate: z.string().optional(),
  currency: z.enum(["ARS", "USD"]).default("ARS"),
  // Uno u otro según `currency` — se valida a mano abajo, no acá.
  amount: z.coerce.number().positive().optional(),
  usdAmount: z.coerce.number().positive().optional(),
  exchangeRate: z.coerce.number().positive().optional(),
  remitoNumber: z.string().optional(),
  invoiceNumber: z.string().optional(),
  purchaseOrderNumber: z.string().optional(),
  notes: z.string().optional(),
  // Parte impositiva — montos en pesos, todo opcional. ivaAmount solo se
  // usa si no se eligió IVA en porcentaje.
  ivaAmount: z.coerce.number().min(0).optional(),
  iibbAmount: z.coerce.number().min(0).optional(),
  otherTaxAmount: z.coerce.number().min(0).optional(),
  ivaPorcentaje: z.coerce.number().min(0).max(100).optional(),
  items: z.array(itemSchema).default([]),
});

type PurchaseData = z.infer<typeof purchaseSchema>;

function parseItems(raw: FormDataEntryValue | null): unknown[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parsePurchaseForm(formData: FormData) {
  return purchaseSchema.safeParse({
    providerId: formData.get("providerId"),
    purchaseDate: formData.get("purchaseDate"),
    paymentMethod: formData.get("paymentMethod") || undefined,
    expectedPaymentDate: formData.get("expectedPaymentDate") || undefined,
    currency: formData.get("currency") || "ARS",
    amount: formData.get("amount") || undefined,
    usdAmount: formData.get("usdAmount") || undefined,
    exchangeRate: formData.get("exchangeRate") || undefined,
    remitoNumber: formData.get("remitoNumber") || undefined,
    invoiceNumber: formData.get("invoiceNumber") || undefined,
    purchaseOrderNumber: formData.get("purchaseOrderNumber") || undefined,
    notes: formData.get("notes") || undefined,
    ivaAmount: formData.get("ivaAmount") || undefined,
    iibbAmount: formData.get("iibbAmount") || undefined,
    otherTaxAmount: formData.get("otherTaxAmount") || undefined,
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
      items: IPurchaseItem[];
      subtotal?: number;
    }
  | { ok: false; error: string };

// Mismo criterio que Ventas: si es USD, exige cotización y calcula el
// equivalente en pesos. Con ítems, el total sale de subtotal + IVA% (en la
// moneda de la compra); sin ítems, del monto cargado a mano.
function resolveAmount(data: PurchaseData): Resolved {
  const items: IPurchaseItem[] = data.items.map((it) => ({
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

// IVA en pesos: con porcentaje se calcula sobre el total en pesos; sin
// porcentaje queda el monto cargado a mano.
function ivaCompra(data: PurchaseData, amountArs: number): number | undefined {
  if (data.ivaPorcentaje != null) return ivaDentroDe(amountArs, data.ivaPorcentaje);
  return data.ivaAmount;
}

export async function createPurchase(formData: FormData) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  const parsed = parsePurchaseForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const resolved = resolveAmount(parsed.data);
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  try {
    await connectDB();
    await Purchase.create({
      provider: parsed.data.providerId,
      purchaseDate: new Date(parsed.data.purchaseDate),
      paymentMethod: parsed.data.paymentMethod,
      expectedPaymentDate: parsed.data.expectedPaymentDate
        ? new Date(parsed.data.expectedPaymentDate)
        : undefined,
      // Toda compra nueva arranca "en curso" — se cambia a mano desde la
      // tabla una vez que se recibe.
      receiptStatus: "EN_CURSO",
      amount: resolved.amount,
      currency: resolved.currency,
      usdAmount: resolved.usdAmount,
      exchangeRate: resolved.exchangeRate,
      remitoNumber: parsed.data.remitoNumber,
      invoiceNumber: parsed.data.invoiceNumber,
      purchaseOrderNumber: parsed.data.purchaseOrderNumber,
      notes: parsed.data.notes,
      items: resolved.items.length > 0 ? resolved.items : undefined,
      subtotal: resolved.subtotal,
      ivaPorcentaje: parsed.data.ivaPorcentaje,
      ivaAmount: ivaCompra(parsed.data, resolved.amount),
      iibbAmount: parsed.data.iibbAmount,
      otherTaxAmount: parsed.data.otherTaxAmount,
    });
  } catch (err) {
    console.error("createPurchase error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo crear la compra: ${message}` };
  }

  revalidatePath("/compras");
  revalidatePath("/");
  return { ok: true };
}

export async function updatePurchase(purchaseId: string, formData: FormData) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  const parsed = parsePurchaseForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const resolved = resolveAmount(parsed.data);
  if (!resolved.ok) {
    return { ok: false, error: resolved.error };
  }

  try {
    await connectDB();
    // $set/$unset explícitos: al pasar de USD a ARS, o al sacar los ítems
    // o el IVA%, hay que BORRAR los valores viejos, no dejarlos pegados.
    const setFields: Record<string, unknown> = {
      provider: parsed.data.providerId,
      purchaseDate: new Date(parsed.data.purchaseDate),
      paymentMethod: parsed.data.paymentMethod,
      expectedPaymentDate: parsed.data.expectedPaymentDate
        ? new Date(parsed.data.expectedPaymentDate)
        : undefined,
      amount: resolved.amount,
      currency: resolved.currency,
      remitoNumber: parsed.data.remitoNumber,
      invoiceNumber: parsed.data.invoiceNumber,
      purchaseOrderNumber: parsed.data.purchaseOrderNumber,
      notes: parsed.data.notes,
      ivaAmount: ivaCompra(parsed.data, resolved.amount),
      iibbAmount: parsed.data.iibbAmount,
      otherTaxAmount: parsed.data.otherTaxAmount,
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

    await Purchase.findByIdAndUpdate(purchaseId, {
      $set: setFields,
      ...(Object.keys(unsetFields).length > 0 ? { $unset: unsetFields } : {}),
    });
  } catch (err) {
    console.error("updatePurchase error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo editar la compra: ${message}` };
  }

  revalidatePath("/compras");
  revalidatePath("/");
  return { ok: true };
}

export async function setPurchasePaid(purchaseId: string, paid: boolean) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  try {
    await connectDB();
    if (paid) {
      await Purchase.findByIdAndUpdate(purchaseId, { paid: true, paidDate: new Date() });
    } else {
      await Purchase.findByIdAndUpdate(purchaseId, { paid: false, $unset: { paidDate: "" } });
    }
  } catch (err) {
    console.error("setPurchasePaid error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo cambiar el estado de pago: ${message}` };
  }

  revalidatePath("/compras");
  revalidatePath("/");
  return { ok: true };
}

export async function setPurchaseReceiptStatus(purchaseId: string, status: PurchaseReceiptStatus) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  if (!PURCHASE_RECEIPT_STATUSES.includes(status)) {
    return { ok: false, error: "Estado de recepción inválido." };
  }

  try {
    await connectDB();
    await Purchase.findByIdAndUpdate(purchaseId, { receiptStatus: status });
  } catch (err) {
    console.error("setPurchaseReceiptStatus error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo cambiar el estado de recepción: ${message}` };
  }

  revalidatePath("/compras");
  revalidatePath("/");
  return { ok: true };
}

export async function deletePurchase(purchaseId: string) {
  const session = await getSession();
  if (!session?.user) {
    return { ok: false, error: "No autenticado." };
  }

  try {
    await connectDB();
    await Purchase.findByIdAndDelete(purchaseId);
  } catch (err) {
    console.error("deletePurchase error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `No se pudo borrar la compra: ${message}` };
  }

  revalidatePath("/compras");
  revalidatePath("/");
  return { ok: true };
}