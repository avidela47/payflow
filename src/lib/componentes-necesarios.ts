import { connectDB } from "@/lib/db";
import { Receta } from "@/models/Receta";

// 2026-12-01, pedido de Ariel: quiere ver, en la OT (antes de ejecutarla),
// en el Proyecto de fábrica y en la pantalla kiosco, qué componentes
// (Receta/BOM) hacen falta para las luminarias que se van a construir —
// para poder sumarlo a lo que ya necesita la planta. Esto es SOLO una
// lectura/cálculo: no descuenta stock ni toca nada, a diferencia de
// ejecutarFabricacion (lib/fabricacion.ts), que es el único lugar que
// efectivamente descuenta. Acá se puede llamar las veces que haga falta,
// incluso en el polling del kiosco.
//
// Explícitamente scopeado a "esta OT/Proyecto" (confirmado con Ariel): NO
// agrega ni suma contra otros proyectos abiertos de la planta — cada
// llamado recibe solo los ítems de un único OT/Proyecto.
export type ComponenteNecesario = {
  componenteId: string;
  codigoComponente: string;
  descripcionComponente: string;
  cantidadNecesaria: number;
};

export type ModeloSinReceta = { modelo: string; cantidad: number };

export type ComponentesNecesariosResult = {
  componentes: ComponenteNecesario[];
  modelosSinReceta: ModeloSinReceta[];
};

/**
 * Dado un conjunto de modelos (código de luminaria FABRICADA) y la
 * cantidad a construir de cada uno, devuelve los componentes de Receta
 * necesarios, sumados entre todos los modelos que compartan un mismo
 * componente. Los modelos sin Receta activa se devuelven aparte en
 * `modelosSinReceta` en vez de fallar — no todas las luminarias que
 * aparecen en una OT/Proyecto tienen necesariamente una Receta cargada.
 */
export async function calcularComponentesNecesarios(
  items: { modelo: string; cantidad: number }[]
): Promise<ComponentesNecesariosResult> {
  await connectDB();

  const porComponente = new Map<string, ComponenteNecesario>();
  const modelosSinReceta: ModeloSinReceta[] = [];

  for (const { modelo, cantidad } of items) {
    if (!modelo || !cantidad || cantidad <= 0) continue;

    const receta = await Receta.findOne({ codigo: modelo.trim().toUpperCase(), activa: true }).lean();
    if (!receta) {
      modelosSinReceta.push({ modelo, cantidad });
      continue;
    }

    for (const comp of receta.componentes) {
      const necesario = comp.cantidad * cantidad;
      const key = comp.componenteId.toString();
      const existente = porComponente.get(key);
      if (existente) {
        existente.cantidadNecesaria += necesario;
      } else {
        porComponente.set(key, {
          componenteId: key,
          codigoComponente: comp.codigoComponente,
          descripcionComponente: comp.descripcionComponente,
          cantidadNecesaria: necesario,
        });
      }
    }
  }

  return {
    componentes: Array.from(porComponente.values()).sort((a, b) =>
      a.codigoComponente.localeCompare(b.codigoComponente)
    ),
    modelosSinReceta,
  };
}
