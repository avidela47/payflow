// Detalle de ítems de una venta (2026-12-04, pedido de Ariel): qué se
// vendió, con código, descripción, cantidad y precio unitario SIN IVA, más
// un IVA en porcentaje que da el total. Lo usan el formulario (cliente),
// las actions (servidor) y la impresión, así el cálculo es uno solo.
//
// Los precios van en la moneda de la venta (pesos o dólares). Un ítem
// puede venir de Stock → Sensores y fuentes (`sensorFuenteId`, descuenta
// stock) o ser libre (sin id, no toca stock). Luminarias no descuentan.

// Interruptor del descuento de stock (2026-12-04): Ariel primero carga
// ventas viejas cuyo stock ya está descontado a mano, así que arranca
// APAGADO. Se prende poniendo VENTAS_DESCONTAR_STOCK=1 en el .env del VPS y
// reiniciando con `pm2 restart payflow --update-env` (no hace falta build).
// Cada venta guarda en `stockDescontado` si descontó o no al crearse: las
// cargadas con el interruptor apagado nunca tocan stock, ni al editarlas ni
// al borrarlas, aunque después se prenda.
export function descontarStockActivo(): boolean {
  return process.env.VENTAS_DESCONTAR_STOCK === "1";
}

export type VentaItemInput = {
  sensorFuenteId?: string;
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
};

export const IVA_OPCIONES = [
  { value: "21", label: "21%" },
  { value: "10.5", label: "10,5%" },
  { value: "0", label: "0% / Exento" },
] as const;

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function subtotalItems(items: { cantidad: number; precioUnitario: number }[]): number {
  return round2(items.reduce((sum, it) => sum + it.cantidad * it.precioUnitario, 0));
}

// Total con IVA a partir del subtotal sin IVA.
export function totalConIva(subtotal: number, ivaPorcentaje?: number): number {
  return round2(subtotal * (1 + (ivaPorcentaje ?? 0) / 100));
}

// Parte de IVA contenida en un total que ya lo incluye.
export function ivaDentroDe(total: number, ivaPorcentaje: number): number {
  return round2((total * ivaPorcentaje) / (100 + ivaPorcentaje));
}

// Resumen corto para la lista de Ventas: "2× LRS-50-12, 1× SD-350B-24".
export function resumenItems(items: { codigo: string; descripcion: string; cantidad: number }[], max = 3): string {
  const partes = items.map((it) => `${it.cantidad}× ${it.codigo || it.descripcion}`);
  return partes.length > max ? `${partes.slice(0, max).join(", ")} y ${partes.length - max} más` : partes.join(", ");
}
