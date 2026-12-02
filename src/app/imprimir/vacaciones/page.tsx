import { requireVacacionesPage } from "@/lib/vacaciones-acceso";
import { ALERTA_PERSONAS, FERIADOS } from "@/lib/vacaciones";
import { cargarVacaciones } from "@/lib/vacaciones-datos";
import { COMPANY } from "@/lib/company";
import { PrintButton } from "@/components/print-button";

// Calendario de Vacaciones para imprimir / guardar como PDF (2026-12-02,
// pedido de Ariel). Fuera de (dashboard), sin sidebar, mismo encabezado de
// ITELSA que los reportes. Lo abre el botón "Imprimir" del módulo con los
// mismos meses que se están viendo: ?desde=YYYY-MM&meses=3.
// A4 horizontal, un mes por hoja, y al final la lista por persona.

const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}
function toISO(y: number, m: number, d: number) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}
// Date en UTC solo para contar días y saber el día de la semana: no
// depende de la zona horaria del VPS.
function utc(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}
function dias(p: { desde: string; hasta: string }) {
  return Math.round((utc(p.hasta) - utc(p.desde)) / 86_400_000) + 1;
}
function fecha(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("es-AR", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
function nombreMes(y: number, m: number) {
  return new Date(Date.UTC(y, m, 1)).toLocaleDateString("es-AR", { timeZone: "UTC", month: "long", year: "numeric" });
}

export default async function ImprimirVacacionesPage({
  searchParams,
}: {
  searchParams: { desde?: string; meses?: string };
}) {
  await requireVacacionesPage();
  const items = await cargarVacaciones();

  const hoy = new Date();
  const match = /^(\d{4})-(\d{1,2})$/.exec(searchParams.desde ?? "");
  const y0 = match ? Number(match[1]) : hoy.getMonth() >= 5 ? hoy.getFullYear() : hoy.getFullYear() - 1;
  const m0 = match ? Math.min(12, Math.max(1, Number(match[2]))) - 1 : 11;
  const cantidad = Math.min(12, Math.max(1, Number(searchParams.meses) || 3));

  const meses = Array.from({ length: cantidad }, (_, i) => {
    const total = y0 * 12 + m0 + i;
    return { y: Math.floor(total / 12), m: total % 12 };
  });
  const primerDia = toISO(meses[0].y, meses[0].m, 1);
  const ultimo = meses[meses.length - 1];
  const ultimoDia = toISO(ultimo.y, ultimo.m, new Date(Date.UTC(ultimo.y, ultimo.m + 1, 0)).getUTCDate());
  const rango = `${nombreMes(meses[0].y, meses[0].m)} a ${nombreMes(ultimo.y, ultimo.m)}`;

  const quienes = (dia: string) => items.filter((it) => it.periodos.some((p) => dia >= p.desde && dia <= p.hasta));

  // Lista final: solo los períodos que tocan el rango impreso, por fecha.
  const filas = items
    .flatMap((it) =>
      it.periodos
        .filter((p) => p.hasta >= primerDia && p.desde <= ultimoDia)
        .map((p) => ({ it, p }))
    )
    .sort((a, b) => a.p.desde.localeCompare(b.p.desde) || a.it.nombre.localeCompare(b.it.nombre));

  const emittedAt = new Intl.DateTimeFormat("es-AR", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

  const encabezado = (
    <header className="flex items-start justify-between border-b-2 border-primary pb-3">
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={COMPANY.logoUrl} alt={COMPANY.name} className="h-12 w-auto object-contain" />
        <div>
          <p className="text-xs text-gray-600">{COMPANY.address}</p>
          <p className="text-xs text-gray-600">CUIT: {COMPANY.cuit}</p>
        </div>
      </div>
      <div className="text-right">
        <p className="text-lg font-bold">CALENDARIO DE VACACIONES</p>
        <p className="text-sm capitalize text-gray-700">{rango}</p>
        <p className="text-xs text-gray-500">Emitido: {emittedAt}</p>
      </div>
    </header>
  );

  return (
    <div className="vac-print mx-auto max-w-[1100px] bg-white p-8 text-black print:max-w-none print:p-0">
      <style>{`
        @page { size: A4 landscape; margin: 10mm; }
        .vac-print { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print { .vac-hoja { break-after: page; } .vac-hoja:last-child { break-after: auto; } }
      `}</style>

      <div className="mb-4 flex justify-end print:hidden">
        <PrintButton />
      </div>

      {meses.map(({ y, m }) => {
        const diasDelMes = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        const offset = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7; // lunes = 0
        const enElMes = items.filter((it) =>
          it.periodos.some((p) => p.hasta >= toISO(y, m, 1) && p.desde <= toISO(y, m, diasDelMes))
        );
        return (
          <section key={`${y}-${m}`} className="vac-hoja mb-10 print:mb-0">
            {encabezado}
            <h2 className="mb-2 mt-3 text-xl font-semibold capitalize">{nombreMes(y, m)}</h2>
            <div className="grid grid-cols-7 border-l border-t border-gray-300 text-[11px]">
              {DIAS_SEMANA.map((d) => (
                <div key={d} className="border-b border-r border-gray-300 bg-gray-100 px-1.5 py-1 font-semibold text-gray-600">
                  {d}
                </div>
              ))}
              {Array.from({ length: offset }, (_, i) => (
                <div key={`e${i}`} className="border-b border-r border-gray-300 bg-gray-50" />
              ))}
              {Array.from({ length: diasDelMes }, (_, i) => {
                const d = i + 1;
                const iso = toISO(y, m, d);
                const finde = [5, 6].includes((offset + i) % 7);
                const feriado = FERIADOS[iso];
                const fuera = quienes(iso);
                const alerta = fuera.length >= ALERTA_PERSONAS;
                return (
                  <div
                    key={iso}
                    className={`flex min-h-[78px] flex-col gap-0.5 border-b border-r border-gray-300 p-1 ${
                      finde || feriado ? "bg-gray-100" : "bg-white"
                    }`}
                    style={alerta ? { boxShadow: "inset 0 0 0 2px #B45309" } : undefined}
                  >
                    <div className="flex items-baseline justify-between font-semibold">
                      <span>{d}</span>
                      {alerta && <span className="text-[10px] font-medium text-amber-700">{fuera.length} afuera</span>}
                    </div>
                    {feriado && <span className="text-[9px] leading-tight text-gray-500">{feriado}</span>}
                    {fuera.map((f) => (
                      <span
                        key={f.id}
                        className="truncate rounded-sm px-1 py-px text-[10px] font-semibold text-white"
                        style={{ background: f.color }}
                      >
                        {f.nombreCorto}
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-600">
              {enElMes.map((it) => (
                <span key={it.id} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} />
                  {it.nombreCorto} ({it.nombre})
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ boxShadow: "inset 0 0 0 2px #B45309" }} />
                {ALERTA_PERSONAS} o más personas afuera
              </span>
            </div>
          </section>
        );
      })}

      <section className="vac-hoja">
        {encabezado}
        <h2 className="mb-2 mt-3 text-xl font-semibold">Detalle por persona</h2>
        {filas.length === 0 ? (
          <p className="text-sm text-gray-600">No hay vacaciones cargadas en este período.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-900 text-left text-white">
                <th className="p-2">Persona</th>
                <th className="p-2">Desde</th>
                <th className="p-2">Hasta</th>
                <th className="p-2 text-right">Días</th>
              </tr>
            </thead>
            <tbody>
              {filas.map(({ it, p }, i) => (
                <tr key={`${it.id}-${i}`} className="border-b border-gray-200">
                  <td className="p-2">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: it.color }} />
                    <span className="font-semibold">{it.nombreCorto}</span>{" "}
                    <span className="text-gray-500">{it.nombre}</span>
                  </td>
                  <td className="p-2 capitalize">{fecha(p.desde)}</td>
                  <td className="p-2 capitalize">{fecha(p.hasta)}</td>
                  <td className="p-2 text-right">{dias(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
