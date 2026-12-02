import { NextRequest, NextResponse } from "next/server";
import { runCalendarReminders } from "@/lib/calendar-reminders";

// Aviso individual 30 min antes de cada evento del Calendario (ver
// lib/calendar-reminders.ts). Lo llama el crontab del VPS cada 5 minutos,
// con el mismo `Authorization: Bearer <CRON_SECRET>` que agenda-digest.
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    const result = await runCalendarReminders();
    return NextResponse.json(result);
  } catch (err) {
    console.error("calendar-reminders cron error:", err);
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
