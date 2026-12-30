import dynamic from "next/dynamic";
import { connectDB } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { CalendarEvent } from "@/models/CalendarEvent";
import { getCheckCalendarItems } from "./cheques-calendario";
import type { CalendarEventItem } from "./calendario-client";

// Sin render en el servidor: el calendario ubica cada evento según la hora
// local del navegador, y si el servidor corre en UTC los de "todo el día"
// (los cheques siempre lo son) caían en dos días y React tiraba error de
// hidratación al corregirlos.
const CalendarClient = dynamic(
  () => import("./calendario-client").then((mod) => mod.CalendarClient),
  { ssr: false }
);

// Traemos una ventana amplia (6 meses atrás / 6 adelante) y el resto de
// la navegación entre mes/semana/día se hace en el cliente, sin volver a
// pedirle nada al servidor — para un calendario de uso interno esto es de
// sobra y evita tener que paginar por vista.
export default async function CalendarioPage() {
  const session = await getSession();
  await connectDB();

  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 7, 0);

  // Privado por usuario (ver CalendarEvent.ts) — cada uno ve solo sus
  // propios eventos.
  //
  // Los cheques son la excepción: son datos de la empresa, no de un usuario,
  // así que los ve cualquiera que tenga acceso al módulo Cheques. A quien lo
  // tiene restringido no se le manda nada (ni importes ni nombres).
  const canSeeChecks =
    !!session?.user && !session.user.restrictedModules?.includes("cheques");

  const [events, checkItems] = await Promise.all([
    session?.user
      ? CalendarEvent.find({
          user: session.user.id,
          startsAt: { $gte: from, $lte: to },
        })
          .sort({ startsAt: 1 })
          .limit(1000)
          .lean()
      : [],
    canSeeChecks ? getCheckCalendarItems(now) : [],
  ]);

  const eventItems: CalendarEventItem[] = events.map((event) => ({
    id: event._id.toString(),
    title: event.title,
    notes: event.notes,
    startsAtISO: event.startsAt.toISOString(),
    endsAtISO: event.endsAt.toISOString(),
    allDay: event.allDay,
    color: event.color,
  }));

  return (
    <div className="flex h-full flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Calendario</h1>
        <p className="text-sm text-muted-foreground">
          Vista mes / semana / día — lo que cargues acá para hoy manda el mail de aviso a las 8am
          (más los vencimientos de Cheques y Costos Fijos de ese mismo día).
        </p>
      </div>

      <CalendarClient events={[...eventItems, ...checkItems]} showChecksLegend={canSeeChecks} />
    </div>
  );
}