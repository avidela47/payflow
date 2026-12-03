import "dotenv/config";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

// 2026-12-03: Control en vivo va en PROYECTOS, arriba de Weeklys. Como
// restrictedModules es una lista de BLOQUEO, un moduleKey nuevo queda visible
// para todos. Este script le da a "control" el MISMO acceso que tiene hoy
// Weeklys: quien tiene Weeklys bloqueado, también queda sin Control en vivo.
//   npx tsx src/scripts/ocultar-control.ts           → solo informa
//   npx tsx src/scripts/ocultar-control.ts --apply   → aplica

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  const users = await User.find({});
  let cambiados = 0;
  for (const u of users) {
    const usuario = u.email.toLowerCase();
    const sinWeeklys = u.restrictedModules.includes("weeklys");
    const sinControl = u.restrictedModules.includes("control");
    if (sinWeeklys === sinControl) {
      console.log(`[${usuario}] ${sinControl ? "ya oculto" : "con acceso, OK"}`);
      continue;
    }
    console.log(`[${usuario}] ${sinWeeklys ? (apply ? "se oculta" : "se ocultaría") : apply ? "se desbloquea" : "se desbloquearía"}`);
    if (apply) {
      u.restrictedModules = sinWeeklys
        ? [...u.restrictedModules, "control"]
        : u.restrictedModules.filter((m) => m !== "control");
      await u.save();
      cambiados++;
    }
  }
  console.log(`\nResumen: ${cambiados} usuarios cambiados.`);
  if (!apply) console.log("Si está todo bien, corré de nuevo con --apply.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
