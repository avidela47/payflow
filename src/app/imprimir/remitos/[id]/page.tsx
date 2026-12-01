import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Remito } from "@/models/Remito";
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

// Igual criterio que /imprimir/presupuestos/[id] y /imprimir/despachos/[id]
// (2026-12-01, pedido de Ariel: unificar el diseño de impresión en todos
// los comprobantes). Los renglones de firma ("Firma recepción" / "Firma
// ITELSA") siguen siendo los que usa de verdad la vista de impresión real
// de Despacho en el original.
export default async function ImprimirRemitoPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("remitos");
  await connectDB();

  const remito = await Remito.findById(params.id).lean();

  if (!remito) {
    return (
      <div className="mx-auto max-w-4xl bg-white p-8 text-black">
        <p>Remito no encontrado.</p>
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
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Remito</p>
            <p className="mt-0.5 text-sm font-bold text-gray-900">N° {remito.numero}</p>
            <div className="mt-1.5 flex flex-col gap-1 text-right">
              <Campo label="Fecha">{new Date(remito.fecha).toLocaleDateString("es-AR")}</Campo>
              <Campo label="Emitido">{emittedAt}</Campo>
            </div>
          </div>
        </header>

        <section className="mt-3 rounded-md border border-gray-200 p-2.5">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
            Cliente / destino
          </p>
          <p className="mt-0.5 text-sm font-bold text-gray-900">{remito.razonSocial}</p>
          {(remito.numeroPresupuesto || remito.numeroOrden || remito.numeroReparacion) && (
            <div className="mt-1.5 flex gap-4">
              {remito.numeroPresupuesto && (
                <Campo label="Presupuesto">{remito.numeroPresupuesto}</Campo>
              )}
              {remito.numeroOrden && <Campo label="OT">{remito.numeroOrden}</Campo>}
              {remito.numeroReparacion && (
                <Campo label="Reparación">{remito.numeroReparacion}</Campo>
              )}
            </div>
          )}
        </section>

        <section className="mt-3">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <colgroup>
              <col className="w-24" />
              <col />
              <col className="w-16" />
              <col className="w-20" />
            </colgroup>
            <thead>
              <tr className="bg-gray-900 text-left text-[9px] uppercase tracking-wide text-white">
                <th className="whitespace-nowrap p-1.5">Código</th>
                <th className="p-1.5">Descripción</th>
                <th className="whitespace-nowrap p-1.5 text-right">Cantidad</th>
                <th className="whitespace-nowrap p-1.5">Unidad</th>
              </tr>
            </thead>
            <tbody>
              {remito.lineas.map((l, i) => (
                <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                  <td className="border-b border-gray-200 p-1.5 font-medium text-gray-700">
                    {l.codigo || "—"}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 leading-snug text-gray-900">
                    {l.descripcion}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 text-right font-semibold text-gray-900">
                    {l.cantidad}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 text-gray-700">
                    {l.unidad || "unidad"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {remito.notas && (
          <section className="mt-3 break-inside-avoid rounded-md border border-gray-200 p-2.5">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">Notas</p>
            <p className="mt-1 text-[10px] leading-relaxed text-gray-600">{remito.notas}</p>
          </section>
        )}

        <section className="mt-10 grid grid-cols-2 gap-8 break-inside-avoid text-[10px] text-gray-600">
          <div className="border-t border-gray-400 pt-2 text-center">Firma recepción</div>
          <div className="border-t border-gray-400 pt-2 text-center">Firma ITELSA</div>
        </section>
      </div>
    </div>
  );
}
