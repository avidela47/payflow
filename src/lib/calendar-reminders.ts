import { connectDB } from "@/lib/db";
import { CalendarEvent } from "@/models/CalendarEvent";
import { User } from "@/models/User";
import { sendMail } from "@/lib/mail";

// 2026-12-02, pedido de Ariel: aparte del mail del día a las 8am (ver
// lib/agenda-digest.ts), cada evento del Calendario CON horario manda su
// propio aviso unos minutos antes de empezar. Lo dispara un cron del VPS
// cada 5 minutos (/api/cron/calendar-reminders): busca eventos que
// empiezan dentro de los próximos REMINDER_MINUTES y todavía no avisados.
// Con cron cada 5 min el aviso llega entre 25 y 30 min antes. Un evento
// cargado con menos de 30 min de anticipación igual se avisa en la
// próxima pasada del cron, mientras no haya empezado.
// Eventos "todo el día" no tienen hora: solo salen en el mail de las 8am.
export const REMINDER_MINUTES = 30;

function escapeHtml(str: string) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatHour(date: Date) {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date);
}

export async function runCalendarReminders() {
  await connectDB();
  const now = new Date();
  const limit = new Date(now.getTime() + REMINDER_MINUTES * 60 * 1000);

  const items = await CalendarEvent.find({
    allDay: { $ne: true },
    startsAt: { $gt: now, $lte: limit },
    reminderSent: { $ne: true },
  }).lean();

  if (items.length === 0) return { sent: 0, failed: 0 };

  const userIds = [...new Set(items.map((i) => i.user.toString()))];
  const users = await User.find({ _id: { $in: userIds } }).select("notificationEmail").lean();
  const mailById = new Map(users.map((u) => [u._id.toString(), u.notificationEmail]));
  const fallback = process.env.AGENDA_RECIPIENT_EMAIL;

  let sent = 0;
  let failed = 0;

  // Un mail por evento (no agrupado): es un aviso puntual de "en un rato
  // tenés esto", y cada uno se marca por separado para que un fallo no
  // afecte a los demás.
  for (const item of items) {
    const to = mailById.get(item.user.toString()) || fallback;
    if (!to) {
      console.error("calendar-reminders: falta AGENDA_RECIPIENT_EMAIL y el usuario no tiene notificationEmail");
      failed++;
      continue;
    }
    const hora = formatHour(new Date(item.startsAt));
    const lines = [`A las ${hora}: ${item.title}`];
    if (item.notes) lines.push("", item.notes);
    try {
      await sendMail({
        to,
        subject: `PayFlow — ${hora} ${item.title}`,
        text: lines.join("\n"),
        html: `<pre style="font-family: inherit; white-space: pre-wrap; font-size: 14px;">${lines
          .map(escapeHtml)
          .join("\n")}</pre>`,
      });
      await CalendarEvent.updateOne({ _id: item._id }, { reminderSent: true, reminderSentAt: new Date() });
      sent++;
    } catch (err) {
      console.error(`calendar-reminders: no se pudo avisar "${item.title}" a ${to}:`, err);
      failed++;
    }
  }

  return { sent, failed };
}
