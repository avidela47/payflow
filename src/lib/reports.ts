import { connectDB } from "@/lib/db";
import { PayrollEntry } from "@/models/PayrollEntry";
import { FixedCostEntry } from "@/models/FixedCost";
import { Sale } from "@/models/Sale";
import { Purchase, type PurchaseReceiptStatus } from "@/models/Purchase";
import { Check, type CheckStatus, type CheckType, type CheckDirection } from "@/models/Check";
import { Viatico } from "@/models/Viatico";
import { Presupuesto } from "@/models/Presupuesto";
import { Despacho } from "@/models/Despacho";
import { Recibo } from "@/models/Recibo";
import { OrdenTrabajo } from "@/models/OrdenTrabajo";
import { Proyecto } from "@/models/Proyecto";
import { Produccion } from "@/models/Produccion";
import { Reparacion } from "@/models/Reparacion";
import { Componente } from "@/models/Componente";
import { Luminaria } from "@/models/Luminaria";
import { MovimientoComponente } from "@/models/MovimientoComponente";
import { formatPeriod } from "@/lib/utils";
import type { PresupuestoEstado } from "@/lib/presupuesto-estados";
import type { DespachoEstado } from "@/lib/despacho-estados";
import type { OrdenTrabajoEstado } from "@/lib/orden-trabajo-estados";
import type { ProyectoEstado } from "@/lib/proyecto-estados";
import type { ReparacionEstado } from "@/lib/reparacion-estados";
import type { LuminariaOrigen } from "@/lib/luminaria-origen";
import type { MovimientoComponenteTipo } from "@/lib/movimiento-componente-tipos";
// Import "silencioso": PayrollEntry.employee referencia el modelo
// "Employee" por nombre, pero acá nunca importamos ese archivo aparte
// (solo usamos el doc ya populado). Si nada más en el bundle de esta
// página importó @/models/Employee, Mongoose no tiene el schema
// registrado y populate("employee") explota con MissingSchemaError. Este
// import fuerza el registro aunque no usemos el símbolo directamente.
import "@/models/Employee";
// Mismo motivo, para Sale.client → "Client". También cubre clientId en
// Presupuesto/Despacho/Recibo/OrdenTrabajo/Reparacion (ninguno se
// populatea acá — todos guardan razonSocial como snapshot propio — pero
// Mongoose igual necesita el schema "Client" registrado en el bundle).
import "@/models/Client";
// Mismo motivo, para Purchase.provider → "Provider".
import "@/models/Provider";

// Mismo criterio que ya usan sueldos/costos-fijos: el período se guarda
// siempre como el día 1 del mes, construido en hora local — así evitamos
// que cambie de día por husos horarios.
export function periodStringToDate(periodISO: string): Date {
  const [year, month] = periodISO.split("-").map(Number);
  return new Date(year, month - 1, 1);
}

export function currentPeriodString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// Lista de "YYYY-MM" entre dos períodos, inclusive. Si vienen invertidos
// los reordena solo. Tope de 60 meses como salvavidas ante un rango mal
// tipeado.
export function periodRange(fromISO: string, toISO: string): string[] {
  let from = fromISO;
  let to = toISO;
  if (from > to) {
    [from, to] = [to, from];
  }

  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);

  const months: string[] = [];
  let y = fy;
  let m = fm;
  while (y < ty || (y === ty && m <= tm)) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (months.length > 60) break;
  }
  return months;
}

// ---------- Reporte de Sueldos ----------

export type PayrollReportRow = {
  employeeId: string;
  employeeName: string;
  monotributo: number;
  registrado: number;
  informal: number;
  informalLabel: "Informal" | "Viáticos";
  total: number;
};

export type PayrollReportResult = {
  periodISO: string;
  periodLabel: string;
  rows: PayrollReportRow[];
  totals: { monotributo: number; registrado: number; informal: number; total: number };
};

export async function getPayrollReport(periodISO: string): Promise<PayrollReportResult> {
  await connectDB();
  const period = periodStringToDate(periodISO);

  const entries = await PayrollEntry.find({ period }).populate("employee").lean();

  const rowsByEmployee = new Map<string, PayrollReportRow>();

  for (const entry of entries) {
    const employeeDoc =
      entry.employee && typeof entry.employee === "object" && "nombre" in entry.employee
        ? (entry.employee as unknown as {
            _id: { toString(): string };
            nombre: string;
            apellido: string;
            category: "MONOTRIBUTISTA" | "EMPLEADO";
            paymentType?: "FIJO" | "POR_HORA";
          })
        : null;

    // Igual que en sueldos/page.tsx: si el empleado fue borrado, Mongoose
    // deja `entry.employee` en null (no el id crudo) — usamos el id de la
    // propia liquidación como clave para no crashear.
    const employeeId = employeeDoc
      ? employeeDoc._id.toString()
      : `huerfano-${entry._id.toString()}`;
    const employeeName = employeeDoc
      ? `${employeeDoc.apellido}, ${employeeDoc.nombre}`
      : "Empleado eliminado";
    const isMonotributista = employeeDoc?.category === "MONOTRIBUTISTA";
    const isPorHora = employeeDoc?.paymentType === "POR_HORA";

    const row: PayrollReportRow =
      rowsByEmployee.get(employeeId) ?? {
        employeeId,
        employeeName,
        monotributo: 0,
        registrado: 0,
        informal: 0,
        informalLabel: isMonotributista || isPorHora ? "Viáticos" : "Informal",
        total: 0,
      };

    if (entry.modality === "REGISTRADO") {
      if (isMonotributista) {
        row.monotributo += entry.amount;
      } else {
        row.registrado += entry.amount;
      }
    } else {
      row.informal += entry.amount;
    }
    row.total = row.monotributo + row.registrado + row.informal;

    rowsByEmployee.set(employeeId, row);
  }

  const rows = Array.from(rowsByEmployee.values()).sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName, "es")
  );

  const totals = rows.reduce(
    (acc, row) => ({
      monotributo: acc.monotributo + row.monotributo,
      registrado: acc.registrado + row.registrado,
      informal: acc.informal + row.informal,
      total: acc.total + row.total,
    }),
    { monotributo: 0, registrado: 0, informal: 0, total: 0 }
  );

  return { periodISO, periodLabel: formatPeriod(period), rows, totals };
}

// ---------- Reporte de Costos Fijos / Gastos ----------

export type FixedCostSummaryRow = {
  categoryId: string;
  categoryName: string;
  // Monto a MOSTRAR en cada período (incluye débito automático, para que
  // el importe siempre salga en la tabla).
  amountsByPeriod: Record<string, number>;
  // true cuando el monto de ese período es (o incluye) débito automático
  // — se usa para mostrar el tilde al lado y no se suma en total/ni abajo.
  debitoByPeriod: Record<string, boolean>;
  // Total de la fila: NO incluye los montos marcados como débito automático.
  total: number;
};

export type FixedCostDetailRow = {
  id: string;
  categoryName: string;
  periodISO: string;
  periodLabel: string;
  amount: number;
  currency: "ARS" | "USD";
  usdAmount?: number;
  paymentMode?: string;
  dueDate?: Date;
  notes?: string;
  paid: boolean;
  // Si es true, esta fila SIGUE apareciendo en el detalle cronológico
  // pero quedó afuera del resumen por categoría, de summaryTotalsByPeriod,
  // de grandTotal y de totalPesos/totalDolares — se descuenta solo de la
  // cuenta, no corresponde sumarlo como un pago pendiente/hecho.
  debitoAutomatico: boolean;
  // USD "sin conversión": no tiene equivalente en pesos (amount=0 a
  // propósito), por eso tampoco entra al Resumen por categoría — pero sí
  // suma a "Cargado en dólares" y aparece acá en el detalle.
  noConversion: boolean;
};

export type FixedCostReportResult = {
  fromISO: string;
  toISO: string;
  months: string[];
  summary: FixedCostSummaryRow[];
  summaryTotalsByPeriod: Record<string, number>;
  grandTotal: number;
  // División pedida aparte del total en pesos "mezclado" (grandTotal, que
  // incluye el equivalente en pesos de los costos en USD convertidos):
  // totalPesos es solo lo cargado directamente en pesos, totalDolares es
  // solo lo cargado en dólares (monto en USD crudo, sin convertir),
  // INCLUYENDO los costos "sin conversión" (noConversion) — esos no entran
  // al Resumen por categoría (no tienen equivalente en pesos) pero sí
  // aparecen en el detalle y suman acá en dólares.
  totalPesos: number;
  totalDolares: number;
  detail: FixedCostDetailRow[];
};

export async function getFixedCostReport(
  fromISO: string,
  toISO: string
): Promise<FixedCostReportResult> {
  await connectDB();
  const months = periodRange(fromISO, toISO);
  const fromDate = periodStringToDate(months[0] ?? fromISO);
  const toDate = periodStringToDate(months[months.length - 1] ?? toISO);

  const entries = await FixedCostEntry.find({ period: { $gte: fromDate, $lte: toDate } })
    .populate("category")
    .sort({ period: 1, createdAt: 1 })
    .lean();

  const summaryByCategory = new Map<string, FixedCostSummaryRow>();
  const summaryTotalsByPeriod: Record<string, number> = {};
  for (const m of months) summaryTotalsByPeriod[m] = 0;
  let grandTotal = 0;
  let totalPesos = 0;
  let totalDolares = 0;
  const detail: FixedCostDetailRow[] = [];

  for (const entry of entries) {
    const categoryDoc =
      entry.category && typeof entry.category === "object" && "name" in entry.category
        ? (entry.category as unknown as { _id: { toString(): string }; name: string })
        : null;
    // Borrar una categoría en uso está bloqueado en costos-fijos/actions.ts,
    // así que esto no debería pasar — pero si alguna vez pasa (ej. borrado
    // manual en Atlas), mejor un id de respaldo que un crash por null.
    const categoryId = categoryDoc
      ? categoryDoc._id.toString()
      : `huerfano-${entry._id.toString()}`;
    const categoryName = categoryDoc?.name ?? "Categoría eliminada";

    const periodDate = entry.period as Date;
    const periodISO = `${periodDate.getFullYear()}-${String(periodDate.getMonth() + 1).padStart(
      2,
      "0"
    )}`;
    const currency = entry.currency ?? "ARS";
    const isDebito = entry.debitoAutomatico ?? false;
    const isNoConversion = entry.noConversion ?? false;

    // La fila de detalle se agrega siempre — débito automático, sin
    // conversión, lo que sea — así no desaparece ningún gasto cargado.
    detail.push({
      id: entry._id.toString(),
      categoryName,
      periodISO,
      periodLabel: formatPeriod(periodDate),
      amount: entry.amount,
      currency,
      usdAmount: entry.usdAmount,
      paymentMode: entry.paymentMode,
      dueDate: entry.dueDate,
      notes: entry.notes,
      paid: entry.paid,
      debitoAutomatico: isDebito,
      noConversion: isNoConversion,
    });

    // Un costo en USD "sin conversión" es un gasto en dólares puros, a
    // propósito sin equivalente en pesos (amount=0) — por eso NO entra al
    // Resumen por categoría (ahí se vería como una fila en $0, que parece
    // un error) ni suma a los totales en pesos. Pero SÍ es plata en
    // dólares real y tiene que sumar a "Cargado en dólares" — antes se
    // salteaba el entry entero acá arriba y el USD quedaba fantasma, sin
    // aparecer en ningún lado del reporte.
    if (isNoConversion) {
      if (currency === "USD") {
        totalDolares += entry.usdAmount ?? 0;
      }
      continue;
    }

    // La categoría tiene que aparecer en "Resumen por categoría" siempre
    // que tenga algún movimiento en el rango, sea débito automático o no
    // — por eso la fila se busca/crea ACÁ, antes del "if (isDebito)".
    const row =
      summaryByCategory.get(categoryId) ??
      ({
        categoryId,
        categoryName,
        amountsByPeriod: {},
        debitoByPeriod: {},
        total: 0,
      } as FixedCostSummaryRow);
    summaryByCategory.set(categoryId, row);

    // El importe SIEMPRE se muestra en la celda del período, sea débito
    // automático o no. Lo que cambia con débito automático es que no entra
    // en ningún total (row.total, summaryTotalsByPeriod, grandTotal,
    // totalPesos/totalDolares) y queda marcado para mostrar el tilde.
    row.amountsByPeriod[periodISO] = (row.amountsByPeriod[periodISO] ?? 0) + entry.amount;
    if (isDebito) {
      row.debitoByPeriod[periodISO] = true;
      continue;
    }

    row.total += entry.amount;

    summaryTotalsByPeriod[periodISO] = (summaryTotalsByPeriod[periodISO] ?? 0) + entry.amount;
    grandTotal += entry.amount;

    if (currency === "USD") {
      totalDolares += entry.usdAmount ?? 0;
    } else {
      totalPesos += entry.amount;
    }
  }

  const summary = Array.from(summaryByCategory.values()).sort((a, b) =>
    a.categoryName.localeCompare(b.categoryName, "es")
  );

  return {
    fromISO: months[0] ?? fromISO,
    toISO: months[months.length - 1] ?? toISO,
    months,
    summary,
    summaryTotalsByPeriod,
    grandTotal,
    totalPesos,
    totalDolares,
    detail,
  };
}

// ---------- Reporte de Ventas ----------

// A diferencia de Sueldos/Costos Fijos, Sale no tiene un campo `period`
// fijo al día 1 del mes: cada venta tiene su propia `saleDate` real. Por
// eso el filtro por mes acá es un rango [from, to) sobre esa fecha, no una
// igualdad exacta.
//
// El estado cobrado/pendiente que se muestra es SIEMPRE el actual (en
// vivo), no una foto congelada al cierre del mes: si una venta de este
// período se cobra más adelante (ej. un cheque que se hace efectivo el
// mes que viene), `collected`/`collectedDate` se actualizan en el momento
// en Ventas y este reporte, si se vuelve a abrir después, ya la va a
// mostrar como cobrada. El reporte no intenta "cerrar" el mes.
export type SalesPaymentMethodRow = {
  method: string;
  count: number;
  amount: number;
};

// Desglose por canal. Oficina y Mercado Libre usan el mismo mecanismo:
// montos fijos en pesos (copiados de la factura/liquidación real) que se
// restan del bruto — no porcentajes.
export type SalesChannelMLSummary = {
  count: number;
  grossAmount: number;
  totalCommission: number;
  totalShipping: number;
  totalTaxes: number;
  netAmount: number;
};

export type SalesChannelOficinaSummary = {
  count: number;
  grossAmount: number;
  totalProfit: number;
  totalIibb: number;
  totalIva: number;
  totalOther: number;
  netCostAmount: number;
};

export type SalesChannelBreakdown = {
  mercadoLibre: SalesChannelMLSummary;
  oficina: SalesChannelOficinaSummary;
};

export type SalesReportDetailRow = {
  id: string;
  clientName: string;
  saleDateISO: string;
  paymentMethod?: string;
  expectedCollectionDateISO?: string;
  amount: number;
  collected: boolean;
  collectedDateISO?: string;
  remitoNumber?: string;
  invoiceNumber?: string;
  purchaseOrderNumber?: string;
  channel: "OFICINA" | "MERCADO_LIBRE";
  // Detalle de lo vendido (2026-12-04). Precios sin IVA en la moneda de la venta.
  currency: "ARS" | "USD";
  usdAmount?: number;
  ivaPorcentaje?: number;
  items: { codigo: string; descripcion: string; cantidad: number; precioUnitario: number }[];
};

// Cobros que caen en el mes pero son de ventas de meses anteriores
// (2026-12-14, pedido de Ariel: ej. Mercado Libre vende hoy y cobra el mes
// que viene). Criterio elegido por Ariel: la venta está Cobrada, su fecha
// de venta es anterior al mes y su FECHA DE COBRO ESPERADA cae en el mes.
// No se usa `collectedDate` porque es el día en que se tocó el botón
// (las ventas viejas cargadas tarde tendrían el mes equivocado).
export type SalesPriorCollectionRow = {
  id: string;
  clientName: string;
  channel: "OFICINA" | "MERCADO_LIBRE";
  saleDateISO: string;
  expectedCollectionDateISO: string;
  paymentMethod?: string;
  amount: number;
  invoiceNumber?: string;
};

export type SalesReportResult = {
  periodISO: string;
  periodLabel: string;
  totalCount: number;
  totalAmount: number;
  collectedCount: number;
  collectedAmount: number;
  pendingCount: number;
  pendingAmount: number;
  byPaymentMethod: SalesPaymentMethodRow[];
  channelBreakdown: SalesChannelBreakdown;
  detail: SalesReportDetailRow[];
  priorCollections: SalesPriorCollectionRow[];
  priorCollectedAmount: number;
  // Cobradas del mes + cobros de meses anteriores que caen en este mes.
  totalCollectedInMonth: number;
};

export async function getSalesReport(periodISO: string): Promise<SalesReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const sales = await Sale.find({ saleDate: { $gte: from, $lt: to } })
    .populate("client")
    .sort({ saleDate: 1 })
    .lean();

  let totalAmount = 0;
  let collectedCount = 0;
  let collectedAmount = 0;
  let pendingCount = 0;
  let pendingAmount = 0;
  const methodMap = new Map<string, SalesPaymentMethodRow>();
  const detail: SalesReportDetailRow[] = [];

  let mlCount = 0;
  let mlGross = 0;
  let mlCommissionTotal = 0;
  let mlShippingTotal = 0;
  let mlTaxesTotal = 0;

  let oficinaCount = 0;
  let oficinaGross = 0;
  let oficinaProfitTotal = 0;
  let oficinaIibbTotal = 0;
  let oficinaIvaTotal = 0;
  let oficinaOtherTotal = 0;

  for (const sale of sales) {
    // Mismo caso que en ventas/page.tsx: si el cliente fue borrado,
    // Mongoose deja `sale.client` en null (no el id crudo).
    const clientDoc =
      sale.client && typeof sale.client === "object" && "nombre" in sale.client
        ? (sale.client as unknown as { nombre: string })
        : null;
    const clientName = clientDoc?.nombre ?? "Cliente eliminado";

    totalAmount += sale.amount;
    if (sale.collected) {
      collectedCount += 1;
      collectedAmount += sale.amount;
    } else {
      pendingCount += 1;
      pendingAmount += sale.amount;
    }

    const methodKey = sale.paymentMethod || "Sin especificar";
    const methodRow = methodMap.get(methodKey) ?? { method: methodKey, count: 0, amount: 0 };
    methodRow.count += 1;
    methodRow.amount += sale.amount;
    methodMap.set(methodKey, methodRow);

    // Ventas cargadas antes de este cambio no tienen `channel` en la base
    // — Mongoose aplica el default del schema ("OFICINA") al leerlas.
    const channel = sale.channel ?? "OFICINA";

    if (channel === "MERCADO_LIBRE") {
      mlCount += 1;
      mlGross += sale.amount;
      mlCommissionTotal += sale.mlCommission ?? 0;
      mlShippingTotal += sale.mlShipping ?? 0;
      mlTaxesTotal += sale.mlTaxes ?? 0;
    } else {
      oficinaCount += 1;
      oficinaGross += sale.amount;
      oficinaProfitTotal += sale.profitAmount ?? 0;
      oficinaIibbTotal += sale.iibbAmount ?? 0;
      oficinaIvaTotal += sale.ivaAmount ?? 0;
      oficinaOtherTotal += sale.otherAmount ?? 0;
    }

    detail.push({
      id: sale._id.toString(),
      clientName,
      saleDateISO: sale.saleDate.toISOString().slice(0, 10),
      paymentMethod: sale.paymentMethod,
      expectedCollectionDateISO: sale.expectedCollectionDate
        ? sale.expectedCollectionDate.toISOString().slice(0, 10)
        : undefined,
      amount: sale.amount,
      collected: sale.collected,
      collectedDateISO: sale.collectedDate
        ? sale.collectedDate.toISOString().slice(0, 10)
        : undefined,
      remitoNumber: sale.remitoNumber,
      invoiceNumber: sale.invoiceNumber,
      purchaseOrderNumber: sale.purchaseOrderNumber,
      channel,
      currency: sale.currency ?? "ARS",
      usdAmount: sale.usdAmount,
      ivaPorcentaje: sale.ivaPorcentaje,
      items: (sale.items ?? []).map((it) => ({
        codigo: it.codigo,
        descripcion: it.descripcion,
        cantidad: it.cantidad,
        precioUnitario: it.precioUnitario,
      })),
    });
  }

  const byPaymentMethod = Array.from(methodMap.values()).sort((a, b) => b.amount - a.amount);

  const priorSales = await Sale.find({
    saleDate: { $lt: from },
    collected: true,
    expectedCollectionDate: { $gte: from, $lt: to },
  })
    .populate("client")
    .sort({ expectedCollectionDate: 1, saleDate: 1 })
    .lean();

  let priorCollectedAmount = 0;
  const priorCollections: SalesPriorCollectionRow[] = priorSales.map((sale) => {
    const clientDoc =
      sale.client && typeof sale.client === "object" && "nombre" in sale.client
        ? (sale.client as unknown as { nombre: string })
        : null;
    priorCollectedAmount += sale.amount;
    return {
      id: sale._id.toString(),
      clientName: clientDoc?.nombre ?? "Cliente eliminado",
      channel: sale.channel ?? "OFICINA",
      saleDateISO: sale.saleDate.toISOString().slice(0, 10),
      expectedCollectionDateISO: sale.expectedCollectionDate!.toISOString().slice(0, 10),
      paymentMethod: sale.paymentMethod,
      amount: sale.amount,
      invoiceNumber: sale.invoiceNumber,
    };
  });

  const channelBreakdown: SalesChannelBreakdown = {
    mercadoLibre: {
      count: mlCount,
      grossAmount: mlGross,
      totalCommission: mlCommissionTotal,
      totalShipping: mlShippingTotal,
      totalTaxes: mlTaxesTotal,
      netAmount: mlGross - mlCommissionTotal - mlShippingTotal - mlTaxesTotal,
    },
    oficina: {
      count: oficinaCount,
      grossAmount: oficinaGross,
      totalProfit: oficinaProfitTotal,
      totalIibb: oficinaIibbTotal,
      totalIva: oficinaIvaTotal,
      totalOther: oficinaOtherTotal,
      netCostAmount:
        oficinaGross - oficinaProfitTotal - oficinaIibbTotal - oficinaIvaTotal - oficinaOtherTotal,
    },
  };

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    totalCount: sales.length,
    totalAmount,
    collectedCount,
    collectedAmount,
    pendingCount,
    pendingAmount,
    byPaymentMethod,
    channelBreakdown,
    detail,
    priorCollections,
    priorCollectedAmount,
    totalCollectedInMonth: collectedAmount + priorCollectedAmount,
  };
}

// ---------- Reporte de Compras ----------

// Mismo criterio que Ventas: Purchase tampoco tiene un campo `period` fijo
// al día 1 del mes, así que el filtro por mes es un rango [from, to) sobre
// `purchaseDate`. El estado de pago mostrado es siempre el actual (en
// vivo), no una foto congelada al cierre del mes — misma filosofía que
// Ventas, ver comentario más arriba.
//
// A diferencia de Ventas, acá hay una dimensión extra: el estado de
// recepción (en curso / recibida parcial / recibida total), independiente
// del estado de pago — se desglosa aparte en `byReceiptStatus`.
export type PurchasesPaymentMethodRow = {
  method: string;
  count: number;
  amount: number;
};

export type PurchasesReceiptStatusRow = {
  status: PurchaseReceiptStatus;
  count: number;
  amount: number;
};

export type PurchasesReportDetailRow = {
  id: string;
  providerName: string;
  purchaseDateISO: string;
  paymentMethod?: string;
  amount: number;
  paid: boolean;
  paidDateISO?: string;
  receiptStatus: PurchaseReceiptStatus;
  invoiceNumber?: string;
};

export type PurchasesReportResult = {
  periodISO: string;
  periodLabel: string;
  totalCount: number;
  totalAmount: number;
  paidCount: number;
  paidAmount: number;
  pendingCount: number;
  pendingAmount: number;
  byPaymentMethod: PurchasesPaymentMethodRow[];
  byReceiptStatus: PurchasesReceiptStatusRow[];
  detail: PurchasesReportDetailRow[];
};

export async function getPurchasesReport(periodISO: string): Promise<PurchasesReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const purchases = await Purchase.find({ purchaseDate: { $gte: from, $lt: to } })
    .populate("provider")
    .sort({ purchaseDate: 1 })
    .lean();

  let totalAmount = 0;
  let paidCount = 0;
  let paidAmount = 0;
  let pendingCount = 0;
  let pendingAmount = 0;
  const methodMap = new Map<string, PurchasesPaymentMethodRow>();
  const receiptMap = new Map<PurchaseReceiptStatus, PurchasesReceiptStatusRow>();
  const detail: PurchasesReportDetailRow[] = [];

  for (const purchase of purchases) {
    // Mismo caso que en compras/page.tsx: si el proveedor fue borrado,
    // Mongoose deja `purchase.provider` en null (no el id crudo).
    const providerDoc =
      purchase.provider && typeof purchase.provider === "object" && "nombre" in purchase.provider
        ? (purchase.provider as unknown as { nombre: string })
        : null;
    const providerName = providerDoc?.nombre ?? "Proveedor eliminado";

    totalAmount += purchase.amount;
    if (purchase.paid) {
      paidCount += 1;
      paidAmount += purchase.amount;
    } else {
      pendingCount += 1;
      pendingAmount += purchase.amount;
    }

    const methodKey = purchase.paymentMethod || "Sin especificar";
    const methodRow = methodMap.get(methodKey) ?? { method: methodKey, count: 0, amount: 0 };
    methodRow.count += 1;
    methodRow.amount += purchase.amount;
    methodMap.set(methodKey, methodRow);

    const receiptRow = receiptMap.get(purchase.receiptStatus) ?? {
      status: purchase.receiptStatus,
      count: 0,
      amount: 0,
    };
    receiptRow.count += 1;
    receiptRow.amount += purchase.amount;
    receiptMap.set(purchase.receiptStatus, receiptRow);

    detail.push({
      id: purchase._id.toString(),
      providerName,
      purchaseDateISO: purchase.purchaseDate.toISOString().slice(0, 10),
      paymentMethod: purchase.paymentMethod,
      amount: purchase.amount,
      paid: purchase.paid,
      paidDateISO: purchase.paidDate ? purchase.paidDate.toISOString().slice(0, 10) : undefined,
      receiptStatus: purchase.receiptStatus,
      invoiceNumber: purchase.invoiceNumber,
    });
  }

  const byPaymentMethod = Array.from(methodMap.values()).sort((a, b) => b.amount - a.amount);
  const byReceiptStatus = Array.from(receiptMap.values()).sort((a, b) => b.amount - a.amount);

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    totalCount: purchases.length,
    totalAmount,
    paidCount,
    paidAmount,
    pendingCount,
    pendingAmount,
    byPaymentMethod,
    byReceiptStatus,
    detail,
  };
}

// ---------- Reporte de Cheques ----------

// Igual que Ventas/Compras: el filtro por mes es un rango [from, to) sobre
// `paymentDate` (la fecha de pago/vencimiento del cheque, la misma que se
// usa para las alertas en Cheques y en el Dashboard) — no hay un campo
// `period` fijo al día 1 del mes acá.
export type ChecksStatusRow = {
  status: CheckStatus;
  count: number;
  amount: number;
};

export type ChecksTypeRow = {
  type: CheckType;
  count: number;
  amount: number;
};

export type ChecksDirectionRow = {
  direction: CheckDirection;
  count: number;
  amount: number;
};

export type ChecksReportDetailRow = {
  id: string;
  direction: CheckDirection;
  issuerName: string;
  type: CheckType;
  checkNumber: string;
  paymentDateISO: string;
  amount: number;
  status: CheckStatus;
};

export type ChecksReportResult = {
  periodISO: string;
  periodLabel: string;
  totalCount: number;
  totalAmount: number;
  byStatus: ChecksStatusRow[];
  byType: ChecksTypeRow[];
  // Nuevo: `issuerName` es el mismo campo de datos tanto para RECIBIDO
  // (ahí sí es el librador/emisor real) como para EMITIDO (ahí guarda el
  // beneficiario — ITELSA es quien emite). Mezclarlos en un solo total
  // también mezclaba "plata que entra" con "plata que sale" bajo un
  // mismo número — separado acá para que el reporte distinga de verdad
  // entre emisor y beneficiario, no solo en el detalle.
  byDirection: ChecksDirectionRow[];
  detail: ChecksReportDetailRow[];
};

export async function getCheckReport(periodISO: string): Promise<ChecksReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const checks = await Check.find({ paymentDate: { $gte: from, $lt: to } })
    .sort({ paymentDate: 1 })
    .lean();

  let totalAmount = 0;
  const statusMap = new Map<CheckStatus, ChecksStatusRow>();
  const typeMap = new Map<CheckType, ChecksTypeRow>();
  const directionMap = new Map<CheckDirection, ChecksDirectionRow>();
  const detail: ChecksReportDetailRow[] = [];

  for (const check of checks) {
    totalAmount += check.amount;

    const statusRow = statusMap.get(check.status) ?? { status: check.status, count: 0, amount: 0 };
    statusRow.count += 1;
    statusRow.amount += check.amount;
    statusMap.set(check.status, statusRow);

    const typeRow = typeMap.get(check.type) ?? { type: check.type, count: 0, amount: 0 };
    typeRow.count += 1;
    typeRow.amount += check.amount;
    typeMap.set(check.type, typeRow);

    const directionRow = directionMap.get(check.direction) ?? {
      direction: check.direction,
      count: 0,
      amount: 0,
    };
    directionRow.count += 1;
    directionRow.amount += check.amount;
    directionMap.set(check.direction, directionRow);

    detail.push({
      id: check._id.toString(),
      direction: check.direction,
      issuerName: check.issuerName,
      type: check.type,
      checkNumber: check.checkNumber,
      paymentDateISO: check.paymentDate.toISOString().slice(0, 10),
      amount: check.amount,
      status: check.status,
    });
  }

  const byStatus = Array.from(statusMap.values()).sort((a, b) => b.amount - a.amount);
  const byType = Array.from(typeMap.values()).sort((a, b) => b.amount - a.amount);
  const byDirection = Array.from(directionMap.values()).sort((a, b) => b.amount - a.amount);

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    totalCount: checks.length,
    totalAmount,
    byStatus,
    byType,
    byDirection,
    detail,
  };
}
// ---------- Reporte de Viáticos ----------

export type ViaticosCategoryRow = {
  categoria: string;
  amount: number;
};

// Discriminado por forma de pago de los gastos individuales de cada
// viaje: honorarios de empleados (Transferencia/Efectivo) + materiales y
// extras (Tarjeta/Efectivo/Débito). Los gastos sin forma de pago cargada
// caen en "Sin especificar".
export type ViaticosPaymentModeRow = {
  paymentMode: string;
  amount: number;
};

function paymentModeLabel(mode?: string): string {
  switch (mode) {
    case "TARJETA":
      return "Tarjeta";
    case "EFECTIVO":
      return "Efectivo";
    case "DEBITO":
      return "Débito";
    case "TRANSFERENCIA":
      return "Transferencia";
    default:
      return "Sin especificar";
  }
}

export type ViaticosReportDetailRow = {
  id: string;
  nombre: string;
  fechaInicioISO: string;
  fechaFinISO: string;
  paidBy?: string;
  totalAmount: number;
  excedente: number;
};

// Detalle completo por viaje — una sección por cada cosa que se carga en
// el modal (empleados, tope diario, hospedaje, combustible, extras,
// materiales, seguro), para que el reporte no se quede solo en totales
// por categoría.
export type ViaticosReportPagoDetail = { monto: number; fechaISO: string };
export type ViaticosReportEmpleadoDetail = {
  employeeName: string;
  honorarioType: string;
  monto: number;
  dias?: number;
  montoTotal: number;
  paymentMode?: string;
  pagos: ViaticosReportPagoDetail[];
  saldo: number;
};
export type ViaticosReportTopeGastoDetail = { descripcion: string; monto: number; paymentMode?: string };
export type ViaticosReportTopeDetail = {
  employeeName: string;
  monto: number;
  gastos: ViaticosReportTopeGastoDetail[];
  saldo: number;
};
export type ViaticosReportExtraDetail = { descripcion: string; monto: number; paymentMode?: string };
export type ViaticosReportMaterialDetail = {
  descripcion: string;
  cantidad?: number;
  monto: number;
  paymentMode?: string;
};
export type ViaticosReportViajeDetail = {
  id: string;
  nombre: string;
  fechaInicioISO: string;
  fechaFinISO: string;
  paidBy?: string;
  totalAmount: number;
  excedente: number;
  empleados: ViaticosReportEmpleadoDetail[];
  topesDiarios: ViaticosReportTopeDetail[];
  hospedaje?: {
    lugar?: string;
    checkInISO?: string;
    checkOutISO?: string;
    costoPorDia?: number;
    cantidadDias?: number;
    paidBy?: string;
    total: number;
  };
  combustible?: { monto?: number; paidBy?: string };
  extras: ViaticosReportExtraDetail[];
  materiales: ViaticosReportMaterialDetail[];
  seguro?: { compania?: string; cobertura?: string; cantidadDias?: number; costo?: number };
  notes?: string;
};

export type ViaticosReportResult = {
  periodISO: string;
  periodLabel: string;
  totalCount: number;
  totalAmount: number;
  totalExcedente: number;
  byCategory: ViaticosCategoryRow[];
  byPaymentMode: ViaticosPaymentModeRow[];
  detail: ViaticosReportDetailRow[];
  viajes: ViaticosReportViajeDetail[];
};

function toISODateOpt(date?: Date): string | undefined {
  return date ? date.toISOString().slice(0, 10) : undefined;
}

// Mismo cálculo de total que usa viaticos-client.tsx (calcularTotal): suma
// de honorarios de empleados (TRABAJO: monto fijo; DIA: monto x días) +
// hospedaje + combustible + extras + materiales + seguro. Se duplica acá
// (server-side, para el reporte) en vez de importarlo del client
// component porque ese archivo es "use client".
function calcularTotalViatico(v: {
  empleados: { honorarioType: "TRABAJO" | "DIA"; monto: number; dias?: number }[];
  hospedaje?: { costoPorDia?: number; cantidadDias?: number };
  combustible?: { monto?: number };
  extras: { monto: number }[];
  materiales: { monto: number }[];
  seguro?: { costo?: number };
}) {
  const empleadosTotal = v.empleados.reduce(
    (sum, e) => sum + (e.honorarioType === "DIA" ? e.monto * (e.dias ?? 1) : e.monto),
    0
  );
  const hospedajeTotal = (v.hospedaje?.costoPorDia ?? 0) * (v.hospedaje?.cantidadDias ?? 0);
  const combustibleTotal = v.combustible?.monto ?? 0;
  const extrasTotal = v.extras.reduce((sum, x) => sum + x.monto, 0);
  const materialesTotal = v.materiales.reduce((sum, x) => sum + x.monto, 0);
  const seguroTotal = v.seguro?.costo ?? 0;
  return {
    total:
      empleadosTotal + hospedajeTotal + combustibleTotal + extrasTotal + materialesTotal + seguroTotal,
    empleadosTotal,
    hospedajeTotal,
    combustibleTotal,
    extrasTotal,
    materialesTotal,
    seguroTotal,
  };
}

export async function getViaticosReport(periodISO: string): Promise<ViaticosReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const viaticos = await Viatico.find({ fechaInicio: { $gte: from, $lt: to } })
    .populate(["empleados.employee", "topesDiarios.employee"])
    .sort({ fechaInicio: 1 })
    .lean();

  let totalAmount = 0;
  let totalExcedente = 0;
  let honorarios = 0;
  let hospedaje = 0;
  let combustible = 0;
  let extras = 0;
  let materiales = 0;
  let seguro = 0;
  const detail: ViaticosReportDetailRow[] = [];
  const viajes: ViaticosReportViajeDetail[] = [];
  const paymentModeTotals = new Map<string, number>();

  for (const v of viaticos) {
    const calc = calcularTotalViatico(v);
    totalAmount += calc.total;
    totalExcedente += v.excedente ?? 0;
    honorarios += calc.empleadosTotal;
    hospedaje += calc.hospedajeTotal;
    combustible += calc.combustibleTotal;
    extras += calc.extrasTotal;
    materiales += calc.materialesTotal;
    seguro += calc.seguroTotal;

    // Discriminado por forma de pago: honorarios de empleados + materiales
    // + extras.
    for (const e of v.empleados ?? []) {
      const amount = e.honorarioType === "DIA" ? e.monto * (e.dias ?? 1) : e.monto;
      const label = paymentModeLabel(e.paymentMode);
      paymentModeTotals.set(label, (paymentModeTotals.get(label) ?? 0) + amount);
    }
    for (const m of v.materiales ?? []) {
      const label = paymentModeLabel(m.paymentMode);
      paymentModeTotals.set(label, (paymentModeTotals.get(label) ?? 0) + m.monto);
    }
    for (const x of v.extras ?? []) {
      const label = paymentModeLabel(x.paymentMode);
      paymentModeTotals.set(label, (paymentModeTotals.get(label) ?? 0) + x.monto);
    }

    const fechaInicioISO = v.fechaInicio.toISOString().slice(0, 10);
    const fechaFinISO = v.fechaFin.toISOString().slice(0, 10);

    detail.push({
      id: v._id.toString(),
      nombre: v.nombre,
      fechaInicioISO,
      fechaFinISO,
      paidBy: v.paidBy,
      totalAmount: calc.total,
      excedente: v.excedente ?? 0,
    });

    // Mismo patrón que page.tsx: si el empleado referenciado fue borrado,
    // `populate` deja el campo en null.
    const resolveEmployeeName = (employee: unknown): string => {
      const doc =
        employee && typeof employee === "object" && "_id" in employee
          ? (employee as unknown as { nombre: string; apellido: string })
          : null;
      return doc ? `${doc.nombre} ${doc.apellido}` : "Empleado eliminado";
    };

    viajes.push({
      id: v._id.toString(),
      nombre: v.nombre,
      fechaInicioISO,
      fechaFinISO,
      paidBy: v.paidBy,
      totalAmount: calc.total,
      excedente: v.excedente ?? 0,
      empleados: (v.empleados ?? []).map((e) => {
        const montoTotal = e.honorarioType === "DIA" ? e.monto * (e.dias ?? 1) : e.monto;
        const pagado = (e.pagos ?? []).reduce((sum, p) => sum + p.monto, 0);
        return {
          employeeName: resolveEmployeeName(e.employee),
          honorarioType: e.honorarioType,
          monto: e.monto,
          dias: e.dias,
          montoTotal,
          paymentMode: paymentModeLabel(e.paymentMode),
          pagos: (e.pagos ?? []).map((p) => ({ monto: p.monto, fechaISO: p.fecha.toISOString().slice(0, 10) })),
          saldo: montoTotal - pagado,
        };
      }),
      topesDiarios: (v.topesDiarios ?? []).map((t) => {
        const gastado = (t.gastos ?? []).reduce((sum, g) => sum + g.monto, 0);
        return {
          employeeName: resolveEmployeeName(t.employee),
          monto: t.monto,
          gastos: (t.gastos ?? []).map((g) => ({
            descripcion: g.descripcion,
            monto: g.monto,
            paymentMode: paymentModeLabel(g.paymentMode),
          })),
          saldo: t.monto - gastado,
        };
      }),
      hospedaje: v.hospedaje
        ? {
            lugar: v.hospedaje.lugar,
            checkInISO: toISODateOpt(v.hospedaje.checkIn),
            checkOutISO: toISODateOpt(v.hospedaje.checkOut),
            costoPorDia: v.hospedaje.costoPorDia,
            cantidadDias: v.hospedaje.cantidadDias,
            paidBy: v.hospedaje.paidBy,
            total: calc.hospedajeTotal,
          }
        : undefined,
      combustible: v.combustible ? { monto: v.combustible.monto, paidBy: v.combustible.paidBy } : undefined,
      extras: (v.extras ?? []).map((x) => ({
        descripcion: x.descripcion,
        monto: x.monto,
        paymentMode: paymentModeLabel(x.paymentMode),
      })),
      materiales: (v.materiales ?? []).map((m) => ({
        descripcion: m.descripcion,
        cantidad: m.cantidad,
        monto: m.monto,
        paymentMode: paymentModeLabel(m.paymentMode),
      })),
      seguro: v.seguro
        ? {
            compania: v.seguro.compania,
            cobertura: v.seguro.cobertura,
            cantidadDias: v.seguro.cantidadDias,
            costo: v.seguro.costo,
          }
        : undefined,
      notes: v.notes,
    });
  }

  const byCategory: ViaticosCategoryRow[] = [
    { categoria: "Honorarios de empleados", amount: honorarios },
    { categoria: "Hospedaje", amount: hospedaje },
    { categoria: "Combustible (EdenRed)", amount: combustible },
    { categoria: "Extras", amount: extras },
    { categoria: "Materiales", amount: materiales },
    { categoria: "Seguro", amount: seguro },
  ].filter((row) => row.amount > 0);

  const byPaymentMode: ViaticosPaymentModeRow[] = Array.from(paymentModeTotals.entries())
    .map(([paymentMode, amount]) => ({ paymentMode, amount }))
    .sort((a, b) => b.amount - a.amount);

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    totalCount: viaticos.length,
    totalAmount,
    totalExcedente,
    byCategory,
    byPaymentMode,
    detail,
    viajes,
  };
}

// ---------- Reporte de Comercial Planta ----------

// Cubre los 3 módulos de "Comercial Planta" que todavía no tenían reporte
// propio (Presupuesto/Despacho/Recibo — Remito queda afuera a propósito:
// no mueve plata ni stock, es pura papelería de entrega, ver planificacion/
// fusion-gestion-luminarias.md). Igual filosofía que Ventas/Compras: el
// filtro por mes es sobre `fecha` de cada colección, y los montos en U$D
// (moneda real de Presupuesto/Despacho/Recibo, a diferencia de Ventas/
// Compras/Cheques que son en pesos) se muestran tal cual están guardados,
// sin convertir.
export type ComercialPlantaPresupuestoEstadoRow = {
  estado: PresupuestoEstado;
  count: number;
  totalUsd: number;
};

export type ComercialPlantaDespachoEstadoRow = {
  estado: DespachoEstado;
  count: number;
};

export type ComercialPlantaDetailRow = {
  id: string;
  tipo: "Presupuesto" | "Despacho" | "Recibo";
  numero: string;
  razonSocial: string;
  fechaISO: string;
  estado: string;
  montoUsd?: number;
};

export type ComercialPlantaReportResult = {
  periodISO: string;
  periodLabel: string;
  presupuestos: {
    totalCount: number;
    totalUsd: number;
    byEstado: ComercialPlantaPresupuestoEstadoRow[];
  };
  despachos: {
    totalCount: number;
    montoUsd: number;
    byEstado: ComercialPlantaDespachoEstadoRow[];
  };
  recibos: {
    totalCount: number;
    totalUsd: number;
    totalCobradoUsd: number;
    totalPendienteUsd: number;
  };
  detail: ComercialPlantaDetailRow[];
};

export async function getComercialPlantaReport(
  periodISO: string
): Promise<ComercialPlantaReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
  const rango = { fecha: { $gte: from, $lt: to } };

  const [presupuestos, despachos, recibos] = await Promise.all([
    Presupuesto.find(rango).sort({ fecha: 1 }).lean(),
    Despacho.find(rango).sort({ fecha: 1 }).lean(),
    Recibo.find(rango).sort({ fecha: 1 }).lean(),
  ]);

  const presupuestoEstadoMap = new Map<PresupuestoEstado, ComercialPlantaPresupuestoEstadoRow>();
  let presupuestosTotalUsd = 0;
  const despachoEstadoMap = new Map<DespachoEstado, ComercialPlantaDespachoEstadoRow>();
  let despachosMontoUsd = 0;
  let recibosTotalUsd = 0;
  let recibosCobradoUsd = 0;
  let recibosPendienteUsd = 0;
  const detail: ComercialPlantaDetailRow[] = [];

  for (const p of presupuestos) {
    presupuestosTotalUsd += p.total;
    const row = presupuestoEstadoMap.get(p.estado) ?? { estado: p.estado, count: 0, totalUsd: 0 };
    row.count += 1;
    row.totalUsd += p.total;
    presupuestoEstadoMap.set(p.estado, row);
    detail.push({
      id: p._id.toString(),
      tipo: "Presupuesto",
      numero: p.numero,
      razonSocial: p.razonSocial,
      fechaISO: p.fecha.toISOString().slice(0, 10),
      estado: p.estado,
      montoUsd: p.total,
    });
  }

  for (const d of despachos) {
    // Mismo criterio que Despacho/page.tsx: los ítems "fuera de catálogo"
    // (reparaciones) suelen no tener precioUnitario cargado — se suman
    // igual, simplemente aportan 0 si no lo tienen.
    const montoDespacho = d.items.reduce(
      (acc, item) => acc + item.cantidad * (item.precioUnitario ?? 0),
      0
    );
    despachosMontoUsd += montoDespacho;
    const row = despachoEstadoMap.get(d.estado) ?? { estado: d.estado, count: 0 };
    row.count += 1;
    despachoEstadoMap.set(d.estado, row);
    detail.push({
      id: d._id.toString(),
      tipo: "Despacho",
      numero: d.numero,
      razonSocial: d.razonSocial,
      fechaISO: d.fecha.toISOString().slice(0, 10),
      estado: d.estado,
      montoUsd: montoDespacho || undefined,
    });
  }

  for (const r of recibos) {
    recibosTotalUsd += r.totalUsd;
    recibosCobradoUsd += r.totalPagadoUsd;
    recibosPendienteUsd += r.saldoUsd;
    detail.push({
      id: r._id.toString(),
      tipo: "Recibo",
      numero: r.numero,
      razonSocial: r.razonSocial,
      fechaISO: r.fecha.toISOString().slice(0, 10),
      estado: r.estado,
      montoUsd: r.totalUsd,
    });
  }

  detail.sort((a, b) => a.fechaISO.localeCompare(b.fechaISO));

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    presupuestos: {
      totalCount: presupuestos.length,
      totalUsd: presupuestosTotalUsd,
      byEstado: Array.from(presupuestoEstadoMap.values()),
    },
    despachos: {
      totalCount: despachos.length,
      montoUsd: despachosMontoUsd,
      byEstado: Array.from(despachoEstadoMap.values()),
    },
    recibos: {
      totalCount: recibos.length,
      totalUsd: recibosTotalUsd,
      totalCobradoUsd: recibosCobradoUsd,
      totalPendienteUsd: recibosPendienteUsd,
    },
    detail,
  };
}

// ---------- Reporte de Producción ----------

// Cubre Órdenes de Trabajo, Proyectos de fábrica y Fabricar — los 3
// módulos de "Producción" (ver planificacion/fusion-gestion-luminarias.md).
// A diferencia de Comercial Planta, acá hay dos fechas relevantes por
// colección (creación vs. ejecución/listo), así que "creadas en el
// período" y "ejecutadas/listas en el período" son dos consultas
// separadas — una OT creada en octubre pero ejecutada en noviembre cuenta
// en ambos reportes de su mes correspondiente, no se fuerza a uno solo.
export type ProduccionOTEstadoRow = {
  estado: OrdenTrabajoEstado;
  count: number;
};

export type ProduccionProyectoEstadoRow = {
  estado: ProyectoEstado;
  count: number;
};

export type ProduccionComponenteConsumidoRow = {
  codigoComponente: string;
  descripcionComponente: string;
  cantidad: number;
};

export type ProduccionDetailRow = {
  id: string;
  tipo: "Orden de Trabajo" | "Proyecto" | "Fabricación";
  numero: string;
  descripcion: string;
  fechaISO: string;
  estado?: string;
  cantidad?: number;
};

export type ProduccionReportResult = {
  periodISO: string;
  periodLabel: string;
  ordenesTrabajo: {
    creadasCount: number;
    ejecutadasCount: number;
    byEstado: ProduccionOTEstadoRow[];
  };
  proyectos: {
    creadosCount: number;
    listosCount: number;
    byEstado: ProduccionProyectoEstadoRow[];
  };
  fabricacion: {
    totalTandas: number;
    totalCantidadFabricada: number;
    componentesConsumidos: ProduccionComponenteConsumidoRow[];
  };
  detail: ProduccionDetailRow[];
};

export async function getProduccionReport(periodISO: string): Promise<ProduccionReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const [
    otsCreadas,
    otsEjecutadas,
    proyectosCreados,
    proyectosListos,
    producciones,
  ] = await Promise.all([
    OrdenTrabajo.find({ fecha: { $gte: from, $lt: to } }).sort({ fecha: 1 }).lean(),
    OrdenTrabajo.find({ ejecutada: true, fechaEjecucion: { $gte: from, $lt: to } })
      .sort({ fechaEjecucion: 1 })
      .lean(),
    Proyecto.find({ createdAt: { $gte: from, $lt: to } }).sort({ createdAt: 1 }).lean(),
    Proyecto.find({ estado: "LISTO", fechaListo: { $gte: from, $lt: to } })
      .sort({ fechaListo: 1 })
      .lean(),
    Produccion.find({ createdAt: { $gte: from, $lt: to } }).sort({ createdAt: 1 }).lean(),
  ]);

  const otEstadoMap = new Map<OrdenTrabajoEstado, ProduccionOTEstadoRow>();
  for (const ot of otsCreadas) {
    const row = otEstadoMap.get(ot.estado) ?? { estado: ot.estado, count: 0 };
    row.count += 1;
    otEstadoMap.set(ot.estado, row);
  }

  const proyectoEstadoMap = new Map<ProyectoEstado, ProduccionProyectoEstadoRow>();
  for (const pr of proyectosCreados) {
    const row = proyectoEstadoMap.get(pr.estado) ?? { estado: pr.estado, count: 0 };
    row.count += 1;
    proyectoEstadoMap.set(pr.estado, row);
  }

  let totalCantidadFabricada = 0;
  const componenteMap = new Map<string, ProduccionComponenteConsumidoRow>();
  for (const prod of producciones) {
    totalCantidadFabricada += prod.cantidad;
    for (const c of prod.componentesDescontados) {
      const row = componenteMap.get(c.codigoComponente) ?? {
        codigoComponente: c.codigoComponente,
        descripcionComponente: c.descripcionComponente,
        cantidad: 0,
      };
      row.cantidad += c.cantidad;
      componenteMap.set(c.codigoComponente, row);
    }
  }
  const componentesConsumidos = Array.from(componenteMap.values()).sort(
    (a, b) => b.cantidad - a.cantidad
  );

  const detail: ProduccionDetailRow[] = [];
  for (const ot of otsCreadas) {
    detail.push({
      id: ot._id.toString(),
      tipo: "Orden de Trabajo",
      numero: ot.numero,
      descripcion: ot.razonSocial,
      fechaISO: ot.fecha.toISOString().slice(0, 10),
      estado: ot.estado,
    });
  }
  for (const pr of proyectosCreados) {
    detail.push({
      id: pr._id.toString(),
      tipo: "Proyecto",
      numero: pr.numero,
      descripcion: pr.nombre || pr.cliente,
      fechaISO: pr.createdAt.toISOString().slice(0, 10),
      estado: pr.estado,
    });
  }
  for (const prod of producciones) {
    detail.push({
      id: prod._id.toString(),
      tipo: "Fabricación",
      numero: prod.numero,
      descripcion: prod.nombreLuminaria,
      fechaISO: prod.createdAt.toISOString().slice(0, 10),
      cantidad: prod.cantidad,
    });
  }
  detail.sort((a, b) => a.fechaISO.localeCompare(b.fechaISO));

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    ordenesTrabajo: {
      creadasCount: otsCreadas.length,
      ejecutadasCount: otsEjecutadas.length,
      byEstado: Array.from(otEstadoMap.values()),
    },
    proyectos: {
      creadosCount: proyectosCreados.length,
      listosCount: proyectosListos.length,
      byEstado: Array.from(proyectoEstadoMap.values()),
    },
    fabricacion: {
      totalTandas: producciones.length,
      totalCantidadFabricada,
      componentesConsumidos,
    },
    detail,
  };
}

// ---------- Reporte de Reparaciones ----------

export type ReparacionesEstadoRow = {
  estado: ReparacionEstado;
  count: number;
};

export type ReparacionesComponenteRow = {
  codigoComponente: string;
  descripcionComponente: string;
  cantidad: number;
};

export type ReparacionesDetailRow = {
  id: string;
  numero: string;
  razonSocial: string;
  fechaISO: string;
  estado: ReparacionEstado;
  tomadoPor?: string;
  fechaEjecucionISO?: string;
};

export type ReparacionesReportResult = {
  periodISO: string;
  periodLabel: string;
  creadasCount: number;
  ejecutadasCount: number;
  byEstado: ReparacionesEstadoRow[];
  componentesDescontados: ReparacionesComponenteRow[];
  detail: ReparacionesDetailRow[];
};

export async function getReparacionesReport(periodISO: string): Promise<ReparacionesReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const [creadas, ejecutadas] = await Promise.all([
    Reparacion.find({ fecha: { $gte: from, $lt: to } }).sort({ fecha: 1 }).lean(),
    Reparacion.find({ ejecutada: true, fechaEjecucion: { $gte: from, $lt: to } })
      .sort({ fechaEjecucion: 1 })
      .lean(),
  ]);

  const estadoMap = new Map<ReparacionEstado, ReparacionesEstadoRow>();
  const detail: ReparacionesDetailRow[] = [];
  for (const rep of creadas) {
    const row = estadoMap.get(rep.estado) ?? { estado: rep.estado, count: 0 };
    row.count += 1;
    estadoMap.set(rep.estado, row);
    detail.push({
      id: rep._id.toString(),
      numero: rep.numero,
      razonSocial: rep.razonSocial,
      fechaISO: rep.fecha.toISOString().slice(0, 10),
      estado: rep.estado,
      tomadoPor: rep.tomadoPor || undefined,
      fechaEjecucionISO: rep.fechaEjecucion
        ? rep.fechaEjecucion.toISOString().slice(0, 10)
        : undefined,
    });
  }

  const componenteMap = new Map<string, ReparacionesComponenteRow>();
  for (const rep of ejecutadas) {
    for (const c of rep.componentesDescontados) {
      const row = componenteMap.get(c.codigoComponente) ?? {
        codigoComponente: c.codigoComponente,
        descripcionComponente: c.descripcionComponente,
        cantidad: 0,
      };
      row.cantidad += c.cantidad;
      componenteMap.set(c.codigoComponente, row);
    }
  }
  const componentesDescontados = Array.from(componenteMap.values()).sort(
    (a, b) => b.cantidad - a.cantidad
  );

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    creadasCount: creadas.length,
    ejecutadasCount: ejecutadas.length,
    byEstado: Array.from(estadoMap.values()),
    componentesDescontados,
    detail,
  };
}

// ---------- Reporte de Stock ----------

// A diferencia de los demás reportes, esta no es una foto congelada del
// mes: el catálogo (cantidad de ítems, stock actual, valorización, bajo
// mínimo) es siempre el estado EN VIVO — igual filosofía que el estado de
// pago en Ventas/Compras ("se muestra el actual, no uno congelado al
// cierre del período"). Lo único que de verdad se filtra por `periodISO`
// es el detalle de Movimientos de Componentes del mes (lo único que tiene
// una fecha real de "cuándo pasó"). El selector de período de la página
// solo afecta esa tabla.
export type StockComponenteBajoRow = {
  id: string;
  codigo: string;
  descripcion: string;
  stockActual: number;
  stockMinimo: number;
  valorizacionUsd: number;
};

export type StockLuminariaBajoRow = {
  id: string;
  codigo: string;
  descripcion: string;
  origen: LuminariaOrigen;
  stockActual: number;
  stockMinimo: number;
  valorizacionUsd: number;
};

export type StockMovimientoRow = {
  id: string;
  fechaISO: string;
  codigoComponente: string;
  descripcionComponente: string;
  tipo: MovimientoComponenteTipo;
  cantidad: number;
  stockResultante: number;
  referencia?: string;
};

export type StockReportResult = {
  periodISO: string;
  periodLabel: string;
  componentes: {
    totalCount: number;
    valorizacionTotalUsd: number;
    bajoMinimo: StockComponenteBajoRow[];
  };
  luminarias: {
    totalCount: number;
    valorizacionTotalUsd: number;
    bajoMinimo: StockLuminariaBajoRow[];
  };
  movimientos: StockMovimientoRow[];
};

export async function getStockReport(periodISO: string): Promise<StockReportResult> {
  await connectDB();
  const from = periodStringToDate(periodISO);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);

  const [componentes, luminarias, movimientos] = await Promise.all([
    Componente.find({}).sort({ codigo: 1 }).lean(),
    Luminaria.find({}).sort({ codigo: 1 }).lean(),
    MovimientoComponente.find({ createdAt: { $gte: from, $lt: to } })
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  let componentesValorizacion = 0;
  const componentesBajoMinimo: StockComponenteBajoRow[] = [];
  for (const c of componentes) {
    componentesValorizacion += c.stockActual * c.precio;
    if (c.stockActual <= c.stockMinimo) {
      componentesBajoMinimo.push({
        id: c._id.toString(),
        codigo: c.codigo,
        descripcion: c.descripcion,
        stockActual: c.stockActual,
        stockMinimo: c.stockMinimo,
        valorizacionUsd: c.stockActual * c.precio,
      });
    }
  }

  let luminariasValorizacion = 0;
  const luminariasBajoMinimo: StockLuminariaBajoRow[] = [];
  for (const l of luminarias) {
    luminariasValorizacion += l.stockActual * l.precio;
    if (l.stockActual <= l.stockMinimo) {
      luminariasBajoMinimo.push({
        id: l._id.toString(),
        codigo: l.codigo,
        descripcion: l.descripcion,
        origen: l.origen,
        stockActual: l.stockActual,
        stockMinimo: l.stockMinimo,
        valorizacionUsd: l.stockActual * l.precio,
      });
    }
  }

  const movimientosRows: StockMovimientoRow[] = movimientos.map((m) => ({
    id: m._id.toString(),
    fechaISO: m.createdAt.toISOString().slice(0, 10),
    codigoComponente: m.codigoComponente,
    descripcionComponente: m.descripcionComponente,
    tipo: m.tipo,
    cantidad: m.cantidad,
    stockResultante: m.stockResultante,
    referencia: m.referencia || undefined,
  }));

  return {
    periodISO,
    periodLabel: formatPeriod(from),
    componentes: {
      totalCount: componentes.length,
      valorizacionTotalUsd: componentesValorizacion,
      bajoMinimo: componentesBajoMinimo,
    },
    luminarias: {
      totalCount: luminarias.length,
      valorizacionTotalUsd: luminariasValorizacion,
      bajoMinimo: luminariasBajoMinimo,
    },
    movimientos: movimientosRows,
  };
}