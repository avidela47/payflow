import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { getSession, requireModuleAccess } from "@/lib/auth";
import { User } from "@/models/User";

// Acceso al Portal de clientes de la web (2026-12-17, Ariel: lo ven Ariel,
// Florencia, Candelaria y Rubén — ver scripts/ocultar-portal-web.ts).
// Se mira restrictedModules en la BASE además de la sesión: "portal-web" es
// un moduleKey nuevo y el JWT de quien ya estaba logueado puede no traerlo
// todavía (mismo criterio que lib/procesos-acceso.ts).
const MODULO = "portal-web";

async function bloqueadoEnBase(userId: string) {
  await connectDB();
  const user = await User.findById(userId).select("restrictedModules active").lean();
  return !user || !user.active || (user.restrictedModules ?? []).includes(MODULO);
}

export async function requirePortalWebPage() {
  const session = await requireModuleAccess(MODULO);
  if (await bloqueadoEnBase(session.user.id)) redirect("/");
  return session;
}

// Para server actions y rutas /api: la sesión si puede usar el módulo, o null.
export async function sesionConPortalWeb() {
  const session = await getSession();
  if (!session?.user) return null;
  if (session.user.restrictedModules?.includes(MODULO)) return null;
  if (await bloqueadoEnBase(session.user.id)) return null;
  return session;
}

// Nombre que queda en la web como autor de respuestas y cambios de estado.
export function nombreActor(session: { user: { name?: string | null; email?: string | null } }) {
  return session.user.name || session.user.email || "ITELSA";
}
