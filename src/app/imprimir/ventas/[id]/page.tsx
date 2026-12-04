import { notFound } from "next/navigation";
import mongoose from "mongoose";
import { requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Sale } from "@/models/Sale";
import { Client } from "@/models/Client";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";
import { round2, subtotalItems } from "@/lib/venta-items";

// Comprobante interno de una venta, para imprimir / guardar como PDF
// (2026-12-04, pedido de Ariel). Encabezado ITELSA + cliente + datos de la
// venta + detalle de ítems con subtotal, IVA y total. No es una factura.

function fmt(n: number, currency: "ARS" | "USD") {
  const s = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return currency === "USD" ? `U$D ${s}` : `$ ${s}`;
}

function fmtFecha(d?: Date) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(d);
}

function fmtCant(n: number) {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n);
}

export default async function ImprimirVentaPage({ params }: { params: { id: string } }) {
  await requireModuleAccess("ventas");
  if (!mongoose.isValidObjectId(params.id)) notFound();
  await connectDB();

  const sale = await Sale.findById(params.id).lean();
  if (!sale) notFound();
  const client = await Client.findById(sale.client).lean();

  const currency = sale.currency ?? "ARS";
  const items = sale.items ?? [];
  const totalMoneda = currency === "USD" ? sale.usdAmount ?? 0 : sale.amount;
  const subtotal = items.length > 0 ? sale.subtotal ?? subtotalItems(items) : undefined;
  const ivaPct = sale.ivaPorcentaje;
  const iva = subtotal != null ? round2(totalMoneda - subtotal) : undefined;
  const canal = sale.channel === "MERCADO_LIBRE" ? "Mercado Libre" : "Oficina";

  // Desglose en pesos, igual que en la pantalla de Ventas: del total se
  // restan los montos del canal para llegar al neto (ML) o costo neto (Oficina).
  const esML = sale.channel === "MERCADO_LIBRE";
  const descuentos: [string, number | undefined][] = esML
    ? [
        ["Comisión Mercado Libre", sale.mlCommission],
        ["Envío", sale.mlShipping],
        ["Impuestos", sale.mlTaxes],
      ]
    : [
        ["Ganancia", sale.profitAmount],
        ["IIBB", sale.iibbAmount],
        [`IVA${sale.ivaPorcentaje != null ? ` ${String(sale.ivaPorcentaje).replace(".", ",")}%` : ""}`, sale.ivaAmount],
        ["Otros", sale.otherAmount],
      ];
  const hayDesglose = descuentos.some(([, v]) => (v ?? 0) > 0);
  const neto = round2(sale.amount - descuentos.reduce((sum, [, v]) => sum + (v ?? 0), 0));

  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

  const datos: [string, string][] = [
    ["Fecha de venta", fmtFecha(sale.saleDate)],
    ["Forma de pago", sale.paymentMethod || "—"],
    ["Cobro esperado", fmtFecha(sale.expectedCollectionDate)],
    ["Canal", canal],
    ["N° de remito", sale.remitoNumber || "—"],
    ["N° de factura", sale.invoiceNumber || "—"],
    ["N° de orden de compra", sale.purchaseOrderNumber || "—"],
    ["Estado", sale.collected ? `Cobrada${sale.collectedDate ? ` el ${fmtFecha(sale.collectedDate)}` : ""}` : "Pendiente de cobro"],
  ];

  return (
    <div className="mx-auto max-w-4xl bg-white p-8 text-black print:max-w-none print:p-0">
      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton />
      </div>

      <header className="flex items-start justify-between border-b-2 border-primary pb-4">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={COMPANY.logoUrl} alt={COMPANY.name} className="h-16 w-auto object-contain" />
          <div>
            <p className="text-sm font-semibold">{COMPANY.name}</p>
            <p className="text-xs text-gray-600">{COMPANY.address}</p>
            <p className="text-xs text-gray-600">Tel: {COMPANY.phone}</p>
            <p className="text-xs text-gray-600">
              CUIT: {COMPANY.cuit} · {COMPANY.taxStatus}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold">DETALLE DE VENTA</p>
          {sale.invoiceNumber && <p className="text-sm text-gray-700">Factura {sale.invoiceNumber}</p>}
          <p className="text-xs text-gray-500">Emitido: {emittedAt}</p>
        </div>
      </header>

      <section className="mt-5 grid grid-cols-2 gap-6 text-sm">
        <div className="rounded border border-gray-300 p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Cliente</p>
          <p className="font-semibold">{client?.razonSocial || client?.nombre || "Cliente eliminado"}</p>
          {client?.razonSocial && client.razonSocial !== client.nombre && (
            <p className="text-gray-700">{client.nombre}</p>
          )}
          {client?.cuit && <p className="text-gray-700">CUIT: {client.cuit}</p>}
          {client?.condicionIva && <p className="text-gray-700">IVA: {client.condicionIva}</p>}
          {(client?.direccion || client?.localidad) && (
            <p className="text-gray-700">
              {[client?.direccion, client?.localidad, client?.provincia].filter(Boolean).join(", ")}
            </p>
          )}
        </div>
        <div className="rounded border border-gray-300 p-3">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Datos de la venta</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            {datos.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-gray-500">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {items.length > 0 ? (
        <table className="mt-6 w-full text-xs">
          <thead>
            <tr className="bg-gray-900 text-left text-white">
              <th className="p-2">Código</th>
              <th className="p-2">Descripción</th>
              <th className="p-2 text-right">Cantidad</th>
              <th className="p-2 text-right">Precio unit. (sin IVA)</th>
              <th className="p-2 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} className="break-inside-avoid border-b border-gray-200 align-top">
                <td className="whitespace-nowrap p-2 font-medium">{it.codigo || "—"}</td>
                <td className="p-2">{it.descripcion}</td>
                <td className="p-2 text-right">{fmtCant(it.cantidad)}</td>
                <td className="whitespace-nowrap p-2 text-right">{fmt(it.precioUnitario, currency)}</td>
                <td className="whitespace-nowrap p-2 text-right">{fmt(round2(it.cantidad * it.precioUnitario), currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-6 rounded border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">
          Esta venta se cargó sin detalle de ítems.
        </p>
      )}

      <section className="mt-4 flex justify-end">
        <table className="w-72 text-sm">
          <tbody>
            {subtotal != null && (
              <>
                <tr>
                  <td className="py-1 text-gray-600">Subtotal sin IVA</td>
                  <td className="py-1 text-right">{fmt(subtotal, currency)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-gray-600">
                    IVA{ivaPct != null ? ` ${String(ivaPct).replace(".", ",")}%` : ""}
                  </td>
                  <td className="py-1 text-right">{fmt(iva ?? 0, currency)}</td>
                </tr>
              </>
            )}
            <tr className="border-t-2 border-gray-900">
              <td className="py-1.5 font-bold">Total</td>
              <td className="py-1.5 text-right font-bold">{fmt(totalMoneda, currency)}</td>
            </tr>
            {currency === "USD" && sale.exchangeRate && (
              <tr>
                <td className="py-1 text-xs text-gray-600">Cotización {fmt(sale.exchangeRate, "ARS")}</td>
                <td className="py-1 text-right text-xs text-gray-600">{fmt(sale.amount, "ARS")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {hayDesglose && (
        <section className="mt-6 flex justify-end">
          <div className="w-96 break-inside-avoid rounded border border-gray-300 p-3 text-sm">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
              Desglose {esML ? "Mercado Libre" : "Oficina"} (en pesos)
            </p>
            <table className="w-full">
              <tbody>
                <tr>
                  <td className="py-0.5 text-gray-600">Total de la venta</td>
                  <td className="py-0.5 text-right">{fmt(sale.amount, "ARS")}</td>
                </tr>
                {descuentos.map(([k, v]) => (
                  <tr key={k}>
                    <td className="py-0.5 text-gray-600">− {k}</td>
                    <td className="py-0.5 text-right">{(v ?? 0) > 0 ? `− ${fmt(v ?? 0, "ARS")}` : "—"}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-gray-900">
                  <td className="py-1 font-bold">{esML ? "Precio neto real" : "Costo neto"}</td>
                  <td className="py-1 text-right font-bold">{fmt(neto, "ARS")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {sale.notes && (
        <section className="mt-6 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Notas</p>
          <p className="whitespace-pre-wrap">{sale.notes}</p>
        </section>
      )}

      <p className="mt-10 text-center text-[10px] text-gray-400">Documento interno, no válido como factura.</p>
    </div>
  );
}
