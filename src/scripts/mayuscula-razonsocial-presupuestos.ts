import "dotenv/config";
import { connectDB } from "@/lib/db";
import { Presupuesto } from "@/models/Presupuesto";

// Script de una sola vez (2026-12-01, pedido de Ariel): la razón social de
// Presupuestos se guardaba en minúscula a propósito (ver el comentario que
// se sacó de clientes/actions.ts). Ahora tiene que salir en MAYÚSCULA al
// imprimir, así que esto corrige los presupuestos que ya están guardados.
// Los que se creen de acá en más ya salen bien solos (fix en
// presupuestos/actions.ts — se normaliza ahí mismo, sin depender de cómo
// esté guardado el Cliente).
//
// Transformación simple y determinística (string.toUpperCase()), sin
// lectura de fotos ni nada ambiguo — no hay nada que confirmar a mano acá,
// a diferencia del recuento de Componentes.
//
//   npx tsx src/scripts/mayuscula-razonsocial-presupuestos.ts            → solo informa
//   npx tsx src/scripts/mayuscula-razonsocial-presupuestos.ts --apply     → aplica

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();

  console.log(apply ? "=== MODO APLICAR (va a escribir cambios) ===" : "=== MODO INFORME (no escribe nada) ===");
  console.log("");

  const items = await Presupuesto.find({}).select("numero razonSocial").lean();

  let aCambiar = 0;
  for (const item of items) {
    const actual = item.razonSocial ?? "";
    const nueva = actual.toUpperCase();
    if (actual === nueva) continue;

    aCambiar++;
    console.log(`[${item.numero}] "${actual}" → "${nueva}"`);

    if (apply) {
      await Presupuesto.updateOne({ _id: item._id }, { $set: { razonSocial: nueva } });
    }
  }

  console.log("");
  console.log(`Resumen: ${items.length} presupuestos revisados, ${aCambiar} ${apply ? "actualizados" : "para actualizar"}.`);
  if (!apply) {
    console.log("Esto fue solo el informe. Si está todo bien, corré de nuevo con --apply para aplicar.");
  }

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
