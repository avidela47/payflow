import "dotenv/config";
import fs from "fs";
import os from "os";
import path from "path";
import { connectDB } from "@/lib/db";
import { SensorFuente } from "@/models/SensorFuente";
import { Sale } from "@/models/Sale";
import { Purchase } from "@/models/Purchase";

// Script de uso puntual (2026-12-30, pedido de Ariel): deja Stock → Sensores
// y fuentes igual a lo que se cargó en la web (itelsasas.com).
//
//   npx tsx src/scripts/igualar-catalogo-web.ts           → solo informa
//   npx tsx src/scripts/igualar-catalogo-web.ts --apply   → lo aplica
//
// 1. Productos cargados dos veces: saca el repetido y deja el que está ligado
//    a la web. Las ventas y compras que usaban el repetido pasan al que queda.
//    Si los dos tienen stock distinto NO lo toca (salvo que el repetido esté
//    en 0) y lo informa, para revisarlo a mano.
// 2. Descripciones: pone las de la web, verificadas con el fabricante.
// 3. Códigos mal tipeados: los corrige. La web ya los espera corregidos
//    (backend/utils/payflowCodes.js), por eso se corre después de
//    actualizarla.
//
// No cambia stock ni precios. Antes de aplicar guarda una copia de lo que va a
// tocar en la carpeta del usuario. Se puede correr más de una vez.

type Repetido = { borrar: string; queda: string };
type Producto = { codigo: string; codigoNuevo?: string; descripcion: string; proveedor?: string };

const DATOS = path.resolve(process.cwd(), "src/scripts/data/igualar-catalogo-web.json");

async function pasarReferencias(de: unknown, a: unknown) {
  const filtro = { "items.sensorFuente": de };
  const cambio = { $set: { "items.$[i].sensorFuente": a } };
  const opciones = { arrayFilters: [{ "i.sensorFuente": de }] };
  await Sale.updateMany(filtro, cambio, opciones);
  await Purchase.updateMany(filtro, cambio, opciones);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const { repetidos, productos } = JSON.parse(fs.readFileSync(DATOS, "utf8")) as {
    repetidos: Repetido[];
    productos: Producto[];
  };

  await connectDB();
  const todos = await SensorFuente.find({}).lean();
  const porCodigo = new Map(todos.map((d) => [d.codigo, d]));

  const aBorrar: { viejo: (typeof todos)[number]; queda: (typeof todos)[number] }[] = [];
  const aRevisar: string[] = [];
  for (const r of repetidos) {
    const viejo = porCodigo.get(r.borrar);
    if (!viejo) continue; // ya se sacó
    const queda = porCodigo.get(r.queda) ?? porCodigo.get(productos.find((p) => p.codigo === r.queda)?.codigoNuevo ?? "");
    if (!queda) {
      aRevisar.push(`${r.borrar}: no está el que tenía que quedar (${r.queda})`);
      continue;
    }
    const stockViejo = viejo.stockActual ?? 0;
    const stockQueda = queda.stockActual ?? 0;
    if (stockViejo !== 0 && stockViejo !== stockQueda) {
      aRevisar.push(`${r.borrar} tiene stock ${stockViejo} y ${r.queda} tiene ${stockQueda}`);
      continue;
    }
    aBorrar.push({ viejo, queda });
  }

  const aCambiar: { doc: (typeof todos)[number]; set: Record<string, string> }[] = [];
  const noEstan: string[] = [];
  for (const p of productos) {
    const doc = porCodigo.get(p.codigo) ?? (p.codigoNuevo ? porCodigo.get(p.codigoNuevo) : undefined);
    if (!doc) {
      noEstan.push(p.codigo);
      continue;
    }
    const set: Record<string, string> = {};
    if (doc.descripcion !== p.descripcion) set.descripcion = p.descripcion;
    if (p.proveedor && doc.proveedor !== p.proveedor) set.proveedor = p.proveedor;
    if (p.codigoNuevo && doc.codigo !== p.codigoNuevo) {
      if (porCodigo.has(p.codigoNuevo)) aRevisar.push(`${p.codigo}: ya existe otro con el código ${p.codigoNuevo}`);
      else set.codigo = p.codigoNuevo;
    }
    if (Object.keys(set).length) aCambiar.push({ doc, set });
  }

  const conCodigo = aCambiar.filter((c) => c.set.codigo);
  console.log(`Repetidos a sacar: ${aBorrar.length}`);
  aBorrar.forEach(({ viejo, queda }) => console.log(`  ${viejo.codigo}  (queda ${queda.codigo}, stock ${queda.stockActual ?? 0})`));
  console.log(`Códigos a corregir: ${conCodigo.length}`);
  conCodigo.forEach(({ doc, set }) => console.log(`  ${doc.codigo} → ${set.codigo}`));
  console.log(`Descripciones a actualizar: ${aCambiar.filter((c) => c.set.descripcion).length}`);
  if (noEstan.length) console.log(`No están en PayFlow (se saltean): ${noEstan.join(", ")}`);
  if (aRevisar.length) console.log(`PARA REVISAR A MANO (no se tocan):\n${aRevisar.map((t) => `  ${t}`).join("\n")}`);

  if (!apply) {
    console.log("\nModo informe: no se cambió nada. Con --apply se aplica.");
    return;
  }
  if (!aBorrar.length && !aCambiar.length) {
    console.log("\nYa estaba todo igual.");
    return;
  }

  const copia = path.join(os.homedir(), `payflow-sensores-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(copia, JSON.stringify({ borrados: aBorrar, cambiados: aCambiar.map((c) => c.doc) }, null, 1), { mode: 0o600 });
  console.log(`\nCopia de seguridad: ${copia}`);

  for (const { viejo, queda } of aBorrar) {
    await pasarReferencias(viejo._id, queda._id);
    await SensorFuente.deleteOne({ _id: viejo._id });
  }
  if (aCambiar.length) {
    await SensorFuente.bulkWrite(
      aCambiar.map(({ doc, set }) => ({ updateOne: { filter: { _id: doc._id }, update: { $set: set } } }))
    );
  }
  console.log(`PayFlow actualizado: ${aBorrar.length} repetidos sacados, ${aCambiar.length} productos corregidos.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
