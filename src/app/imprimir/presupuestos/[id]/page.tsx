import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Presupuesto } from "@/models/Presupuesto";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";

function formatMoneda(value: number, moneda: string): string {
  const formatted = new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
  return `${moneda} ${formatted}`;
}

// Etiqueta chica en mayúscula arriba del valor (patrón "label encima del
// dato" típico de comprobantes/facturas) — mucho más legible que texto
// corrido tipo "Campo: valor", que es como estaba antes.
function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-xs text-gray-900">{children}</p>
    </div>
  );
}

// 2026-12-01, pedido de Ariel: lo que había (ver git log) era básico y
// poco legible — todo corrido en párrafos, encabezados de la tabla
// partidos en dos líneas ("P." / "Unit."), sin jerarquía visual entre
// secciones. Mismos datos, mismo campo por campo, pero organizados en
// tarjetas con etiqueta arriba del valor y columnas con ancho fijo para
// que no se rompan los encabezados. No se agregó ningún dato/texto nuevo
// que no estuviera ya en el presupuesto.
export default async function ImprimirPresupuestoPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("presupuestos");
  await connectDB();

  const presupuesto = await Presupuesto.findById(params.id).lean();

  if (!presupuesto) {
    return (
      <div className="mx-auto max-w-4xl bg-white p-8 text-black">
        <p>Presupuesto no encontrado.</p>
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
        {/* ---------- encabezado: logo/emisor a la izquierda, datos del
            comprobante a la derecha en una tarjeta con borde ---------- */}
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
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
              Presupuesto
            </p>
            <p className="mt-0.5 text-sm font-bold text-gray-900">N° {presupuesto.numero}</p>
            <div className="mt-1.5 flex flex-col gap-1 text-right">
              <Campo label="Fecha">
                {new Date(presupuesto.fecha).toLocaleDateString("es-AR")}
              </Campo>
              <Campo label="Validez">{presupuesto.validezDias} días</Campo>
              <Campo label="Emitido">{emittedAt}</Campo>
            </div>
          </div>
        </header>

        {/* ---------- cliente / meta del presupuesto, en dos tarjetas ---------- */}
        <section className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-5">
          <div className="rounded-md border border-gray-200 p-2.5 sm:col-span-3">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Cliente
            </p>
            <p className="mt-0.5 text-sm font-bold text-gray-900">{presupuesto.razonSocial}</p>
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
              {presupuesto.cuit && <Campo label="CUIT">{presupuesto.cuit}</Campo>}
              {presupuesto.condicionIva && <Campo label="IVA">{presupuesto.condicionIva}</Campo>}
              {presupuesto.direccion && (
                <Campo label="Dirección">
                  {presupuesto.direccion}
                  {presupuesto.localidad ? `, ${presupuesto.localidad}` : ""}
                </Campo>
              )}
              {presupuesto.telefono && <Campo label="Teléfono">{presupuesto.telefono}</Campo>}
              {presupuesto.email && (
                <div className="col-span-2">
                  <Campo label="Email">{presupuesto.email}</Campo>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 self-start rounded-md border border-gray-200 p-2.5 sm:col-span-2">
            {presupuesto.vendedor && <Campo label="Vendedor">{presupuesto.vendedor}</Campo>}
            {presupuesto.atencion && <Campo label="Atención a">{presupuesto.atencion}</Campo>}
            {presupuesto.cotizacion && <Campo label="Cotización">{presupuesto.cotizacion}</Campo>}
            {!presupuesto.vendedor && !presupuesto.atencion && !presupuesto.cotizacion && (
              <p className="text-[10px] text-gray-400">—</p>
            )}
          </div>
        </section>

        {/* ---------- líneas ---------- */}
        <section className="mt-3">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <colgroup>
              <col className="w-8" />
              <col className="w-20" />
              <col />
              <col className="w-11" />
              <col className="w-12" />
              <col className="w-16" />
              <col className="w-20" />
            </colgroup>
            <thead>
              <tr className="bg-gray-900 text-left text-[9px] uppercase tracking-wide text-white">
                <th className="whitespace-nowrap p-1.5 text-center">#</th>
                <th className="whitespace-nowrap p-1.5">Código</th>
                <th className="p-1.5">Descripción</th>
                <th className="whitespace-nowrap p-1.5 text-right">Cant.</th>
                <th className="whitespace-nowrap p-1.5 text-right">Bonif.</th>
                <th className="whitespace-nowrap p-1.5 text-right">P. Unit.</th>
                <th className="whitespace-nowrap p-1.5 text-right">P. Total</th>
              </tr>
            </thead>
            <tbody>
              {presupuesto.lineas.map((l, i) => (
                <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                  <td className="border-b border-gray-200 p-1.5 text-center text-gray-400">
                    {i + 1}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 font-medium text-gray-700">
                    {l.codigo || "—"}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 leading-snug text-gray-900">
                    {l.descripcion}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 text-right text-gray-700">
                    {l.cantidad}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 text-right text-gray-700">
                    {l.bonificacion ? `${l.bonificacion}%` : "—"}
                  </td>
                  <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right text-gray-700">
                    {formatMoneda(l.precioUnitario, presupuesto.moneda)}
                  </td>
                  <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right font-semibold text-gray-900">
                    {formatMoneda(l.precioTotal, presupuesto.moneda)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* ---------- totales ---------- */}
        <section className="mt-2 flex justify-end break-inside-avoid">
          <table className="w-56 text-[11px]">
            <tbody>
              <tr>
                <td className="py-0.5 text-gray-500">Subtotal</td>
                <td className="py-0.5 text-right text-gray-700">
                  {formatMoneda(presupuesto.subtotal, presupuesto.moneda)}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 text-gray-500">IVA</td>
                <td className="py-0.5 text-right text-gray-700">
                  {formatMoneda(presupuesto.iva, presupuesto.moneda)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="flex justify-end">
          <div className="flex w-56 items-center justify-between rounded-md border border-primary bg-primary/5 px-3 py-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-gray-700">
              Total
            </span>
            <span className="text-sm font-bold text-primary">
              {formatMoneda(presupuesto.total, presupuesto.moneda)}
            </span>
          </div>
        </section>

        {/* ---------- condiciones comerciales ---------- */}
        {(presupuesto.formaPago || presupuesto.plazoEntrega || presupuesto.comentario) && (
          <section className="mt-3 break-inside-avoid rounded-md border border-gray-200 p-2.5">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Condiciones comerciales
            </p>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {presupuesto.formaPago && <Campo label="Forma de pago">{presupuesto.formaPago}</Campo>}
              {presupuesto.plazoEntrega && (
                <Campo label="Plazo de entrega">{presupuesto.plazoEntrega}</Campo>
              )}
            </div>
            {presupuesto.comentario && (
              <p className="mt-2 border-t border-gray-100 pt-2 text-[10px] leading-relaxed text-gray-600">
                {presupuesto.comentario}
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
