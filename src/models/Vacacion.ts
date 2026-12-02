import mongoose, { Schema, models, model, Model } from "mongoose";

// Calendario de Vacaciones (2026-12-02, pedido de Ariel): una ficha por
// empleado (ligada a Empleados, una sola por persona) con su color y uno o
// más períodos de vacaciones. Compartido entre todos los usuarios con
// acceso al módulo (no es privado como Calendario o Notas): la idea es que
// todos vean quién falta cada día.
//
// Las fechas se guardan como texto "YYYY-MM-DD", no como Date: son días
// enteros, sin hora, y así no hay ningún corrimiento por zona horaria entre
// el VPS (UTC) y el navegador (Argentina). Además se ordenan bien como texto.
export interface IVacacionPeriodo {
  desde: string;
  hasta: string;
}

export interface IVacacion {
  _id: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId;
  // Cómo se lo nombra en el calendario (ej. "Pajarito", "Flor"). Opcional:
  // si está vacío se usa el primer nombre de Empleados.
  apodo?: string;
  color: string;
  periodos: IVacacionPeriodo[];
  createdAt: Date;
}

const PeriodoSchema = new Schema<IVacacionPeriodo>(
  {
    desde: { type: String, required: true },
    hasta: { type: String, required: true },
  },
  { _id: false }
);

const VacacionSchema = new Schema<IVacacion>(
  {
    employee: { type: Schema.Types.ObjectId, ref: "Employee", required: true, unique: true },
    apodo: { type: String, trim: true },
    color: { type: String, required: true },
    periodos: { type: [PeriodoSchema], default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Vacacion =
  (models.Vacacion as Model<IVacacion>) || model<IVacacion>("Vacacion", VacacionSchema);
