import { connectDB } from "@/lib/db";
import { requireVacacionesPage } from "@/lib/vacaciones-acceso";
import { ALERTA_PERSONAS } from "@/lib/vacaciones";
import { cargarVacaciones } from "@/lib/vacaciones-datos";
import { Employee } from "@/models/Employee";
import { VacacionesClient, type EmpleadoOption, type VacacionItem } from "./vacaciones-client";

export default async function VacacionesPage() {
  await requireVacacionesPage();
  await connectDB();

  const [items, empleados] = await Promise.all([
    cargarVacaciones() as Promise<VacacionItem[]>,
    Employee.find({ active: true }).select("nombre apellido").sort({ apellido: 1, nombre: 1 }).lean(),
  ]);

  const opciones: EmpleadoOption[] = empleados.map((e) => ({
    id: e._id.toString(),
    nombre: `${e.apellido}, ${e.nombre}`,
  }));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Calendario de Vacaciones</h1>
        <p className="text-sm text-muted-foreground">
          Quién está de vacaciones cada día. Los días con {ALERTA_PERSONAS} o más personas afuera se marcan
          en naranja.
        </p>
      </div>

      <VacacionesClient items={items} empleados={opciones} />
    </div>
  );
}
