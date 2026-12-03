import { connectDB } from "@/lib/db";
import { requireModuleAccess } from "@/lib/auth";
import { Client } from "@/models/Client";
import { Employee } from "@/models/Employee";
import { ControlClient, type ControlCliente, type ControlEmpleado } from "./control-client";

// Control en vivo (2026-12-03, pedido de Ariel): proceso de proyectos y
// ejecución de obra. Proyectos/obras/adjuntos viven en la misma Firestore
// del tablero (colecciones ctlProyectos, ctlObras, ctlAdjuntos); clientes y
// empleados salen de PayFlow (Mongo), igual que el selector de cliente de
// Proyectos (/pipeline).
export default async function ControlPage() {
  const session = await requireModuleAccess("control");
  await connectDB();

  const [clientesDocs, empleadosDocs] = await Promise.all([
    Client.find({}).select("nombre cuit").sort({ nombre: 1 }).lean(),
    Employee.find({ active: true }).select("nombre apellido dni cuit").sort({ apellido: 1, nombre: 1 }).lean(),
  ]);

  const clientes: ControlCliente[] = clientesDocs.map((c) => ({
    id: c._id.toString(),
    nombre: c.nombre,
    cuit: c.cuit ?? "",
  }));
  const empleados: ControlEmpleado[] = empleadosDocs.map((e) => ({
    id: e._id.toString(),
    nombre: e.nombre,
    apellido: e.apellido,
    dni: e.dni ?? "",
    cuit: e.cuit ?? "",
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Control en vivo</h1>
        <p className="text-sm text-muted-foreground">
          Proceso de cada proyecto (de ingeniería al cobro) y ejecución de obra. En vivo para todo el equipo.
        </p>
      </div>
      <ControlClient
        clientes={clientes}
        empleados={empleados}
        usuario={session.user.name ?? session.user.email ?? "Usuario"}
      />
    </div>
  );
}
