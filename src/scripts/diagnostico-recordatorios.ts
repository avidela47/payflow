import "dotenv/config";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { CalendarEvent } from "@/models/CalendarEvent";

// Diagnóstico de solo lectura (2026-12-02): por qué no le llegan a un
// usuario los mails de aviso del Calendario. No escribe nada.
//   npx tsx src/scripts/diagnostico-recordatorios.ts            → florencia
//   npx tsx src/scripts/diagnostico-recordatorios.ts ruben      → otro usuario

const fmt = (d?: Date) =>
  d
    ? new Intl.DateTimeFormat("es-AR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Argentina/Buenos_Aires",
      }).format(d)
    : "-";

async function main() {
  const username = process.argv[2] || "florencia";
  await connectDB();

  const user = await User.findOne({ email: username }).lean();
  if (!user) {
    console.log(`No existe la cuenta "${username}".`);
    process.exit(0);
  }
  console.log(`Usuario: ${user.name} (${user.email})`);
  console.log(`notificationEmail: ${user.notificationEmail ?? "(vacío → cae en AGENDA_RECIPIENT_EMAIL)"}`);
  console.log(`SMTP_USER (remitente): ${process.env.SMTP_USER ?? "(no está en este .env)"}`);
  console.log(`AGENDA_RECIPIENT_EMAIL: ${process.env.AGENDA_RECIPIENT_EMAIL ?? "(no está en este .env)"}`);
  console.log("");

  const events = await CalendarEvent.find({ user: user._id }).sort({ startsAt: -1 }).limit(25).lean();
  console.log(`Últimos ${events.length} eventos (fecha del evento | cargado el | avisado):`);
  for (const e of events) {
    const startsAt = new Date(e.startsAt);
    const created = e.createdAt ? new Date(e.createdAt) : undefined;
    // ¿Se cargó el mismo día del evento después de las 8am? Ese caso
    // nunca lo agarraba el digest.
    const sameDayLate =
      created &&
      fmt(created).split(",")[0] === fmt(startsAt).split(",")[0] &&
      Number(new Intl.DateTimeFormat("es-AR", { hour: "numeric", hour12: false, timeZone: "America/Argentina/Buenos_Aires" }).format(created)) >= 8;
    console.log(
      `- ${fmt(startsAt)} | ${fmt(created)} | ${e.sent ? `SÍ (${fmt(e.sentAt)})` : "NO"}${
        sameDayLate ? "  ← cargado para hoy después de las 8am" : ""
      }  ${e.title}`
    );
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
