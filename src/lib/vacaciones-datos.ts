import { connectDB } from "@/lib/db";
import { Vacacion } from "@/models/Vacacion";
import { Employee } from "@/models/Employee";

// Carga de fichas de vacaciones con nombre de Empleados. La usan la página
// del módulo y la vista de impresión (/imprimir/vacaciones), así las dos
// muestran siempre lo mismo.

export type VacacionDato = {
  id: string;
  employeeId: string;
  nombre: string;
  apodo: string;
  nombreCorto: string;
  color: string;
  periodos: { desde: string; hasta: string }[];
};

// "MARIA FLORENCIA" → "Maria": primer nombre con mayúscula inicial, para
// las pastillas del calendario cuando la ficha no tiene apodo.
function primerNombre(nombre: string) {
  const n = nombre.trim().split(/\s+/)[0] ?? "";
  return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
}

export async function cargarVacaciones(): Promise<VacacionDato[]> {
  await connectDB();
  // `employee: {$exists}`: descarta fichas sueltas de la primera versión
  // del módulo (nombre libre, sin empleado), si quedó alguna en la base.
  const docs = await Vacacion.find({ employee: { $exists: true } }).sort({ createdAt: 1 }).lean();

  // Lookup aparte en vez de populate: también trae a los dados de baja
  // que todavía tengan una ficha de vacaciones vieja.
  const ids = docs.map((d) => d.employee);
  const personas = await Employee.find({ _id: { $in: ids } }).select("nombre apellido").lean();
  const porId = new Map(personas.map((e) => [e._id.toString(), e]));

  return docs.map((d) => {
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
}
