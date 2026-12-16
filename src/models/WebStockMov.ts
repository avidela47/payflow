import mongoose, { Schema, models, model, Model } from "mongoose";

// Movimientos de stock que llegan desde la web (venta pagada, cancelación).
// "ref" lo arma la web y es único por evento: si el mismo aviso llega dos
// veces (reintento), el segundo no vuelve a descontar.
export interface IWebStockMov {
  _id: mongoose.Types.ObjectId;
  ref: string;
  motivo: string;
  aplicado: boolean;
  items: { code: string; delta: number; encontrado: boolean }[];
  createdAt: Date;
}

const WebStockMovSchema = new Schema<IWebStockMov>(
  {
    ref: { type: String, required: true, unique: true },
    motivo: { type: String, default: "" },
    aplicado: { type: Boolean, default: false },
    items: [
      {
        _id: false,
        code: { type: String, required: true },
        delta: { type: Number, required: true },
        encontrado: { type: Boolean, default: false },
      },
    ],
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const WebStockMov =
  (models.WebStockMov as Model<IWebStockMov>) || model<IWebStockMov>("WebStockMov", WebStockMovSchema);
