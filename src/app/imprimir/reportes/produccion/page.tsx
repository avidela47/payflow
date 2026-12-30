import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { getProduccionReport, currentPeriodString } from "@/lib/reports";
import { ordenTrabajoEstadoLabel } from "@/lib/orden-trabajo-estados";
import { proyectoEstadoLabel } from "@/lib/proyecto-estados";
import { COMPANY } from "@/lib/company";
import { formatFechaISO } from "@/lib/fecha";
import { PrintButton } from "@/components/print-button";

// Igual criterio que /imprimir/reportes/ventas y el resto: fuera de
// (dashboard), sin sidebar, pensada para Ctrl+P → Guardar como PDF.
export default async function ImprimirReporteProduccionPage({
  searchParams,
}: {
  searchParams: { period?: string };
}) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("reportes");

  const periodISO = searchParams.period || currentPeriodString();
  const report = await getProduccionReport(periodISO);
  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  return (
    <div className="mx-auto max-w-4xl bg-white p-8 text-black print:p-0">
      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton />
      </div>

      <header className="flex items-start justify-between border-b-2 border-primary pb-4">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={COMPANY.logoUrl} alt={COMPANY.name} className="h-16 w-auto object-contain" />
          <div>
            <p className="text-xs text-gray-600">{COMPANY.address}</p>
            <p className="text-xs text-gray-600">Tel: {COMPANY.phone}</p>
            <p className="text-xs text-gray-600">CUIT: {COMPANY.cuit}</p>
            <p className="text-xs text-gray-600">{COMPANY.taxStatus}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold">REPORTE DE PRODUCCIÓN</p>
          <p className="text-sm capitalize text-gray-700">{report.periodLabel}</p>
          <p className="text-xs text-gray-500">Emitido: {emittedAt}</p>
        </div>
      </header>

      <section className="mt-6">
        <p className="mb-2 text-sm font-semibold">Resumen del mes</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 text-left text-white">
              <th className="p-2">Órdenes de Trabajo</th>
              <th className="p-2 text-right">Proyectos</th>
              <th className="p-2 text-right">Fabricación</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-gray-200">
              <td className="p-2">
                {report.ordenesTrabajo.creadasCount} creada(s) — {report.ordenesTrabajo.ejecutadasCount} ejecutada(s)
              </td>
              <td className="p-2 text-right">
                {report.proyectos.creadosCount} creado(s) — {report.proyectos.listosCount} listo(s)
              </td>
              <td className="p-2 text-right">
                {report.fabricacion.totalTandas} tanda(s) — {report.fabricacion.totalCantidadFabricada} unidad(es)
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="mt-8">
        <div className="grid grid-cols-2 gap-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 text-left text-white">
                <th className="p-2" colSpan={2}>
                  Órdenes de Trabajo por estado
                </th>
              </tr>
            </thead>
            <tbody>
              {report.ordenesTrabajo.byEstado.map((row) => (
                <tr key={row.estado} className="border-b border-gray-200">
                  <td className="p-2">{ordenTrabajoEstadoLabel(row.estado)}</td>
                  <td className="p-2 text-right">{row.count}</td>
                </tr>
              ))}
              {report.ordenesTrabajo.byEstado.length === 0 && (
                <tr>
                  <td colSpan={2} className="p-4 text-center text-gray-500">
                    Sin órdenes de trabajo en este mes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 text-left text-white">
                <th className="p-2" colSpan={2}>
                  Proyectos por estado
                </th>
              </tr>
            </thead>
            <tbody>
              {report.proyectos.byEstado.map((row) => (
                <tr key={row.estado} className="border-b border-gray-200">
                  <td className="p-2">{proyectoEstadoLabel(row.estado)}</td>
                  <td className="p-2 text-right">{row.count}</td>
                </tr>
              ))}
              {report.proyectos.byEstado.length === 0 && (
                <tr>
                  <td colSpan={2} className="p-4 text-center text-gray-500">
                    Sin proyectos en este mes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8">
        <p className="mb-2 text-sm font-semibold">Componentes consumidos en fabricación</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 text-left text-white">
              <th className="p-2">Código</th>
              <th className="p-2">Descripción</th>
              <th className="p-2 text-right">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {report.fabricacion.componentesConsumidos.map((row) => (
              <tr key={row.codigoComponente} className="border-b border-gray-200">
                <td className="p-2">{row.codigoComponente}</td>
                <td className="p-2">{row.descripcionComponente}</td>
                <td className="p-2 text-right">{row.cantidad}</td>
              </tr>
            ))}
            {report.fabricacion.componentesConsumidos.length === 0 && (
              <tr>
                <td colSpan={3} className="p-4 text-center text-gray-500">
                  Sin fabricación en este mes.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="mt-8">
        <p className="mb-2 text-sm font-semibold">Detalle cronológico</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-900 text-left text-white">
              <th className="p-2">Tipo</th>
              <th className="p-2">N°</th>
              <th className="p-2">Descripción</th>
              <th className="p-2">Fecha</th>
              <th className="p-2">Estado</th>
              <th className="p-2 text-right">Cantidad</th>
            </tr>
          </thead>
          <tbody>
            {report.detail.map((entry) => (
              <tr key={`${entry.tipo}-${entry.id}`} className="border-b border-gray-200">
                <td className="p-2">{entry.tipo}</td>
                <td className="p-2">{entry.numero}</td>
                <td className="p-2">{entry.descripcion}</td>
                <td className="p-2">{formatFechaISO(entry.fechaISO)}</td>
                <td className="p-2">{entry.estado ?? "—"}</td>
                <td className="p-2 text-right">{entry.cantidad ?? "—"}</td>
              </tr>
            ))}
            {report.detail.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-gray-500">
                  No hay movimientos en este mes.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
