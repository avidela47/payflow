import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Recibo } from "@/models/Recibo";
import { reciboEstadoLabel, formaPagoLabel } from "@/lib/recibo-estados";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-xs text-gray-900">{children}</p>
    </div>
  );
}

// Igual criterio que /imprimir/presupuestos, /imprimir/remitos y
// /imprimir/despachos (2026-12-01, pedido de Ariel: unificar el diseño de
// impresión). A diferencia de esos tres, el original de Recibo usa una
// sola línea de firma genérica ("Firma: ___"), no dos columnas — se
// mantiene así porque es lo que realmente imprime el original (no se
// inventa una firma "del cliente"/"de ITELSA" que el original no tiene).
export default async function ImprimirReciboPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("recibos");
  await connectDB();

  const recibo = await Recibo.findById(params.id).lean();

  if (!recibo) {
    return (
      <div className="mx-auto max-w-4xl bg-white p-8 text-black">
        <p>Recibo no encontrado.</p>
      </div>
    );
  }

  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  return (
    <div className="mx-auto max-w-3xl bg-white text-[11px] text-gray-900 print:p-0">
      <div className="flex justify-end p-4 print:hidden">
        <PrintButton />
      </div>

      <div className="h-1.5 w-full bg-primary" />

      <div className="px-6 py-4 print:px-8">
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 pb-3">
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={COMPANY.logoUrl} alt={COMPANY.name} className="h-9 w-auto object-contain" />
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-bold leading-tight text-gray-900">{COMPANY.name}</p>
              <p className="text-[10px] text-gray-500">{COMPANY.address}</p>
              <p className="text-[10px] text-gray-500">Tel: {COMPANY.phone}</p>
              <p className="text-[10px] text-gray-500">
                CUIT {COMPANY.cuit} · {COMPANY.taxStatus}
              </p>
            </div>
          </div>

          <div className="w-52 shrink-0 rounded-md border border-gray-200 bg-gray-50 p-2.5 text-right">
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Recibo</p>
            <p className="mt-0.5 text-sm font-bold text-gray-900">N° {recibo.numero}</p>
            <div className="mt-1.5 flex flex-col gap-1 text-right">
              <Campo label="Fecha">{new Date(recibo.fecha).toLocaleDateString("es-AR")}</Campo>
              <Campo label="Estado">{reciboEstadoLabel(recibo.estado)}</Campo>
              <Campo label="Emitido">{emittedAt}</Campo>
            </div>
          </div>
        </header>

        <section className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-5">
          <div className="rounded-md border border-gray-200 p-2.5 sm:col-span-3">
            <Campo label="Cliente">{recibo.razonSocial}</Campo>
          </div>
          <div className="flex flex-col gap-1.5 self-start rounded-md border border-gray-200 p-2.5 sm:col-span-2">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Referencia
            </p>
            {recibo.numeroPresupuesto && <p className="text-xs">Presupuesto {recibo.numeroPresupuesto}</p>}
            {recibo.numeroOrden && <p className="text-xs">OT {recibo.numeroOrden}</p>}
            {recibo.numeroReparacion && <p className="text-xs">Reparación {recibo.numeroReparacion}</p>}
            {!recibo.numeroPresupuesto && !recibo.numeroOrden && !recibo.numeroReparacion && (
              <p className="text-xs text-gray-400">—</p>
            )}
          </div>
        </section>

        <section className="mt-3 rounded-md border border-gray-200 bg-gray-50 p-2.5">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
            Concepto
          </p>
          <p className="mt-0.5 text-sm font-bold text-gray-900">{recibo.concepto}</p>
          {recibo.lineas.length > 0 && (
            <table className="mt-2 w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-1 text-[9px] font-semibold uppercase tracking-wider text-gray-500">
                    Descripción
                  </th>
                  <th className="whitespace-nowrap py-1 text-right text-[9px] font-semibold uppercase tracking-wider text-gray-500">
                    Monto U$S
                  </th>
                </tr>
              </thead>
              <tbody>
                {recibo.lineas.map((l, i) => (
                  <tr key={i} className="border-b border-gray-200">
                    <td className="py-1">{l.descripcion}</td>
                    <td className="whitespace-nowrap py-1 text-right font-medium">
                      {l.montoUsd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="mt-2 flex justify-end break-inside-avoid">
          <div className="w-64">
            <div className="flex justify-between border-b border-gray-200 py-1">
              <span className="text-gray-500">Total</span>
              <span className="font-semibold text-gray-900">
                U$S {recibo.totalUsd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between border-b border-gray-200 py-1">
              <span className="text-gray-500">Total pagado</span>
              <span className="font-semibold text-success">
                U$S {recibo.totalPagadoUsd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between rounded-md border border-primary bg-primary/5 px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-gray-700">
                Saldo pendiente
              </span>
              <span
                className={
                  "text-sm font-bold " + (recibo.saldoUsd > 0 ? "text-destructive" : "text-success")
                }
              >
                U$S {recibo.saldoUsd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </section>

        {recibo.pagos.length > 0 && (
          <section className="mt-3">
            <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Historial de pagos
            </p>
            <table className="w-full table-fixed border-collapse text-[11px]">
              <colgroup>
                <col className="w-16" />
                <col className="w-20" />
                <col className="w-16" />
                <col className="w-20" />
                <col className="w-24" />
                <col />
              </colgroup>
              <thead>
                <tr className="bg-gray-900 text-left text-[9px] uppercase tracking-wide text-white">
                  <th className="whitespace-nowrap p-1.5">Fecha</th>
                  <th className="whitespace-nowrap p-1.5 text-right">Monto U$S</th>
                  <th className="whitespace-nowrap p-1.5 text-right">T. Cambio</th>
                  <th className="whitespace-nowrap p-1.5 text-right">Monto $</th>
                  <th className="whitespace-nowrap p-1.5">Forma de pago</th>
                  <th className="p-1.5">Notas</th>
                </tr>
              </thead>
              <tbody>
                {recibo.pagos.map((p, i) => (
                  <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                    <td className="whitespace-nowrap border-b border-gray-200 p-1.5">
                      {new Date(p.fecha).toLocaleDateString("es-AR")}
                    </td>
                    <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right font-medium">
                      {p.montoUsd.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right">
                      {p.tipoCambio.toLocaleString("es-AR")}
                    </td>
                    <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right font-medium">
                      {p.montoPesos.toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="border-b border-gray-200 p-1.5 text-[10px]">
                      {formaPagoLabel(p.formaPago)}
                    </td>
                    <td className="border-b border-gray-200 p-1.5 text-[10px] text-gray-600">
                      {p.notas || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {recibo.notas && (
          <section className="mt-3 break-inside-avoid rounded-md border border-gray-200 p-2.5">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Observaciones
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-gray-600">{recibo.notas}</p>
          </section>
        )}

        <section className="mt-8 break-inside-avoid text-[10px] text-gray-600">
          <div className="inline-block border-t border-gray-400 pt-2">Firma: _______________________</div>
        </section>
      </div>
    </div>
  );
}
