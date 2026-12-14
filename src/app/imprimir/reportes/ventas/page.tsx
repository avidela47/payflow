import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { getSalesReport, currentPeriodString, type SalesReportDetailRow } from "@/lib/reports";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";

// Igual que /imprimir/reportes/sueldos y /gastos: fuera de (dashboard),
// sin sidebar, pensada para Ctrl+P → Guardar como PDF.
// 2026-12-04: rediseño para que entre en A4 (tablas compactas, comprobantes
// apilados) y detalle de lo vendido debajo de cada venta + resumen de
// productos del mes.

type Moneda = "ARS" | "USD";

function fmt(n: number, currency: Moneda = "ARS") {
  const s = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return currency === "USD" ? `U$D ${s}` : `$ ${s}`;
}

function fmtCant(n: number) {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(n);
}

// "2026-12-04" → "04/12/26"
function fmtFecha(iso?: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function channelLabel(channel: "OFICINA" | "MERCADO_LIBRE"): string {
  return channel === "MERCADO_LIBRE" ? "Mercado Libre" : "Oficina";
}

// Mercado Libre: el precio cargado ya incluye IVA. Oficina: sin IVA.
function ivaLabel(channel: "OFICINA" | "MERCADO_LIBRE"): string {
  return channel === "MERCADO_LIBRE" ? "c/IVA" : "s/IVA";
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

type ProductoMes = { codigo: string; descripcion: string; currency: Moneda; cantidad: number; total: number; ventas: number };

function productosDelMes(detail: SalesReportDetailRow[]): ProductoMes[] {
  const map = new Map<string, ProductoMes>();
  for (const sale of detail) {
    for (const it of sale.items) {
      const clave = `${(it.codigo || it.descripcion).toUpperCase()}|${sale.currency}`;
      const prev = map.get(clave) ?? {
        codigo: it.codigo,
        descripcion: it.descripcion,
        currency: sale.currency,
        cantidad: 0,
        total: 0,
        ventas: 0,
      };
      prev.cantidad += it.cantidad;
      prev.total += it.cantidad * it.precioUnitario;
      prev.ventas += 1;
      map.set(clave, prev);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => a.currency.localeCompare(b.currency) || (a.codigo || a.descripcion).localeCompare(b.codigo || b.descripcion),
  );
}

const th = "px-2 py-1.5 font-semibold";
const td = "px-2 py-1";

export default async function ImprimirReporteVentasPage({
  searchParams,
}: {
  searchParams: { period?: string; estado?: string };
}) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("reportes");

  const periodISO = searchParams.period || currentPeriodString();
  const report = await getSalesReport(periodISO);
  // 2026-12-11: mismo filtro que el desplegable del reporte en pantalla.
  const estado = searchParams.estado === "pendientes" || searchParams.estado === "cobrados" ? searchParams.estado : "todos";
  const estadoLabel = estado === "pendientes" ? "Solo pendientes" : estado === "cobrados" ? "Solo cobradas" : null;
  const detalle = report.detail.filter((e) =>
    estado === "todos" ? true : estado === "cobrados" ? e.collected : !e.collected,
  );
  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

  const ml = report.channelBreakdown.mercadoLibre;
  const of = report.channelBreakdown.oficina;
  // 2026-12-10: un cuadro de productos por canal (Oficina s/IVA, ML c/IVA)
  // para no sumar montos con y sin IVA en un mismo total.
  const bloquesProductos = (["OFICINA", "MERCADO_LIBRE"] as const)
    .map((channel) => {
      const productos = productosDelMes(detalle.filter((e) => e.channel === channel));
      const totales = productos.reduce<Record<Moneda, number>>(
        (acc, p) => ({ ...acc, [p.currency]: acc[p.currency] + p.total }),
        { ARS: 0, USD: 0 },
      );
      return { channel, productos, totales };
    })
    .filter((b) => b.productos.length > 0);

  const canales: { titulo: string; filas: [string, number, boolean?][] }[] = [];
  if (ml.count > 0) {
    canales.push({
      titulo: `Mercado Libre (${ml.count})`,
      filas: [
        ["Bruto", ml.grossAmount],
        ["− Comisión ML", ml.totalCommission],
        ["− Envío", ml.totalShipping],
        ["− Impuestos", ml.totalTaxes],
        ["Precio neto real", ml.netAmount, true],
      ],
    });
  }
  if (of.count > 0) {
    canales.push({
      titulo: `Oficina (${of.count})`,
      filas: [
        ["Bruto", of.grossAmount],
        ["− Ganancia", of.totalProfit],
        ["− IIBB", of.totalIibb],
        ["− IVA", of.totalIva],
        ["− Otros", of.totalOther],
        ["Costo neto", of.netCostAmount, true],
      ],
    });
  }

  return (
    <div className="mx-auto max-w-4xl bg-white p-8 text-black print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 12mm; } @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton />
      </div>

      <header className="flex items-start justify-between border-b-2 border-primary pb-3">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={COMPANY.logoUrl} alt={COMPANY.name} className="h-14 w-auto object-contain" />
          <div className="text-[11px] leading-tight text-gray-600">
            <p>{COMPANY.address}</p>
            <p>Tel: {COMPANY.phone}</p>
            <p>
              CUIT: {COMPANY.cuit} · {COMPANY.taxStatus}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold leading-tight">REPORTE DE VENTAS</p>
          <p className="text-sm capitalize text-gray-700">{report.periodLabel}</p>
          {estadoLabel && <p className="text-[11px] font-semibold text-gray-700">{estadoLabel}</p>}
          <p className="text-[11px] text-gray-500">Emitido: {emittedAt}</p>
        </div>
      </header>

      {/* Resumen: tres tarjetas */}
      <section className="mt-4 grid grid-cols-3 gap-3 text-sm">
        {[
          ["Total de ventas", report.totalAmount, report.totalCount],
          ["Cobradas", report.collectedAmount, report.collectedCount],
          ["Falta por cobrar", report.pendingAmount, report.pendingCount],
        ].map(([k, monto, cant]) => (
          <div key={k as string} className="rounded border border-gray-300 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">{k}</p>
            <p className="whitespace-nowrap text-base font-bold tabular-nums">{fmt(monto as number)}</p>
            <p className="text-[11px] text-gray-500">
              {cant} {cant === 1 ? "venta" : "ventas"}
            </p>
          </div>
        ))}
      </section>

      {/* 2026-12-14: cobros de ventas de meses anteriores con cobro esperado en este mes */}
      {report.priorCollections.length > 0 && (
        <section className="mt-3 flex items-center justify-between rounded border border-gray-300 px-3 py-2 text-sm">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Cobros de meses anteriores</p>
            <p className="whitespace-nowrap text-base font-bold tabular-nums">+ {fmt(report.priorCollectedAmount)}</p>
            <p className="text-[11px] text-gray-500">
              {report.priorCollections.length} {report.priorCollections.length === 1 ? "venta" : "ventas"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Total cobrado en el mes</p>
            <p className="whitespace-nowrap text-lg font-bold tabular-nums">{fmt(report.totalCollectedInMonth)}</p>
            <p className="text-[11px] text-gray-500">Cobradas del mes + meses anteriores</p>
          </div>
        </section>
      )}

      {/* Formas de pago + canales, lado a lado */}
      <section className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3 print:grid-cols-3">
        <div className="break-inside-avoid">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">Formas de pago</p>
          <table className="w-full">
            <tbody>
              {report.byPaymentMethod.map((row) => (
                <tr key={row.method} className="border-b border-gray-200">
                  <td className={td}>
                    {row.method} <span className="text-gray-500">({row.count})</span>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{fmt(row.amount)}</td>
                </tr>
              ))}
              {report.byPaymentMethod.length === 0 && (
                <tr>
                  <td className={`${td} text-gray-500`}>Sin ventas en el mes.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {canales.map((c) => (
          <div key={c.titulo} className="break-inside-avoid">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">{c.titulo}</p>
            <table className="w-full">
              <tbody>
                {c.filas.map(([k, v, total]) => (
                  <tr key={k} className={total ? "border-t-2 border-gray-900 font-bold" : "border-b border-gray-200"}>
                    <td className={total ? td : `${td} text-gray-600`}>{k}</td>
                    <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{fmt(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      {report.priorCollections.length > 0 && estado !== "pendientes" && (
        <section className="mt-5 break-inside-avoid">
          <p className="mb-1 text-sm font-semibold">Cobros de ventas de meses anteriores</p>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-900 text-left text-white">
                <th className={th}>Vendida</th>
                <th className={th}>Cobro</th>
                <th className={th}>Cliente</th>
                <th className={th}>Pago</th>
                <th className={th}>Factura</th>
                <th className={`${th} text-right`}>Monto</th>
              </tr>
            </thead>
            <tbody>
              {report.priorCollections.map((e) => (
                <tr key={e.id} className="border-b border-gray-200">
                  <td className={`${td} whitespace-nowrap`}>{fmtFecha(e.saleDateISO)}</td>
                  <td className={`${td} whitespace-nowrap`}>{fmtFecha(e.expectedCollectionDateISO)}</td>
                  <td className={td}>
                    <p className="font-medium">{e.clientName}</p>
                    <p className="text-[10px] text-gray-500">{channelLabel(e.channel)}</p>
                  </td>
                  <td className={td}>{e.paymentMethod ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap`}>{e.invoiceNumber ?? "—"}</td>
                  <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{fmt(e.amount)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-gray-900 font-bold">
                <td colSpan={5} className={`${td} text-right`}>
                  Total cobros de meses anteriores
                </td>
                <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{fmt(report.priorCollectedAmount)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {/* Detalle cronológico */}
      <section className="mt-5">
        <p className="mb-1 text-sm font-semibold">
          Detalle cronológico
          {estadoLabel && (
            <span className="font-normal text-gray-500">
              {" "}
              — {estadoLabel} ({detalle.length} de {report.detail.length})
            </span>
          )}
        </p>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-900 text-left text-white">
              <th className={th}>Fecha</th>
              <th className={th}>Cliente</th>
              <th className={th}>Pago</th>
              <th className={th}>Comprobantes</th>
              <th className={`${th} text-right`}>Monto</th>
              <th className={th}>Estado</th>
            </tr>
          </thead>
          {detalle.map((e) => {
            const comprobantes = [
              e.remitoNumber && `Rto ${e.remitoNumber}`,
              e.invoiceNumber && `Fact ${e.invoiceNumber}`,
              e.purchaseOrderNumber && `OC ${e.purchaseOrderNumber}`,
            ].filter(Boolean) as string[];
            const subtotal = round2(e.items.reduce((s, it) => s + it.cantidad * it.precioUnitario, 0));
            return (
              <tbody key={e.id} className="break-inside-avoid border-b border-gray-300">
                <tr className="align-top">
                  <td className={`${td} whitespace-nowrap`}>{fmtFecha(e.saleDateISO)}</td>
                  <td className={td}>
                    <p className="font-medium">{e.clientName}</p>
                    <p className="text-[10px] text-gray-500">{channelLabel(e.channel)}</p>
                  </td>
                  <td className={td}>
                    <p>{e.paymentMethod ?? "—"}</p>
                    {e.expectedCollectionDateISO && (
                      <p className="whitespace-nowrap text-[10px] text-gray-500">
                        Cobro {fmtFecha(e.expectedCollectionDateISO)}
                      </p>
                    )}
                  </td>
                  <td className={`${td} text-[11px] leading-tight`}>
                    {comprobantes.length ? comprobantes.map((c) => <p key={c} className="whitespace-nowrap">{c}</p>) : "—"}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right font-semibold tabular-nums`}>
                    {fmt(e.amount)}
                    {e.currency === "USD" && e.usdAmount != null && (
                      <p className="text-[10px] font-normal text-gray-500">{fmt(e.usdAmount, "USD")}</p>
                    )}
                  </td>
                  <td className={td}>
                    {e.collected ? (
                      <span>
                        Cobrada
                        {e.collectedDateISO && (
                          <span className="block whitespace-nowrap text-[10px] text-gray-500">
                            {fmtFecha(e.collectedDateISO)}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="font-medium text-red-700">Pendiente</span>
                    )}
                  </td>
                </tr>
                {e.items.length > 0 && (
                  <tr>
                    <td />
                    <td colSpan={5} className="px-2 pb-2 pt-0">
                      <table className="w-full border border-gray-200 text-[11px]">
                        <thead>
                          <tr className="bg-gray-100 text-left text-gray-600">
                            <th className="px-2 py-0.5 font-medium">Código</th>
                            <th className="px-2 py-0.5 font-medium">Descripción</th>
                            <th className="px-2 py-0.5 text-right font-medium">Cant.</th>
                            <th className="px-2 py-0.5 text-right font-medium">P. unit. {ivaLabel(e.channel)}</th>
                            <th className="px-2 py-0.5 text-right font-medium">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {e.items.map((it, i) => (
                            <tr key={i} className="border-t border-gray-100">
                              <td className="whitespace-nowrap px-2 py-0.5 font-medium">{it.codigo || "—"}</td>
                              <td className="px-2 py-0.5">{it.descripcion}</td>
                              <td className="px-2 py-0.5 text-right tabular-nums">{fmtCant(it.cantidad)}</td>
                              <td className="whitespace-nowrap px-2 py-0.5 text-right tabular-nums">
                                {fmt(it.precioUnitario, e.currency)}
                              </td>
                              <td className="whitespace-nowrap px-2 py-0.5 text-right tabular-nums">
                                {fmt(round2(it.cantidad * it.precioUnitario), e.currency)}
                              </td>
                            </tr>
                          ))}
                          {e.items.length > 1 && (
                            <tr className="border-t border-gray-300 font-semibold">
                              <td colSpan={4} className="px-2 py-0.5 text-right">
                                Subtotal {e.channel === "MERCADO_LIBRE" ? "con IVA" : "sin IVA"}
                              </td>
                              <td className="whitespace-nowrap px-2 py-0.5 text-right tabular-nums">
                                {fmt(subtotal, e.currency)}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
          {detalle.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={6} className="p-4 text-center text-gray-500">
                  {report.detail.length === 0 ? "No hay ventas cargadas en este mes." : "No hay ventas para este filtro."}
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </section>

      {/* Productos vendidos en el mes, un cuadro por canal (solo ventas con detalle de ítems) */}
      {bloquesProductos.map(({ channel, productos, totales }) => (
        <section key={channel} className="mt-5 break-inside-avoid">
          <p className="mb-1 text-sm font-semibold">
            Productos vendidos en el mes — {channelLabel(channel)}{" "}
            <span className="font-normal text-gray-500">({channel === "MERCADO_LIBRE" ? "con IVA" : "sin IVA"})</span>
          </p>
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-900 text-left text-white">
                <th className={th}>Código</th>
                <th className={th}>Descripción</th>
                <th className={`${th} text-right`}>Cantidad</th>
                <th className={`${th} text-right`}>P. unit. prom. {ivaLabel(channel)}</th>
                <th className={`${th} text-right`}>Total {ivaLabel(channel)}</th>
              </tr>
            </thead>
            <tbody>
              {productos.map((p) => (
                <tr key={`${p.codigo}|${p.descripcion}|${p.currency}`} className="border-b border-gray-200">
                  <td className={`${td} whitespace-nowrap font-medium`}>{p.codigo || "—"}</td>
                  <td className={td}>{p.descripcion}</td>
                  <td className={`${td} text-right tabular-nums`}>{fmtCant(p.cantidad)}</td>
                  <td className={`${td} whitespace-nowrap text-right tabular-nums`}>
                    {fmt(p.cantidad ? round2(p.total / p.cantidad) : 0, p.currency)}
                  </td>
                  <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{fmt(round2(p.total), p.currency)}</td>
                </tr>
              ))}
              {(["ARS", "USD"] as const)
                .filter((c) => totales[c] > 0)
                .map((c) => (
                  <tr key={c} className="border-t-2 border-gray-900 font-bold">
                    <td colSpan={4} className={`${td} text-right`}>
                      Total {channelLabel(channel)} {c === "USD" ? "en dólares" : "en pesos"} (
                      {channel === "MERCADO_LIBRE" ? "con IVA" : "sin IVA"})
                    </td>
                    <td className={`${td} whitespace-nowrap text-right tabular-nums`}>
                      {fmt(round2(totales[c]), c)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ))}
      {bloquesProductos.length > 0 && (
        <p className="mt-1 text-[10px] text-gray-500">Solo incluye las ventas cargadas con detalle de ítems.</p>
      )}
    </div>
  );
}
