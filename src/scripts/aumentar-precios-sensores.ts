import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { connectDB } from "@/lib/db";
import { SensorFuente } from "@/models/SensorFuente";

// 2026-12-02, Ariel: aumentar 20% (precio × 1.2) en Stock → Sensores y
// Fuentes, SALVO:
//   - tipo "fuente"
//   - marca Mean Well (no hay campo marca: se busca "mean well" /
//     "meanwell" / "mean-well" en código, descripción, proveedor y notas)
//   - precio en 0 o vacío (queda igual)
//
//   npx tsx src/scripts/aumentar-precios-sensores.ts             → solo informa
//   npx tsx src/scripts/aumentar-precios-sensores.ts --apply     → aplica
//   npx tsx src/scripts/aumentar-precios-sensores.ts --revertir backups/<archivo>.json
//
// Antes de aplicar guarda los precios viejos en backups/ para poder volver
// atrás. Si ya existe el backup de hoy, NO aplica de nuevo (evita que un
// segundo --apply deje los precios × 1.44).

const FACTOR = 1.2;
const MEAN_WELL = /mean[\s\-_]*well/i;

const redondear = (n: number) => Math.round(n * 100) / 100;

async function revertir(archivo: string) {
  const items: { id: string; codigo: string; antes: number; despues: number }[] = JSON.parse(
    fs.readFileSync(archivo, "utf8")
  );
  let n = 0;
  for (const it of items) {
    const r = await SensorFuente.updateOne({ _id: it.id, precio: it.despues }, { $set: { precio: it.antes } });
    if (r.modifiedCount) n++;
    else console.log(`[${it.codigo}] no se revierte: el precio ya no es ${it.despues} (lo cambió alguien después)`);
  }
  console.log(`Revertidos ${n} de ${items.length}.`);
}

async function main() {
  await connectDB();
  const iRev = process.argv.indexOf("--revertir");
  if (iRev !== -1) {
    await revertir(process.argv[iRev + 1]);
    process.exit(0);
  }

  const apply = process.argv.includes("--apply");
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  const todos = await SensorFuente.find({}).sort({ tipo: 1, codigo: 1 }).lean();
  const aumentar: { id: string; codigo: string; antes: number; despues: number }[] = [];
  let fuentes = 0, meanWell = 0, sinPrecio = 0;

  for (const s of todos) {
    const texto = [s.codigo, s.descripcion, s.proveedor, s.notas].join(" ");
    const etiqueta = `[${s.codigo}] ${s.descripcion} (${s.tipo})`;
    if (s.tipo === "fuente") { fuentes++; console.log(`  igual  ${etiqueta} — es fuente`); continue; }
    if (MEAN_WELL.test(texto)) { meanWell++; console.log(`  igual  ${etiqueta} — Mean Well`); continue; }
    if (!s.precio || s.precio <= 0) { sinPrecio++; console.log(`  igual  ${etiqueta} — sin precio`); continue; }
    const despues = redondear(s.precio * FACTOR);
    aumentar.push({ id: s._id.toString(), codigo: s.codigo, antes: s.precio, despues });
    console.log(`  +20%   ${etiqueta}: ${s.precio} → ${despues}`);
  }

  console.log(`\nTotal ${todos.length}: ${aumentar.length} aumentan, ${fuentes} fuentes, ${meanWell} Mean Well, ${sinPrecio} sin precio.`);

  if (!apply) {
    console.log("Revisá la lista. Si está bien, corré de nuevo con --apply.");
    process.exit(0);
  }

  const dir = path.resolve("backups");
  fs.mkdirSync(dir, { recursive: true });
  const hoy = new Date().toISOString().slice(0, 10);
  const archivo = path.join(dir, `precios-sensores-${hoy}.json`);
  if (fs.existsSync(archivo)) {
    console.log(`\n⛔ Ya existe ${archivo}: el aumento de hoy ya se aplicó. No hago nada para no aumentar dos veces.`);
    process.exit(1);
  }
  fs.writeFileSync(archivo, JSON.stringify(aumentar, null, 2));

  let n = 0;
  for (const it of aumentar) {
    const r = await SensorFuente.updateOne({ _id: it.id, precio: it.antes }, { $set: { precio: it.despues } });
    if (r.modifiedCount) n++;
  }
  console.log(`\nAplicado: ${n} precios aumentados. Backup en ${archivo}`);
  console.log(`Para volver atrás: npx tsx src/scripts/aumentar-precios-sensores.ts --revertir ${path.relative(process.cwd(), archivo)}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
