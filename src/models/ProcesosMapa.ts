import mongoose, { Schema, models, model, Model } from "mongoose";

// Mapa de Procesos (2026-12-02, pedido de Ariel). El editor original era un
// HTML suelto que guardaba todo en el navegador (localStorage) como UN solo
// JSON con todos los mapas, áreas, etapas, conexiones y enlaces. En PayFlow
// se guarda ese mismo JSON tal cual, en un único documento compartido
// (key "principal"): lo ven y editan todos los que tienen acceso al módulo.
//
// `version` sube en cada guardado. El editor manda la versión que leyó y
// el guardado solo se aplica si sigue siendo la misma: si otra persona
// guardó en el medio, no se pisa su trabajo (ver /api/procesos).
export interface IProcesosMapa {
  _id: mongoose.Types.ObjectId;
  key: string;
  data: string;
  version: number;
  updatedBy?: string;
  updatedAt: Date;
}

const ProcesosMapaSchema = new Schema<IProcesosMapa>(
  {
    key: { type: String, required: true, unique: true },
    data: { type: String, required: true },
    version: { type: Number, required: true, default: 0 },
    updatedBy: { type: String },
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const ProcesosMapa =
  (models.ProcesosMapa as Model<IProcesosMapa>) ||
  model<IProcesosMapa>("ProcesosMapa", ProcesosMapaSchema, "procesos_mapas");

export const PROCESOS_KEY = "principal";
