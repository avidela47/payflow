// Constantes del módulo Calendario de Vacaciones, separadas del modelo
// (models/Vacacion.ts) por el mismo motivo que lib/note-colors.ts: el
// componente cliente las importa, y si vinieran del modelo Next metería
// mongoose entero en el bundle del navegador.

// Paleta por persona: tonos sólidos que se leen bien con texto blanco
// encima (todos pasan contraste AA contra #fff). El primero es el azul de
// marca ITELSA.
export const VACACION_COLORS = [
  "#021530",
  "#1565C0",
  "#00796B",
  "#E65100",
  "#6A1B9A",
  "#C62828",
  "#2E7D32",
  "#AD1457",
  "#00838F",
  "#5D4037",
  "#455A64",
  "#283593",
] as const;

// Feriados nacionales que caen en la temporada de vacaciones (dic a mar).
// Los "trasladables" pueden moverse por decreto: si el Gobierno cambia
// alguno, se corrige acá a mano. Formato "YYYY-MM-DD".
export const FERIADOS: Record<string, string> = {
  "2026-12-08": "Inmaculada Concepción",
  "2026-12-25": "Navidad",
  "2027-01-01": "Año Nuevo",
  "2027-02-08": "Carnaval",
  "2027-02-09": "Carnaval",
  "2027-03-24": "Día de la Memoria",
  "2027-03-25": "Jueves Santo",
  "2027-03-26": "Viernes Santo",
  "2027-12-08": "Inmaculada Concepción",
  "2027-12-25": "Navidad",
  "2028-01-01": "Año Nuevo",
};

// A partir de cuántas personas de vacaciones el mismo día se marca el día
// en naranja (aviso de "falta gente en la fábrica").
export const ALERTA_PERSONAS = 3;
