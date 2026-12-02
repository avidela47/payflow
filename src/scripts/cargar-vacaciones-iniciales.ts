import "dotenv/config";
import { connectDB } from "@/lib/db";
import { Vacacion } from "@/models/Vacacion";
import { VACACION_COLORS } from "@/lib/vacaciones";

// Uso único (2026-12-02): carga en el módulo Calendario de Vacaciones las
// fechas del borrador que armó Ariel (verano 2026-27). Solo agrega a quien
// todavía no esté cargado por nombre, así que correrlo dos veces no
// duplica nada.
//   npx tsx src/scripts/cargar-vacaciones-iniciales.ts          → solo informa
//   npx tsx src/scripts/cargar-vacaciones-iniciales.ts --apply  → aplica

const INICIALES: { nombre: string; periodos: { desde: string; hasta: string }[] }[] = [
  { nombre: "Lionel", periodos: [{ desde: "2027-01-25", hasta: "2027-02-05" }] },
  { nombre: "Pajarito", periodos: [{ desde: "2027-01-01", hasta: "2027-01-15" }] },
  { nombre: "Ariel", periodos: [{ desde: "2027-02-15", hasta: "2027-02-28" }] },
  { nombre: "Flor", periodos: [{ desde: "2027-02-01", hasta: "2027-02-15" }] },
  { nombre: "Fran", periodos: [{ desde: "2026-12-21", hasta: "2026-12-24" }] },
  { nombre: "Cristian", periodos: [{ desde: "2027-02-15", hasta: "2027-02-28" }] },
  {
    nombre: "Sofi",
    periodos: [
      { desde: "2026-12-17", hasta: "2026-12-24" },
      { desde: "2027-02-23", hasta: "2027-02-26" },
    ],
  },
  { nombre: "Tanque", periodos: [] },
];

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  const existentes = new Set((await Vacacion.find({}).select("nombre").lean()).map((v) => v.nombre.toLowerCase()));
  let agregados = 0;

  for (const [i, p] of INICIALES.entries()) {
    if (existentes.has(p.nombre.toLowerCase())) {
      console.log(`[${p.nombre}] ya está cargado, se saltea`);
      continue;
    }
    console.log(`[${p.nombre}] ${apply ? "se agrega" : "se agregaría"} (${p.periodos.length} período/s)`);
    if (apply) {
      await Vacacion.create({ ...p, color: VACACION_COLORS[i % VACACION_COLORS.length] });
      agregados++;
    }
  }

  console.log(`\nResumen: ${agregados} agregados.`);
  if (!apply) console.log("Si está todo bien, corré de nuevo con --apply.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
