import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { User } from "@/models/User";

// Acceso al Calendario de Vacaciones mirando restrictedModules en la BASE,
// no solo en la sesión. Motivo (2026-12-02): "vacaciones" es un moduleKey
// nuevo y restrictedModules viaja dentro del JWT de login — a quien ya
// estaba logueado antes de que se le agregara "vacaciones" (ver
// scripts/ocultar-vacaciones.ts) la sesión vieja no lo trae, y sin este
// chequeo vería el módulo hasta volver a loguearse.
async function bloqueadoEnBase(userId: string) {
  await connectDB();
  const user = await User.findById(userId).select("restrictedModules active").lean();
  return !user || !user.active || (user.restrictedModules ?? []).includes("vacaciones");
}

export async function requireVacacionesPage() {
  const session = await requireModuleAccess("vacaciones");
  if (await bloqueadoEnBase(session.user.id)) redirect("/");
  return session;
}

export async function puedeUsarVacaciones() {
  const session = await getSession();
  if (!session?.user) return false;
  if (session.user.restrictedModules?.includes("vacaciones")) return false;
  return !(await bloqueadoEnBase(session.user.id));
}
