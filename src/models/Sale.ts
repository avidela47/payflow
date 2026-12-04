import mongoose, { Schema, models, model, Model } from "mongoose";

// Ítem vendido (2026-12-04). Precio unitario SIN IVA, en la moneda de la
// venta. `sensorFuente` solo si salió de Stock → Sensores y fuentes (ese
// ítem descuenta stock); si es null es un ítem libre.
export interface ISaleItem {
  sensorFuente?: mongoose.Types.ObjectId | null;
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
}

export interface ISale {
  _id: mongoose.Types.ObjectId;
  client: mongoose.Types.ObjectId;
  saleDate: Date;
  paymentMethod?: string;
  expectedCollectionDate?: Date;
  collected: boolean;
  collectedDate?: Date;
  amount: number;
  currency: "ARS" | "USD";
  usdAmount?: number;
  exchangeRate?: number;
  remitoNumber?: string;
  invoiceNumber?: string;
  purchaseOrderNumber?: string;
  notes?: string;
  // Canal de venta: define qué desglose aplica. Es informativo — no
  // modifica `amount`, que sigue siendo el precio de venta real.
  channel: "OFICINA" | "MERCADO_LIBRE";
  // Mercado Libre — montos fijos deducidos del precio de venta.
  mlCommission?: number;
  mlShipping?: number;
  mlTaxes?: number;
  // Oficina — montos fijos deducidos del precio de venta (copiados
  // directo de la factura, en pesos — NO porcentajes) para llegar a un
  // "costo neto" informativo. Mismo mecanismo que Mercado Libre.
  profitAmount?: number;
  iibbAmount?: number;
  ivaAmount?: number;
  otherAmount?: number;
  // Detalle de lo vendido (2026-12-04). Si hay ítems, `amount`/`usdAmount`
  // se calculan: subtotal (sin IVA) + ivaPorcentaje. Las ventas viejas no
  // tienen ítems y conservan el monto cargado a mano.
  items?: ISaleItem[];
  subtotal?: number;
  ivaPorcentaje?: number;
  // true solo si al crearse descontó de Sensores y fuentes (interruptor
  // VENTAS_DESCONTAR_STOCK prendido). Si es false/ausente, nunca toca stock.
  stockDescontado?: boolean;
  createdAt: Date;
}

const SaleItemSchema = new Schema<ISaleItem>(
  {
    sensorFuente: { type: Schema.Types.ObjectId, ref: "SensorFuente", default: null },
    codigo: { type: String, default: "", trim: true },
    descripcion: { type: String, required: true, trim: true },
    cantidad: { type: Number, required: true, min: 0.01 },
    precioUnitario: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const SaleSchema = new Schema<ISale>({
  client: { type: Schema.Types.ObjectId, ref: "Client", required: true },
  saleDate: { type: Date, required: true },
  paymentMethod: String,
  expectedCollectionDate: Date,
  collected: { type: Boolean, default: false },
  collectedDate: Date,
  amount: { type: Number, required: true },
  currency: { type: String, enum: ["ARS", "USD"], default: "ARS" },
  usdAmount: Number,
  exchangeRate: Number,
  remitoNumber: String,
  invoiceNumber: String,
  purchaseOrderNumber: String,
  notes: String,
  channel: { type: String, enum: ["OFICINA", "MERCADO_LIBRE"], default: "OFICINA" },
  mlCommission: Number,
  mlShipping: Number,
  mlTaxes: Number,
  profitAmount: Number,
  iibbAmount: Number,
  ivaAmount: Number,
  otherAmount: Number,
  items: { type: [SaleItemSchema], default: undefined },
  subtotal: Number,
  ivaPorcentaje: Number,
  stockDescontado: Boolean,
  createdAt: { type: Date, default: Date.now },
});

SaleSchema.index({ saleDate: -1 });
SaleSchema.index({ client: 1 });

export const Sale = (models.Sale as Model<ISale>) || model<ISale>("Sale", SaleSchema);