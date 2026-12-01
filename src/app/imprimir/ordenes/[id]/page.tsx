import { redirect } from "next/navigation";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { OrdenTrabajo } from "@/models/OrdenTrabajo";
import { Proyecto } from "@/models/Proyecto";
import { ordenTrabajoEstadoLabel } from "@/lib/orden-trabajo-estados";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";
import { previsualizarComponentesNecesarios } from "@/app/(dashboard)/ordenes/actions";
import {
  calcularComponentesNecesarios,
  type ComponenteNecesario,
  type ModeloSinReceta,
} from "@/lib/componentes-necesarios";

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">{label}</p>
      <p className="text-xs text-gray-900">{children}</p>
    </div>
  );
}

// Mismo criterio que /imprimir/despachos/[id] y /imprimir/presupuestos/[id]
// (2026-12-01, pedido de Ariel: unificar el diseño de impresión). El
// original mostraba esta vista inline dentro de /ordenes/[id] mismo —
// PayFlow lo separa en su propia ruta /imprimir, igual que el resto de
// los documentos.
export default async function ImprimirOrdenPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  await requireModuleAccess("ordenes");
  await connectDB();

  const { id } = await params;
  const orden = await OrdenTrabajo.findById(id).lean();

  if (!orden) {
    return (
      <div className="mx-auto max-w-4xl bg-white p-8 text-black">
        <p>Orden de trabajo no encontrada.</p>
      </div>
    );
  }

  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date());

  // Componentes necesarios (Receta) para el taller — pedido de Ariel,
  // 2026-12-01: acá SÍ se muestra siempre que corresponda (a diferencia de
  // la pantalla /ordenes/[id], que lo oculta una vez que existe el
  // Proyecto porque ahí hay un link directo a /proyectos/[id]). El PDF es
  // un papel aparte que el taller se lleva, no hay link a ningún lado.
  let componentesNecesarios: ComponenteNecesario[] = [];
  let modelosSinReceta: ModeloSinReceta[] = [];

  if (orden.proyectoFabricaId) {
    const proyecto = await Proyecto.findById(orden.proyectoFabricaId).lean();
    if (proyecto) {
      const pendientes = proyecto.items
        .map((it) => ({ modelo: it.modelo, cantidad: it.cantidadSolicitada - it.cantidadCompletada }))
        .filter((it) => it.cantidad > 0);
      const resultado = await calcularComponentesNecesarios(pendientes);
      componentesNecesarios = resultado.componentes;
      modelosSinReceta = resultado.modelosSinReceta;
    }
  } else if (!orden.ejecutada) {
    const preview = await previsualizarComponentesNecesarios(id);
    if (preview.ok) {
      componentesNecesarios = preview.componentes ?? [];
      modelosSinReceta = preview.modelosSinReceta ?? [];
    }
  }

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
            <p className="text-[10px] font-bold uppercase tracking-widest text-primary">
              Orden de trabajo
            </p>
            <p className="mt-0.5 text-sm font-bold text-gray-900">N° {orden.numero}</p>
            <div className="mt-1.5 flex flex-col gap-1 text-right">
              <Campo label="Fecha">{new Date(orden.fecha).toLocaleDateString("es-AR")}</Campo>
              <Campo label="Estado">{ordenTrabajoEstadoLabel(orden.estado)}</Campo>
              <Campo label="Emitido">{emittedAt}</Campo>
            </div>
          </div>
        </header>

        <section className="mt-3 rounded-md border border-gray-200 p-2.5">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">
            Cliente / destino
          </p>
          <p className="mt-0.5 text-sm font-bold text-gray-900">{orden.razonSocial}</p>
          <div className="mt-1.5 flex gap-4">
            {orden.numeroPresupuesto && (
              <Campo label="Presupuesto">{orden.numeroPresupuesto}</Campo>
            )}
            {orden.fechaEntrega && (
              <Campo label="Entrega">{new Date(orden.fechaEntrega).toLocaleDateString("es-AR")}</Campo>
            )}
            <Campo label="Vendedor">{orden.vendedor || "—"}</Campo>
          </div>
        </section>

        <section className="mt-3">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <colgroup>
              <col className="w-24" />
              <col />
              <col className="w-16" />
            </colgroup>
            <thead>
              <tr className="bg-gray-900 text-left text-[9px] uppercase tracking-wide text-white">
                <th className="whitespace-nowrap p-1.5">Código</th>
                <th className="p-1.5">Descripción</th>
                <th className="whitespace-nowrap p-1.5 text-right">Cantidad</th>
              </tr>
            </thead>
            <tbody>
              {orden.lineas.map((l, i) => (
                <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                  <td className="border-b border-gray-200 p-1.5 font-medium text-gray-700">
                    {l.codigoLuminaria}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 leading-snug text-gray-900">
                    {l.descripcion}
                  </td>
                  <td className="border-b border-gray-200 p-1.5 text-right font-semibold text-gray-900">
                    {l.cantidad}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {(componentesNecesarios.length > 0 || modelosSinReceta.length > 0) && (
          <section className="mt-3 break-inside-avoid">
            <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-wider text-gray-500">
              Componentes necesarios para fabricar
            </p>
            {componentesNecesarios.length > 0 && (
              <table className="w-full table-fixed border-collapse text-[11px]">
                <colgroup>
                  <col className="w-24" />
                  <col />
                  <col className="w-20" />
                </colgroup>
                <thead>
                  <tr className="bg-gray-900 text-left text-[9px] uppercase tracking-wide text-white">
                    <th className="whitespace-nowrap p-1.5">Componente</th>
                    <th className="p-1.5">Descripción</th>
                    <th className="whitespace-nowrap p-1.5 text-right">Necesario</th>
                  </tr>
                </thead>
                <tbody>
                  {componentesNecesarios.map((c, i) => (
                    <tr key={i} className={i % 2 === 1 ? "bg-gray-50" : undefined}>
                      <td className="border-b border-gray-200 p-1.5 font-medium text-gray-700">
                        {c.codigoComponente}
                      </td>
                      <td className="border-b border-gray-200 p-1.5 leading-snug text-gray-900">
                        {c.descripcionComponente}
                      </td>
                      <td className="border-b border-gray-200 p-1.5 text-right font-semibold text-gray-900">
                        {c.cantidadNecesaria}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {modelosSinReceta.length > 0 && (
              <p className="mt-1 text-[10px] text-amber-600">
                Sin receta activa: {modelosSinReceta.map((m) => `${m.cantidad} ${m.modelo}`).join(", ")}.
              </p>
            )}
          </section>
        )}

        {orden.notas && (
          <section className="mt-3 break-inside-avoid rounded-md border border-gray-200 p-2.5">
            <p className="text-[9px] font-semibold uppercase tracking-wider text-gray-500">Notas</p>
            <p className="mt-1 text-[10px] leading-relaxed text-gray-600">{orden.notas}</p>
          </section>
        )}

        <section className="mt-10 grid grid-cols-2 gap-8 break-inside-avoid text-[10px] text-gray-600">
          <div className="border-t border-gray-400 pt-2 text-center">Firma taller</div>
          <div className="border-t border-gray-400 pt-2 text-center">Firma ITELSA</div>
        </section>
      </div>
    </div>
  );
}
