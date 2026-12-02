import { connectDB } from "@/lib/db";
import { requireModuleAccess } from "@/lib/auth";
import { Vacacion } from "@/models/Vacacion";
import { ALERTA_PERSONAS } from "@/lib/vacaciones";
import { VacacionesClient, type VacacionItem } from "./vacaciones-client";

export default async function VacacionesPage() {
  await requireModuleAccess("vacaciones");
  await connectDB();

  const docs = await Vacacion.find({}).sort({ createdAt: 1 }).lean();

  const items: VacacionItem[] = docs.map((d) => ({
    id: d._id.toString(),
    nombre: d.nombre,
    color: d.color,
    periodos: (d.periodos ?? []).map((p) => ({ desde: p.desde, hasta: p.hasta })),
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Calendario de Vacaciones</h1>
        <p className="text-sm text-muted-foreground">
          Quién está de vacaciones cada día. Los días con {ALERTA_PERSONAS} o más personas afuera se marcan en naranja.
        </p>
      </div>

      <VacacionesClient items={items} />
    </div>
  );
}
