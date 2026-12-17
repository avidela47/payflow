import { connectDB } from "@/lib/db";
import { Client } from "@/models/Client";
import { getNextSequence } from "@/models/Counter";
import type { PortalCliente } from "@/lib/web-portal-tipos";

// Clientes registrados en la web → Clientes de PayFlow (2026-12-17, Ariel:
// "que el registro de la web se agregue a PayFlow", con los campos que ya
// pide la web; el resto se completa acá a mano).
//
// Solo cuentas de cliente con el email confirmado. Para no duplicar los
// clientes que ya estaban cargados a mano, antes de crear se busca uno
// existente sin cuenta web ligada: primero por CUIT, después por nombre.
// Si aparece, se liga (webUserId) y solo se completan email/teléfono si
// estaban vacíos: nunca se pisa lo que se cargó en PayFlow.

export type ClienteLigado = { id: string; codigo: string; nombre: string; creado: boolean };

const soloDigitos = (v?: string) => (v || "").replace(/\D/g, "");
const nombreDe = (c: PortalCliente) => (c.empresa || c.username).trim().toUpperCase();

function isDuplicateKeyError(err: unknown): err is { keyPattern?: Record<string, unknown> } {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}

export async function vincularClientesWeb(clientes: PortalCliente[]): Promise<Map<string, ClienteLigado>> {
  await connectDB();
  const ligados = new Map<string, ClienteLigado>();

  const existentes = await Client.find({}).select("codigo nombre cuit email telefono webUserId").lean();
  for (const c of existentes) {
    if (c.webUserId) ligados.set(c.webUserId, { id: c._id.toString(), codigo: c.codigo, nombre: c.nombre, creado: false });
  }

  const libres = existentes.filter((c) => !c.webUserId);
  const porCuit = new Map<string, (typeof libres)[number]>();
  const porNombre = new Map<string, (typeof libres)[number]>();
  for (const c of libres) {
    const d = soloDigitos(c.cuit);
    if (d.length === 11 && !porCuit.has(d)) porCuit.set(d, c);
    porNombre.set(c.nombre.trim().toUpperCase(), c);
  }

  const pendientes = clientes.filter((c) => c.role === "user" && c.emailVerified && !ligados.has(c.id));

  for (const web of pendientes) {
    const nombre = nombreDe(web);
    if (!nombre) continue;
    const cuitDig = soloDigitos(web.cuit);
    const match = (cuitDig.length === 11 && porCuit.get(cuitDig)) || porNombre.get(nombre);

    try {
      if (match) {
        const set: Record<string, string> = { webUserId: web.id };
        if (!match.email && web.email) set.email = web.email;
        if (!match.telefono && web.telefono) set.telefono = web.telefono;
        if (!match.cuit && web.cuit) set.cuit = web.cuit;
        // El filtro evita pisar un vínculo hecho en paralelo.
        const r = await Client.updateOne({ _id: match._id, webUserId: { $exists: false } }, { $set: set });
        if (r.modifiedCount === 1) {
          ligados.set(web.id, { id: match._id.toString(), codigo: match.codigo, nombre: match.nombre, creado: false });
        }
        porCuit.delete(cuitDig);
        porNombre.delete(match.nombre.trim().toUpperCase());
        continue;
      }

      const seq = await getNextSequence("client");
      const codigo = `CLI-${String(seq).padStart(3, "0")}`;
      const creado = await Client.create({
        codigo,
        nombre,
        razonSocial: web.empresa ? web.empresa.trim().toUpperCase() : undefined,
        cuit: web.cuit || undefined,
        telefono: web.telefono || undefined,
        email: web.email,
        contacto: web.empresa ? web.username : undefined,
        notas: "Alta automática desde el portal de clientes de la web.",
        webUserId: web.id,
      });
      ligados.set(web.id, { id: creado._id.toString(), codigo, nombre, creado: true });
    } catch (err) {
      // Otro request lo ligó/creó al mismo tiempo, o el nombre ya existe con
      // otra cuenta web ligada: no se duplica, queda para revisar a mano.
      if (!isDuplicateKeyError(err)) console.error("[portal-web] vincular cliente", web.id, err);
    }
  }

  return ligados;
}
