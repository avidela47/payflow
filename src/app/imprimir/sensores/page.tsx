import Link from "next/link";
import { requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { SensorFuente } from "@/models/SensorFuente";
import { sensorFuenteTipoLabel } from "@/lib/sensor-fuente-tipos";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";

// Listado de Stock → Sensores y Fuentes para imprimir / guardar como PDF
// (2026-12-02, pedido de Ariel). Por defecto SIN fuentes ni Mean Well
// (?excluir=1, lo que manda el botón del módulo); con ?excluir=0 sale todo.
// Mean Well: no hay campo marca, se busca en código/descripción/proveedor/
// notas, mismo criterio que scripts/aumentar-precios-sensores.ts.

const MEAN_WELL = /mean[\s\-_]*well/i;

function formatUsd(value: number) {
  return new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export default async function ImprimirSensoresPage({ searchParams }: { searchParams: { excluir?: string } }) {
  await requireModuleAccess("sensores");
  await connectDB();

  const excluir = searchParams.excluir !== "0";
  const todos = await SensorFuente.find({}).sort({ tipo: 1, codigo: 1 }).lean();
  const items = excluir
    ? todos.filter(
        (s) => s.tipo !== "fuente" && !MEAN_WELL.test([s.codigo, s.descripcion, s.proveedor, s.notas].join(" "))
      )
    : todos;

  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

  return (
    <div className="mx-auto max-w-5xl bg-white p-8 text-black print:max-w-none print:p-0">
      <div className="mb-4 flex items-center justify-between gap-4 print:hidden">
        <Link href={`/imprimir/sensores?excluir=${excluir ? "0" : "1"}`} className="text-sm text-gray-600 underline">
          {excluir ? "Incluir fuentes y Mean Well" : "Sacar fuentes y Mean Well"}
        </Link>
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
          </div>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold">SENSORES Y ACCESORIOS</p>
          <p className="text-sm text-gray-700">{excluir ? "Sin fuentes ni Mean Well" : "Listado completo"}</p>
          <p className="text-xs text-gray-500">
            {items.length} ítems · Emitido: {emittedAt}
          </p>
        </div>
      </header>

      <table className="mt-6 w-full text-xs">
        <thead>
          <tr className="bg-gray-900 text-left text-white">
            <th className="p-2">Código</th>
            <th className="p-2">Descripción</th>
            <th className="p-2">Tipo</th>
            <th className="p-2 text-right">Stock</th>
            <th className="p-2 text-right">Precio U$D</th>
            <th className="p-2">Proveedor</th>
          </tr>
        </thead>
        <tbody>
          {items.map((s) => (
            <tr key={s._id.toString()} className="break-inside-avoid border-b border-gray-200 align-top">
              <td className="whitespace-nowrap p-2 font-medium">{s.codigo}</td>
              <td className="p-2">{s.descripcion}</td>
              <td className="whitespace-nowrap p-2">{sensorFuenteTipoLabel(s.tipo)}</td>
              <td className="p-2 text-right">{s.stockActual}</td>
              <td className="whitespace-nowrap p-2 text-right">{s.precio ? formatUsd(s.precio) : "—"}</td>
              <td className="p-2">{s.proveedor || "—"}</td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={6} className="p-4 text-center text-gray-500">
                No hay ítems.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
