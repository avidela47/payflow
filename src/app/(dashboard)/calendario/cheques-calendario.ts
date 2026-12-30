import { Check, type CheckStatus, type ICheck } from "@/models/Check";
import { formatCurrency } from "@/lib/utils";
import type { CalendarEventItem } from "./calendario-client";

// Los cheques NO se copian a CalendarEvent: se leen de su propia colección
// cada vez que se abre el Calendario. Así, si un cheque se edita, cambia de
// estado o se borra, el Calendario queda bien solo, los cheques ya cargados
// aparecen sin migrar nada, y el mail de las 8am (que ya incluye los cheques
// del día, ver lib/agenda-digest.ts) no los avisa dos veces.

const ARGENTINA_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Un cheque de pago diferido puede vencer hasta 360 días después de emitido,
// por eso la ventana hacia adelante es más larga que la de los eventos.
const MONTHS_BACK = 6;
const MONTHS_AHEAD = 13;

const STATUS_LABELS: Record<CheckStatus, string> = {
  ACTIVO: "Activo",
  COBRADO: "Cobrado",
  ENDOSADO: "Endosado",
  DEPOSITADO: "Depositado",
  CADUCADO: "Caducado",
  OTRO: "Otro",
};

function checkHref(check: ICheck) {
  const tipo = check.type === "FISICO" ? "fisicos" : "electronicos";
  const vista =
    check.direction === "EMITIDO"
      ? "emitidos"
      : check.status === "ENDOSADO"
        ? "endosados"
        : "recibidos";
  return `/cheques/${tipo}/${vista}`;
}

function toCalendarItem(check: ICheck): CalendarEventItem {
  const emitido = check.direction === "EMITIDO";
  const amountLabel = formatCurrency(check.amount);
  // paymentDate es una fecha sin hora (medianoche UTC). La corremos a la
  // medianoche argentina para que no caiga en el día anterior.
  const startsAt = new Date(check.paymentDate.getTime() + ARGENTINA_OFFSET_MS);

  return {
    id: `cheque-${check._id.toString()}`,
    title: `${emitido ? "Pagar" : "Cobrar"} ${amountLabel} · ${check.issuerName}`,
    startsAtISO: startsAt.toISOString(),
    endsAtISO: new Date(startsAt.getTime() + DAY_MS - 1).toISOString(),
    allDay: true,
    color: emitido ? "red" : "green",
    check: {
      directionLabel: emitido ? "Cheque emitido (a pagar)" : "Cheque recibido (a cobrar)",
      typeLabel: check.type === "FISICO" ? "Físico" : "Electrónico (e-cheq)",
      statusLabel: STATUS_LABELS[check.status] ?? check.status,
      amountLabel,
      checkNumber: check.checkNumber,
      partyLabel: emitido ? "A nombre de" : "Librador",
      issuerName: check.issuerName,
      issuingBank: check.issuingBank,
      currentHolder: check.currentHolder,
      notes: check.notes,
      settled: check.status !== "ACTIVO",
      href: checkHref(check),
    },
  };
}

// Quien llama tiene que haber validado antes el acceso al módulo Cheques, y
// la conexión a la base ya tiene que estar abierta.
export async function getCheckCalendarItems(now: Date): Promise<CalendarEventItem[]> {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - MONTHS_BACK, 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + MONTHS_AHEAD, 1));

  const checks = await Check.find({ paymentDate: { $gte: from, $lt: to } })
    .sort({ paymentDate: 1 })
    .lean<ICheck[]>();

  return checks.map(toCalendarItem);
}
