import "dotenv/config";
import { connectDB } from "@/lib/db";
import { Vacacion } from "@/models/Vacacion";
import { Employee } from "@/models/Employee";
import { VACACION_COLORS } from "@/lib/vacaciones";

// Uso único (2026-12-02): carga en el Calendario de Vacaciones las fechas
// del borrador que armó Ariel (verano 2026-27). Cada persona se busca en
// Empleados por nombre (y apellido cuando hace falta, ej. Pajarito = José
// Marcelo Argüello). Si no aparece, o aparece más de uno, se saltea y se
// avisa — se carga a mano desde la pantalla. Quien ya tenga ficha se
// saltea, así que correrlo dos veces no duplica nada.
//   npx tsx src/scripts/cargar-vacaciones-iniciales.ts          → solo informa
//   npx tsx src/scripts/cargar-vacaciones-iniciales.ts --apply  → aplica

type Inicial = {
  apodo: string;
  nombre: RegExp;
  apellido?: RegExp;
  periodos: { desde: string; hasta: string }[];
};

const INICIALES: Inicial[] = [
  { apodo: "Lionel", nombre: /^lionel/i, periodos: [{ desde: "2027-01-25", hasta: "2027-02-05" }] },
  {
    apodo: "Pajarito",
    nombre: /^jos[eé]\s+marcelo/i,
    apellido: /^arg[uü]ello/i,
    periodos: [{ desde: "2027-01-01", hasta: "2027-01-15" }],
  },
  { apodo: "Ariel", nombre: /^ariel/i, apellido: /^videla/i, periodos: [{ desde: "2027-02-15", hasta: "2027-02-28" }] },
  {
    apodo: "Flor",
    nombre: /^mar[ií]a\s+florencia/i,
    apellido: /^azcona/i,
    periodos: [{ desde: "2027-02-01", hasta: "2027-02-15" }] },
  { apodo: "Fran", nombre: /^fran/i, periodos: [{ desde: "2026-12-21", hasta: "2026-12-24" }] },
  { apodo: "Cristian", nombre: /^cristian/i, periodos: [{ desde: "2027-02-15", hasta: "2027-02-28" }] },
  {
    apodo: "Sofi",
    nombre: /^sof/i,
    periodos: [
      { desde: "2026-12-17", hasta: "2026-12-24" },
      { desde: "2027-02-23", hasta: "2027-02-26" },
    ],
  },
  // Tanque todavía no tiene fechas: se crea la ficha vacía para que ya
  // figure con su color y se le carguen los días desde la pantalla.
  { apodo: "Tanque", nombre: /^fabio\s+emanuel/i, apellido: /^palencia/i, periodos: [] },
];

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  console.log(apply ? "=== MODO APLICAR ===" : "=== MODO INFORME (no escribe nada) ===");

  let agregados = 0;
  for (const [i, p] of INICIALES.entries()) {
    const filtro: Record<string, unknown> = { active: true, nombre: p.nombre };
    if (p.apellido) filtro.apellido = p.apellido;
    const encontrados = await Employee.find(filtro).select("nombre apellido").lean();

    if (encontrados.length !== 1) {
      const detalle =
        encontrados.length === 0
          ? "no aparece en Empleados"
          : `hay ${encontrados.length} posibles (${encontrados.map((e) => `${e.nombre} ${e.apellido}`).join(", ")})`;
      console.log(`[${p.apodo}] ⚠ ${detalle} — se saltea, cargalo a mano desde la pantalla`);
      continue;
    }

    const emp = encontrados[0];
    const existente = await Vacacion.findOne({ employee: emp._id });
    if (existente) {
      // Fichas cargadas con la primera versión de este script, antes de
      // que existiera `apodo`: solo se les completa el apodo si está vacío.
      if (!existente.apodo) {
        console.log(`[${p.apodo}] ${emp.nombre} ${emp.apellido} ya tiene ficha — ${apply ? "se le pone" : "se le pondría"} el apodo "${p.apodo}"`);
        if (apply) {
          existente.apodo = p.apodo;
          await existente.save();
        }
      } else {
        console.log(`[${p.apodo}] ${emp.nombre} ${emp.apellido} ya tiene ficha, se saltea`);
      }
      continue;
    }

    console.log(`[${p.apodo}] → ${emp.nombre} ${emp.apellido}: ${apply ? "se agrega" : "se agregaría"}`);
    if (apply) {
      await Vacacion.create({
        employee: emp._id,
        apodo: p.apodo,
        color: VACACION_COLORS[i % VACACION_COLORS.length],
        periodos: p.periodos,
      });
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
