import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Viatico } from "@/models/Viatico";
import { formatCurrency } from "@/lib/utils";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";

// Mismo criterio que /imprimir/presupuestos/[id] y el resto de /imprimir/*:
// fuera de (dashboard), sin sidebar, Ctrl+P / botón → el diálogo de
// impresión del navegador ("Guardar como PDF" o mandar a una impresora
// real). 2026-11-26, Ariel: el PDF armado a mano con jsPDF salía con el
// contenido cortado y sin vista previa — esto lo reemplaza por una vista
// HTML normal, que el navegador pagina solo sin recortar nada.
// 2026-12-01: mismo rediseño compacto que el resto de /imprimir/* (header
// con tarjeta de datos, tabla de ancho fijo, totales destacados).
function fmtFecha(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(y, m - 1, d)
  );
}

function fmtMonto(neto: number, iva: number): string {
  if (!iva) return formatCurrency(neto);
  return `${formatCurrency(neto)} + IVA ${formatCurrency(iva)}`;
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-xs text-gray-900">{children}</p>
    </div>
  );
}

type Fila = { concepto: string; neto: number; iva: number };

export default async function ImprimirViaticoPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("viaticos");
  await connectDB();

  const v = await Viatico.findById(params.id)
    .populate(["empleados.employee", "topesDiarios.employee"])
    .lean();

  if (!v) {
    return (
      <div className="mx-auto max-w-4xl bg-white p-8 text-black">
        <p>Viaje no encontrado.</p>
      </div>
    );
  }

  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  const fechaInicioISO = v.fechaInicio.toISOString().slice(0, 10);
  const fechaFinISO = v.fechaFin.toISOString().slice(0, 10);

  const filas: Fila[] = [];
  for (const e of v.empleados ?? []) {
    const employeeDoc =
      e.employee && typeof e.employee === "object" && "nombre" in e.employee
        ? (e.employee as unknown as { nombre: string; apellido: string })
        : null;
    const nombre = employeeDoc ? `${employeeDoc.nombre} ${employeeDoc.apellido}` : "Empleado eliminado";
    const factor = e.honorarioType === "DIA" ? e.dias ?? 1 : 1;
    filas.push({
      concepto: `Honorario — ${nombre}${e.honorarioType === "DIA" ? ` (${e.dias ?? 1} día(s))` : ""}`,
      neto: e.monto * factor,
      iva: (e.iva ?? 0) * factor,
    });
  }
  if (v.hospedaje?.costoPorDia) {
    const dias = v.hospedaje.cantidadDias ?? 0;
    filas.push({ concepto: "Hospedaje", neto: v.hospedaje.costoPorDia * dias, iva: (v.hospedaje.ivaPorDia ?? 0) * dias });
  }
  if (v.combustible?.monto) {
    filas.push({ concepto: "Combustible (EdenRed)", neto: v.combustible.monto, iva: v.combustible.iva ?? 0 });
  }
  for (const x of v.extras ?? []) {
    filas.push({ concepto: `Extra — ${x.descripcion}`, neto: x.monto, iva: x.iva ?? 0 });
  }
  for (const m of v.materiales ?? []) {
    filas.push({ concepto: `Material — ${m.descripcion}${m.cantidad ? ` x${m.cantidad}` : ""}`, neto: m.monto, iva: m.iva ?? 0 });
  }
  if (v.seguro?.costo) {
    filas.push({ concepto: "Seguro", neto: v.seguro.costo, iva: v.seguro.iva ?? 0 });
  }

  const totalNeto = filas.reduce((s, f) => s + f.neto, 0);
  const totalIva = filas.reduce((s, f) => s + f.iva, 0);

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

          <div className="w-56 shrink-0 rounded-md border border-gray-200 bg-gray-50 p-2.5 text-right">
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
              Gastos de viaje
            </p>
            <p className="mt-0.5 text-sm font-bold text-gray-900">{v.nombre}</p>
            <div className="mt-1.5 flex flex-col gap-1 text-right">
              <Campo label="Fechas">
                {fechaInicioISO === fechaFinISO
                  ? fmtFecha(fechaInicioISO)
                  : `${fmtFecha(fechaInicioISO)} – ${fmtFecha(fechaFinISO)}`}
              </Campo>
              <Campo label="Emitido">{emittedAt}</Campo>
            </div>
          </div>
        </header>

        <section className="mt-3">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <colgroup>
              <col />
              <col className="w-20" />
              <col className="w-20" />
              <col className="w-24" />
            </colgroup>
            <thead>
              <tr className="bg-gray-900 text-left text-[9px] uppercase tracking-wide text-white">
                <th className="whitespace-nowrap p-1.5">Concepto</th>
                <th className="whitespace-nowrap p-1.5 text-right">Neto</th>
                <th className="whitespace-nowrap p-1.5 text-right">IVA</th>
                <th className="whitespace-nowrap p-1.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                  <td className="border-b border-gray-200 p-1.5 leading-snug text-gray-900">
                    {f.concepto}
                  </td>
                  <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right text-gray-700">
                    {formatCurrency(f.neto)}
                  </td>
                  <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right text-gray-700">
                    {formatCurrency(f.iva)}
                  </td>
                  <td className="whitespace-nowrap border-b border-gray-200 p-1.5 text-right font-semibold text-gray-900">
                    {formatCurrency(f.neto + f.iva)}
                  </td>
                </tr>
              ))}
              {filas.length === 0 && (
                <tr>
                  <td colSpan={4} className="p-3 text-center text-gray-500">
                    Sin gastos cargados.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-gray-900 font-semibold text-white">
                <td className="whitespace-nowrap p-1.5">Total general</td>
                <td className="whitespace-nowrap p-1.5 text-right">{formatCurrency(totalNeto)}</td>
                <td className="whitespace-nowrap p-1.5 text-right">{formatCurrency(totalIva)}</td>
                <td className="whitespace-nowrap p-1.5 text-right">
                  {formatCurrency(totalNeto + totalIva)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        {(v.topesDiarios ?? []).length > 0 && (
          <section className="mt-3 break-inside-avoid">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Tope diario de viático{" "}
              <span className="normal-case tracking-normal text-gray-400">
                (informativo — no se suma al total)
              </span>
            </p>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {(v.topesDiarios ?? []).map((t, i) => {
                const employeeDoc =
                  t.employee && typeof t.employee === "object" && "nombre" in t.employee
                    ? (t.employee as unknown as { nombre: string; apellido: string })
                    : null;
                const nombre = employeeDoc ? `${employeeDoc.nombre} ${employeeDoc.apellido}` : "Empleado eliminado";
                return (
                  <div key={i} className="break-inside-avoid rounded-md border border-amber-200 bg-amber-50 p-2 text-[10px]">
                    <p className="font-semibold text-gray-700">
                      {nombre} — importe {fmtMonto(t.monto, t.iva ?? 0)}/día
                    </p>
                    {(t.gastos ?? []).length > 0 && (
                      <ul className="ml-4 mt-0.5 list-disc">
                        {(t.gastos ?? []).map((g, gi) => (
                          <li key={gi}>
                            {g.descripcion} — {fmtMonto(g.monto, g.iva ?? 0)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {v.notes && (
          <section className="mt-3 break-inside-avoid rounded-md border border-gray-200 p-2.5">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">Notas</p>
            <p className="mt-1 text-[10px] leading-relaxed text-gray-600">{v.notes}</p>
          </section>
        )}
      </div>
    </div>
  );
}
