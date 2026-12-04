import "dotenv/config";
import { connectDB } from "@/lib/db";
import { User, RESTRICTABLE_MODULES } from "@/models/User";

// 2026-12-04, pedido de Ariel: sacarle todos los accesos a Meli/Melina.
// No borra la cuenta (se conserva el historial): la desactiva (active=false,
// auth.ts ya rechaza el login de cuentas inactivas) y le bloquea todos los
// módulos restringibles. Idempotente: correrlo dos veces no cambia nada.
//   npx tsx src/scripts/quitar-acceso-meli.ts           → solo informa
//   npx tsx src/scripts/quitar-acceso-meli.ts --apply   → aplica
// Ojo: create-users.ts hace upsert con active:true — si Melina sigue en esa
// lista, correrlo de nuevo la reactiva.

// Cubre meli, melina, meliana (y cualquier variante que contenga "meli").
const PATRON = /meli/i;

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  const users = await User.find({
    $or: [
      { name: PATRON },
      { email: PATRON },
      { notificationEmail: PATRON },
    ],
  });

  if (users.length === 0) {
    console.log("No hay usuarios que coincidan con meli/melina/meliana.");
    process.exit(0);
  }

  const todos = [...RESTRICTABLE_MODULES];
  for (const u of users) {
    const visibles = RESTRICTABLE_MODULES.filter((m) => !u.restrictedModules.includes(m));
    console.log(
      `\n[${u._id}] name="${u.name}" usuario="${u.email}" rol=${u.role} active=${u.active}` +
        ` notificationEmail=${u.notificationEmail ?? "-"} creado=${u.createdAt?.toISOString().slice(0, 10)}`
    );
    console.log(`  Módulos con acceso hoy (${visibles.length}): ${visibles.join(", ") || "ninguno"}`);
    console.log(`  Siempre visibles (sin moduleKey): Dashboard, Agenda, Calendario, Notas`);

    const yaHecho = !u.active && visibles.length === 0;
    if (yaHecho) {
      console.log("  → ya está desactivado y sin módulos, nada que hacer");
      continue;
    }
    if (apply) {
      u.active = false;
      u.restrictedModules = todos;
      await u.save();
      console.log("  → DESACTIVADO y todos los módulos bloqueados");
    } else {
      console.log("  → se desactivaría y se le bloquearían todos los módulos");
    }
  }
  if (!apply) console.log("\nSi está todo bien, corré de nuevo con --apply.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
