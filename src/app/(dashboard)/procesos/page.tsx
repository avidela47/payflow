import { connectDB } from "@/lib/db";
import { requireProcesosPage } from "@/lib/procesos-acceso";
import { ProcesosMapa, PROCESOS_KEY } from "@/models/ProcesosMapa";
import { ProcesosClient } from "./procesos-client";

// Siempre leer de la base al entrar: es un documento compartido que otros
// pueden haber cambiado hace un minuto.
export const dynamic = "force-dynamic";

export default async function ProcesosPage() {
  await requireProcesosPage();
  await connectDB();

  const doc = await ProcesosMapa.findOne({ key: PROCESOS_KEY }).lean();

  let estado = "Todavía no hay mapas guardados";
  if (doc) {
    const cuando = doc.updatedAt.toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    estado = `Último cambio ${cuando}${doc.updatedBy ? ` · ${doc.updatedBy}` : ""}`;
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Mapa de Procesos</h1>
        <p className="text-sm text-muted-foreground">
          Etapas, responsables y flujos de trabajo de cada área. Compartido con todo el equipo que tiene acceso.
        </p>
      </div>
      <ProcesosClient initialJson={doc?.data ?? null} initialVersion={doc?.version ?? 0} initialStatus={estado} />
    </div>
  );
}
