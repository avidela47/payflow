import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Configuracion, type IConfiguracion } from "@/models/Configuracion";

// Documento único — se crea la primera vez que se lee o se guarda (no
// hay alta manual, ver models/Configuracion.ts). Devuelve el documento de
// Mongoose (no el plain interface) a propósito — actions.ts necesita
// poder llamar .save() sobre el resultado.
export async function obtenerConfiguracion(): Promise<mongoose.HydratedDocument<IConfiguracion>> {
  await connectDB();
  let config = await Configuracion.findOne();
  if (!config) {
    config = await Configuracion.create({ stockMinimoFabricacion: 0 });
  }
  return config;
}

// Usado por ordenes/actions.ts (calcularAFabricar) para saber cuánto
// stock de Luminaria FABRICADA no se puede tocar al cubrir un pedido
// nuevo. 0 (default) = sin piso, comportamiento de siempre.
export async function obtenerStockMinimoFabricacion(): Promise<number> {
  const config = await obtenerConfiguracion();
  return config.stockMinimoFabricacion;
}
