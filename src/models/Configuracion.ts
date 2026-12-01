import mongoose, { Schema, models, model, Model } from "mongoose";

// Configuración global de PayFlow — documento único (singleton), sin
// catálogo ni alta/baja, para ajustes puntuales que necesitan quedar
// editables desde una pantalla sin pedirme un deploy cada vez que
// cambian. Empieza con uno solo: stockMinimoFabricacion (pedido de
// Ariel, 2026-12-01 — ver lib/configuracion.ts y la pantalla
// /configuracion). Si en el futuro se suma otro ajuste global, va de
// campo nuevo acá, no de colección nueva.
export interface IConfiguracion {
  _id: mongoose.Types.ObjectId;
  // Piso de stock de Luminaria FABRICADA que nunca se usa para cubrir un
  // pedido nuevo — solo el excedente por encima de este número cuenta
  // como "disponible" al ejecutar una OT; lo que falta para completar la
  // cantidad pedida se manda a fabricar igual, aunque el stock total ya
  // alcanzara. Mismo número para toda luminaria FABRICADA (no por
  // modelo). No afecta stock NACIONAL/IMPORTADA (comprado), que se sigue
  // usando entero. 0 = comportamiento de siempre (usa todo el stock
  // disponible, sin piso).
  stockMinimoFabricacion: number;
  updatedAt: Date;
}

const ConfiguracionSchema = new Schema<IConfiguracion>(
  {
    stockMinimoFabricacion: { type: Number, default: 0, min: 0 },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const Configuracion =
  (models.Configuracion as Model<IConfiguracion>) ||
  model<IConfiguracion>("Configuracion", ConfiguracionSchema);
