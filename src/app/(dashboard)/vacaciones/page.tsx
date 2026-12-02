import { connectDB } from "@/lib/db";
import { requireVacacionesPage } from "@/lib/vacaciones-acceso";
import { ALERTA_PERSONAS } from "@/lib/vacaciones";
import { Vacacion } from "@/models/Vacacion";
import { Employee } from "@/models/Employee";
import { VacacionesClient, type EmpleadoOption, type VacacionItem } from "./vacaciones-client";

// "MARIA FLORENCIA" → "Maria": primer nombre con mayúscula inicial, para
// las pastillas del calendario cuando la ficha no tiene apodo.
function primerNombre(nombre: string) {
  const n = nombre.trim().split(/\s+/)[0] ?? "";
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
}

export default async function VacacionesPage() {
  await requireVacacionesPage();
  await connectDB();

  const [docs, empleados] = await Promise.all([
    // `employee: {$exists}`: descarta fichas sueltas de la primera versión
    // del módulo (nombre libre, sin empleado), si quedó alguna en la base.
    Vacacion.find({ employee: { $exists: true } }).sort({ createdAt: 1 }).lean(),
    Employee.find({ active: true }).select("nombre apellido").sort({ apellido: 1, nombre: 1 }).lean(),
  ]);

  // Lookup aparte en vez de populate: también trae a los dados de baja
  // que todavía tengan una ficha de vacaciones vieja.
  const ids = docs.map((d) => d.employee);
  const personas = await Employee.find({ _id: { $in: ids } }).select("nombre apellido").lean();
  const porId = new Map(personas.map((e) => [e._id.toString(), e]));

  const items: VacacionItem[] = docs.map((d) => {
    const e = porId.get(d.employee.toString());
    return {
      id: d._id.toString(),
      employeeId: d.employee.toString(),
      nombre: e ? `${e.nombre} ${e.apellido}` : "Empleado borrado",
      apodo: d.apodo ?? "",
      nombreCorto: d.apodo || (e ? primerNombre(e.nombre) : "?"),
      color: d.color,
      periodos: (d.periodos ?? []).map((p) => ({ desde: p.desde, hasta: p.hasta })),
    };
  });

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
