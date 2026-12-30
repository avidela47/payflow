// Fechas siempre en día/mes/año, sin depender del idioma del navegador ni de
// Windows. Todo lo que se guarda sigue siendo ISO (aaaa-mm-dd).

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * "2026-03-05" (o un ISO con hora) -> "05/03/2026". Trabaja sobre el texto:
 * pasar una fecha sin hora por `new Date()` la toma como medianoche UTC, que en
 * Argentina todavía es el día anterior.
 */
export function formatFechaISO(iso?: string | null, vacio = "—"): string {
  if (!iso) return vacio;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** "5/3/2026" -> "2026-03-05". Devuelve "" si está incompleta o no existe. */
export function parseFecha(texto: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return "";
  const [d, mes, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < MIN_YEAR || y > MAX_YEAR) return "";
  const fecha = new Date(Date.UTC(y, mes - 1, d));
  if (fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== d) return "";
  return `${y}-${pad(mes)}-${pad(d)}`;
}

/** Al terminar de escribir: completa el año de dos dígitos ("5/3/26"). */
export function completarFecha(texto: string): string {
  const corto = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(texto.trim());
  const iso = parseFecha(corto ? `${corto[1]}/${corto[2]}/20${corto[3]}` : texto);
  return iso ? formatFechaISO(iso) : texto.trim();
}

/**
 * Da forma a lo que se va escribiendo y agrega las barras solas.
 * `alFinal` = el cursor está al final; si está en el medio solo se limpian los
 * caracteres inválidos, para no mover el cursor mientras se corrige.
 */
export function enmascararFecha(texto: string, previo: string, alFinal: boolean): string {
  const pegado = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  if (pegado) return `${pegado[3]}/${pegado[2]}/${pegado[1]}`;

  const limpio = texto.replace(/[.\-\s]/g, "/").replace(/[^\d/]/g, "");
  if (!alFinal || limpio.length < previo.length) return limpio.slice(0, 10);

  const partes = [""];
  for (const c of limpio) {
    const i = partes.length - 1;
    if (c === "/") {
      if (partes[i] && i < 2) {
        partes[i] = partes[i].padStart(2, "0");
        partes.push("");
      }
    } else if (partes[i].length < (i === 2 ? 4 : 2)) {
      partes[i] += c;
      if (i < 2 && partes[i].length === 2) partes.push("");
    }
  }
  return partes.join("/");
}

/** Mensaje de error del campo, o "" si está bien. */
export function errorFecha(texto: string, min?: string, max?: string): string {
  if (!texto.trim()) return "";
  const iso = parseFecha(texto);
  if (!iso) return "Escribí la fecha como día/mes/año, por ejemplo 05/03/2026.";
  if (min && iso < min) return `La fecha no puede ser anterior al ${formatFechaISO(min)}.`;
  if (max && iso > max) return `La fecha no puede ser posterior al ${formatFechaISO(max)}.`;
  return "";
}

/** Abre el calendario nativo de un <input type="date">. */
export function abrirCalendario(input: HTMLInputElement) {
  try {
    input.showPicker();
  } catch {
    input.focus();
    input.click();
  }
}
