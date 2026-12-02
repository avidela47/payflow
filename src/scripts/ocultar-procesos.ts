import "dotenv/config";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

// 2026-12-02, Ariel: el Mapa de Procesos (sección PROYECTOS) lo ven solo
// Ariel, Candelaria, Rubén, Sofía y (desde el mismo día) Florencia. Como restrictedModules es una lista de
// BLOQUEO (ver User.ts), un moduleKey nuevo queda visible para todos hasta
// que se lo agreguemos a cada usuario que NO debe verlo. Este script lo
// agrega a todos menos a esos cinco (y se lo saca a ellos si lo tuvieran).
//   npx tsx src/scripts/ocultar-procesos.ts           → solo informa
//   npx tsx src/scripts/ocultar-procesos.ts --apply   → aplica

const MODULO = "procesos";
const CON_ACCESO = ["ariel", "candelaria", "ruben", "sofia", "florencia"];

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  const users = await User.find({});
  let cambiados = 0;

  for (const u of users) {
    const usuario = u.email.toLowerCase();
    if (CON_ACCESO.includes(usuario)) {
      if (u.restrictedModules.includes(MODULO)) {
        console.log(`[${usuario}] ⚠ tiene acceso pero está bloqueado — ${apply ? "se desbloquea" : "se desbloquearía"}`);
        if (apply) {
          u.restrictedModules = u.restrictedModules.filter((m) => m !== MODULO);
          await u.save();
          cambiados++;
        }
      } else {
        console.log(`[${usuario}] con acceso, OK`);
      }
      continue;
    }

    if (u.restrictedModules.includes(MODULO)) {
      console.log(`[${usuario}] ya oculto`);
      continue;
    }
    console.log(`[${usuario}] ${apply ? "se oculta" : "se ocultaría"}`);
    if (apply) {
      u.restrictedModules = [...u.restrictedModules, MODULO];
      await u.save();
      cambiados++;
    }
  }

  const faltan = CON_ACCESO.filter((n) => !users.some((u) => u.email.toLowerCase() === n));
  if (faltan.length > 0) console.log(`\n⚠ No existe cuenta para: ${faltan.join(", ")}`);
  console.log(`\nResumen: ${cambiados} usuarios cambiados.`);
  if (!apply) console.log("Si está todo bien, corré de nuevo con --apply.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
