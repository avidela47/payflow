import "dotenv/config";
import { connectDB } from "@/lib/db";
import { OrdenTrabajo } from "@/models/OrdenTrabajo";

// Script de una sola vez (2026-12-01, pedido de Ariel): mismo caso que
// mayuscula-razonsocial-presupuestos.ts, ahora para Orden de Trabajo. El
// razonSocial de las OT ya cargadas queda como se haya escrito en su
// momento (en general copiado del Cliente, que antes se guardaba en
// minúscula) — esto lo corrige. Las OT que se creen de acá en más ya
// salen bien solas (fix en ordenes/actions.ts).
//
// Transformación simple y determinística (string.toUpperCase()), sin nada
// ambiguo que confirmar a mano.
//
//   npx tsx src/scripts/mayuscula-razonsocial-ordenes.ts            → solo informa
//   npx tsx src/scripts/mayuscula-razonsocial-ordenes.ts --apply     → aplica

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();

  console.log(apply ? "=== MODO APLICAR (va a escribir cambios) ===" : "=== MODO INFORME (no escribe nada) ===");
  console.log("");

  const items = await OrdenTrabajo.find({}).select("numero razonSocial").lean();

  let aCambiar = 0;
  for (const item of items) {
    const actual = item.razonSocial ?? "";
    const nueva = actual.toUpperCase();
    if (actual === nueva) continue;

    aCambiar++;
    console.log(`[${item.numero}] "${actual}" → "${nueva}"`);

    if (apply) {
      await OrdenTrabajo.updateOne({ _id: item._id }, { $set: { razonSocial: nueva } });
    }
  }

  console.log("");
  console.log(`Resumen: ${items.length} órdenes revisadas, ${aCambiar} ${apply ? "actualizadas" : "para actualizar"}.`);
  if (!apply) {
    console.log("Esto fue solo el informe. Si está todo bien, corré de nuevo con --apply para aplicar.");
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
