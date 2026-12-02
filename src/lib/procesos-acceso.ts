import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { User } from "@/models/User";

// Acceso al Mapa de Procesos mirando restrictedModules en la BASE, no solo
// en la sesión: "procesos" es un moduleKey nuevo y el JWT de quien ya
// estaba logueado antes de correr scripts/ocultar-procesos.ts no lo trae
// (mismo motivo que lib/vacaciones-acceso.ts).
async function bloqueadoEnBase(userId: string) {
  await connectDB();
  const user = await User.findById(userId).select("restrictedModules active").lean();
  return !user || !user.active || (user.restrictedModules ?? []).includes("procesos");
}

export async function requireProcesosPage() {
  const session = await requireModuleAccess("procesos");
  if (await bloqueadoEnBase(session.user.id)) redirect("/");
  return session;
}

// Para la ruta /api/procesos: devuelve la sesión si puede usar el módulo,
// o null si no.
export async function sesionConProcesos() {
  const session = await getSession();
  if (!session?.user) return null;
  if (session.user.restrictedModules?.includes("procesos")) return null;
  if (await bloqueadoEnBase(session.user.id)) return null;
  return session;
}
