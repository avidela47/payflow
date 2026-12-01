import "dotenv/config";
import { connectDB } from "@/lib/db";
import { OrdenTrabajo } from "@/models/OrdenTrabajo";
import { Proyecto } from "@/models/Proyecto";
import { ProyectoAvance, type IProyectoAvance } from "@/models/ProyectoAvance";
import { Remito } from "@/models/Remito";
import { Recibo } from "@/models/Recibo";

// Script de uso puntual (2026-12-01, pedido de Ariel: cargó la OT-2026-0008
// con un código de luminaria mal escrito, la ejecutó, y ahora necesita
// borrarla para recrearla bien). NO es lo mismo que "Borrar" en la UI de
// /ordenes (que solo deja borrar en PENDIENTE, sin ejecutar) — esto entra
// directo a la base, así que antes de borrar nada el script INFORMA todo
// lo que está atado a la OT, y se niega a borrar si encuentra algo que no
// es seguro deshacer solo:
//   - Si el Proyecto de fábrica que generó esta OT ya tiene algún
//     ProyectoAvance (= se llegó a cargar producción real: se descontó
//     stock de Componentes y se sumó stock de Luminaria FABRICADA) — eso
//     ya no se deshace borrando el Proyecto, hay que revisarlo a mano.
//   - Si hay algún Remito o Recibo que ya referencia esta OT.
// Si no hay nada de eso, borra el Proyecto (si existe) y la OT.
//
//   npx tsx src/scripts/eliminar-ot-codigo-incorrecto.ts OT-2026-0008            → solo informa
//   npx tsx src/scripts/eliminar-ot-codigo-incorrecto.ts OT-2026-0008 --apply     → borra si da seguro

async function main() {
  const numero = process.argv[2];
  const apply = process.argv.includes("--apply");

  if (!numero) {
    console.error("Uso: npx tsx src/scripts/eliminar-ot-codigo-incorrecto.ts <numeroOT> [--apply]");
    process.exit(1);
  }

  await connectDB();

  const orden = await OrdenTrabajo.findOne({ numero });
  if (!orden) {
    console.error(`No se encontró ninguna OT con número "${numero}".`);
    process.exit(1);
  }

  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no borra nada) ===");
  console.log("");
  console.log(`OT ${orden.numero} — ${orden.razonSocial}`);
  console.log(`  estado: ${orden.estado} | ejecutada: ${orden.ejecutada}`);
  console.log("  líneas:");
  for (const l of orden.lineas) {
    console.log(`    - ${l.codigoLuminaria} x${l.cantidad} — ${l.descripcion}`);
  }

  let proyecto = null;
  let avances: IProyectoAvance[] = [];
  if (orden.proyectoFabricaId) {
    proyecto = await Proyecto.findById(orden.proyectoFabricaId);
    if (proyecto) {
      console.log("");
      console.log(`  Proyecto generado: ${proyecto.numero} (estado: ${proyecto.estado})`);
      for (const it of proyecto.items) {
        console.log(`    - ${it.modelo}: completado ${it.cantidadCompletada}/${it.cantidadSolicitada}`);
      }
      avances = await ProyectoAvance.find({ proyectoId: proyecto._id });
      console.log(`  Avances de producción cargados: ${avances.length}`);
      for (const a of avances) {
        console.log(`    - ${a.modelo} x${a.cantidad} por ${a.operario} (${a.createdAt.toISOString()})`);
      }
    } else {
      console.log("");
      console.log("  (La OT tiene proyectoFabricaId pero ese Proyecto ya no existe — nada que borrar ahí.)");
    }
  } else {
    console.log("");
    console.log("  No generó ningún Proyecto de fábrica (todo se cubrió con stock existente).");
  }

  const remitos = await Remito.find({ ordenTrabajoId: orden._id }).select("numero").lean();
  const recibos = await Recibo.find({ ordenTrabajoId: orden._id }).select("numero").lean();
  console.log("");
  console.log(
    `  Remitos que referencian esta OT: ${remitos.length}` +
      (remitos.length ? ` — ${remitos.map((r) => r.numero).join(", ")}` : "")
  );
  console.log(
    `  Recibos que referencian esta OT: ${recibos.length}` +
      (recibos.length ? ` — ${recibos.map((r) => r.numero).join(", ")}` : "")
  );

  const tieneAvances = avances.length > 0;
  const tieneDocumentos = remitos.length > 0 || recibos.length > 0;

  console.log("");
  if (tieneAvances || tieneDocumentos) {
    console.log("NO ES SEGURO BORRAR AUTOMÁTICAMENTE:");
    if (tieneAvances) {
      console.log(
        "  - Ya hay producción real cargada contra el Proyecto (se descontó stock de Componentes y se" +
          " sumó stock de Luminaria FABRICADA). Borrar el Proyecto sin revertir eso a mano dejaría el stock mal."
      );
    }
    if (tieneDocumentos) {
      console.log("  - Hay Remito(s) y/o Recibo(s) que ya referencian esta OT.");
    }
    console.log("No se borró nada. Revisá esto antes de forzar algo a mano.");
    process.exit(0);
  }

  console.log("Está limpio: no hay avances de producción cargados ni Remito/Recibo enganchados a esta OT.");
  if (!apply) {
    console.log("Esto fue solo el informe. Si está todo bien, corré de nuevo con --apply para borrar la OT y su Proyecto.");
    process.exit(0);
  }

  if (proyecto) {
    await Proyecto.deleteOne({ _id: proyecto._id });
    console.log(`Proyecto ${proyecto.numero} borrado.`);
  }
  await OrdenTrabajo.deleteOne({ _id: orden._id });
  console.log(`OT ${orden.numero} borrada.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
