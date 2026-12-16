import "dotenv/config";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

// 2026-12-16, Ariel: Sofía tiene que ver COMERCIAL > Licitaciones (el módulo
// se mudó de Finanzas a Comercial ese día). restrictedModules es una lista de
// BLOQUEO: alcanza con sacarle "licitaciones". No toca contraseña ni otros módulos.
//   npx tsx src/scripts/sofia-licitaciones.ts           → solo informa
//   npx tsx src/scripts/sofia-licitaciones.ts --apply   → aplica

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  const u = await User.findOne({ email: "sofia" });
  if (!u) {
    console.log('No existe el usuario "sofia" en esta base. No se hizo nada.');
    process.exit(1);
  }
  console.log(`Usuario: ${u.name} (${u.email}), rol ${u.role}, activo: ${u.active}`);
  console.log(`Bloqueado hoy: ${u.restrictedModules.join(", ") || "nada"}`);

  if (!u.restrictedModules.includes("licitaciones")) {
    console.log("Ya tiene acceso a Licitaciones. Nada que hacer.");
    process.exit(0);
  }
  console.log(apply ? "Se habilita Licitaciones." : "Se habilitaría Licitaciones.");
  if (apply) {
    u.restrictedModules = u.restrictedModules.filter((m) => m !== "licitaciones");
    await u.save();
    console.log("Listo. Sofía tiene que cerrar sesión y volver a entrar para verlo.");
  } else {
    console.log("Si está todo bien, corré de nuevo con --apply.");
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
