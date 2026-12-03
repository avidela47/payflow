import { doc, setDoc } from "firebase/firestore";
import { dbProyectos } from "./firebase-proyectos";

// Colecciones de Control en vivo en la Firestore del tablero ("tablero-itelsa"),
// mismas que definió el módulo original.
export const CTL_COLS = { proy: "ctlProyectos", obras: "ctlObras", adj: "ctlAdjuntos" } as const;

// Paso 7 de las instrucciones originales (DC.crearDesdeTablero): cada proyecto
// nuevo de PROYECTOS (/pipeline) aparece solo en Control en vivo, en la etapa
// "Ingreso / Ingeniería". A diferencia del original, acá ya entra con el
// cliente de PayFlow que se eligió en el proyecto. Id fijo "cp_<id>" para que
// nunca se dupliquen fichas del mismo proyecto.
export async function crearControlDesdeProyecto(
  p: { id: string; name: string; clienteId?: string; clienteNombre?: string },
  quien: string
): Promise<void> {
  const now = Date.now();
  await setDoc(doc(dbProyectos, CTL_COLS.proy, `cp_${p.id}`), {
    id: `cp_${p.id}`,
    nombre: p.name || "Proyecto",
    clienteId: p.clienteId || null,
    clienteNombre: p.clienteNombre || "",
    origen: "ingenieria",
    origenId: p.id,
    ingresoEn: "ingenieria",
    creado: now,
    creadoPor: quien,
    actualizado: now,
    etapas: {},
    finalizado: false,
  });
}
