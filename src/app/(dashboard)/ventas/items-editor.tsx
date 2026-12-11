"use client";

import { useId } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { IVA_OPCIONES, subtotalItems, totalConIva, type VentaItemInput } from "@/lib/venta-items";

// Stock → Sensores y fuentes, para elegir ítems que descuentan stock.
export type StockOption = {
  id: string;
  codigo: string;
  descripcion: string;
  stockActual: number;
  precio: number; // U$D
};

export type ItemRow = {
  key: string;
  sensorFuenteId?: string;
  codigo: string;
  descripcion: string;
  cantidad: string;
  precio: string;
};

let seq = 0;
export function nuevaFila(parcial: Partial<ItemRow> = {}): ItemRow {
  seq += 1;
  return { key: `f${seq}`, codigo: "", descripcion: "", cantidad: "1", precio: "", ...parcial };
}

// Filas que se mandan al servidor: las que tienen al menos descripción o código.
export function filasValidas(rows: ItemRow[]): VentaItemInput[] {
  return rows
    .filter((r) => r.descripcion.trim() || r.codigo.trim())
    .map((r) => ({
      sensorFuenteId: r.sensorFuenteId,
      codigo: r.codigo.trim(),
      descripcion: r.descripcion.trim() || r.codigo.trim(),
      cantidad: Number(r.cantidad) || 0,
      precioUnitario: Number(r.precio) || 0,
    }));
}

function fmt(n: number, currency: "ARS" | "USD") {
  const s = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return currency === "USD" ? `U$D ${s}` : `$ ${s}`;
}

export function ItemsEditor({
  rows,
  onChange,
  stock,
  currency,
  ivaPorcentaje,
  onIvaChange,
  stockYaDescontado = {},
  descuentaStock,
  modo = "venta",
}: {
  rows: ItemRow[];
  onChange: (rows: ItemRow[]) => void;
  stock: StockOption[];
  currency: "ARS" | "USD";
  ivaPorcentaje: string;
  onIvaChange: (v: string) => void;
  // Al editar: lo que esta misma venta ya descontó, para no avisar de más.
  stockYaDescontado?: Record<string, number>;
  // false: los ítems de stock se registran pero no descuentan (interruptor
  // apagado, o venta cargada cuando estaba apagado).
  descuentaStock: boolean;
  // "compra" (2026-12-11, Compras): mismos ítems e IVA, pero los textos
  // hablan de lo comprado, nunca toca stock y no propone el precio de
  // stock (es precio de venta, no de compra).
  modo?: "venta" | "compra";
}) {
  const esCompra = modo === "compra";
  const listId = useId();
  const porCodigo = new Map(stock.map((s) => [s.codigo.toUpperCase(), s]));

  function update(key: string, cambios: Partial<ItemRow>) {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...cambios } : r)));
  }

  function cambiarCodigo(row: ItemRow, valor: string) {
    const match = porCodigo.get(valor.trim().toUpperCase());
    if (match) {
      update(row.key, {
        codigo: match.codigo,
        sensorFuenteId: match.id,
        descripcion: row.descripcion && row.sensorFuenteId === match.id ? row.descripcion : match.descripcion,
        // El precio de stock está en dólares: solo se propone si la venta es en U$D.
        precio:
          row.precio || (!esCompra && currency === "USD" && match.precio > 0 ? String(match.precio) : ""),
      });
    } else {
      update(row.key, { codigo: valor, sensorFuenteId: undefined });
    }
  }

  const validas = filasValidas(rows);
  const subtotal = subtotalItems(validas);
  const iva = ivaPorcentaje === "" ? 0 : Number(ivaPorcentaje);
  const total = totalConIva(subtotal, iva);

  // Unidades pedidas por ítem de stock (sumando filas repetidas) para avisar faltantes.
  const pedidas = new Map<string, number>();
  for (const r of rows) {
    if (r.sensorFuenteId) pedidas.set(r.sensorFuenteId, (pedidas.get(r.sensorFuenteId) ?? 0) + (Number(r.cantidad) || 0));
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-sm font-medium">{esCompra ? "Detalle de lo comprado" : "Detalle de lo vendido"}</span>
          <p className="text-xs text-muted-foreground">
            {esCompra ? (
              <>Opcional. Podés elegir un código de Sensores y fuentes (no suma stock) o cargar un ítem libre.</>
            ) : (
              <>
                Opcional. Elegí el código de Sensores y fuentes
                {descuentaStock ? " para descontar stock" : " (por ahora no descuenta stock)"}, o cargá un ítem libre.
              </>
            )}{" "}
            Precios sin IVA, en {currency === "USD" ? "dólares" : "pesos"}.
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([...rows, nuevaFila()])}>
          <Plus className="h-4 w-4" />
          Agregar ítem
        </Button>
      </div>

      <datalist id={listId}>
        {stock.map((s) => (
          <option key={s.id} value={s.codigo}>
            {s.descripcion} · stock {s.stockActual}
          </option>
        ))}
      </datalist>

      {rows.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="hidden grid-cols-[140px_1fr_80px_120px_110px_32px] gap-2 px-1 text-xs font-medium text-muted-foreground md:grid">
            <span>Código</span>
            <span>Descripción</span>
            <span className="text-right">Cantidad</span>
            <span className="text-right">Precio unit.</span>
            <span className="text-right">Subtotal</span>
            <span />
          </div>
          {rows.map((r) => {
            const s = r.sensorFuenteId ? stock.find((x) => x.id === r.sensorFuenteId) : undefined;
            const disponible = s ? s.stockActual + (stockYaDescontado[s.id] ?? 0) : 0;
            const falta = s && descuentaStock && !esCompra ? (pedidas.get(s.id) ?? 0) > disponible : false;
            const sub = (Number(r.cantidad) || 0) * (Number(r.precio) || 0);
            return (
              <div key={r.key} className="flex flex-col gap-1">
                <div className="grid grid-cols-2 gap-2 md:grid-cols-[140px_1fr_80px_120px_110px_32px] md:items-center">
                  <Input
                    list={listId}
                    placeholder="Código"
                    value={r.codigo}
                    onChange={(e) => cambiarCodigo(r, e.target.value)}
                    aria-label="Código"
                  />
                  <Input
                    placeholder="Descripción"
                    value={r.descripcion}
                    onChange={(e) => update(r.key, { descripcion: e.target.value })}
                    aria-label="Descripción"
                  />
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    className="text-right"
                    value={r.cantidad}
                    onChange={(e) => update(r.key, { cantidad: e.target.value })}
                    aria-label="Cantidad"
                  />
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    className="text-right"
                    placeholder="0,00"
                    value={r.precio}
                    onChange={(e) => update(r.key, { precio: e.target.value })}
                    aria-label="Precio unitario sin IVA"
                  />
                  <span className="text-right text-sm tabular-nums">{fmt(sub, currency)}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
                    aria-label="Quitar ítem"
                    title="Quitar ítem"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <p className={`px-1 text-xs ${falta ? "text-destructive" : "text-muted-foreground"}`}>
                  {s
                    ? esCompra
                      ? `Sensores y fuentes · no suma stock (stock actual ${s.stockActual})`
                      : !descuentaStock
                      ? `Sensores y fuentes · no descuenta stock (stock actual ${s.stockActual})`
                      : falta
                      ? `Sensores y fuentes · stock disponible ${disponible}: va a quedar en negativo`
                      : `Sensores y fuentes · descuenta stock (disponible ${disponible})`
                    : r.codigo || r.descripcion
                      ? "Ítem libre · no toca stock"
                      : ""}
                </p>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr] sm:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${listId}-iva`}>IVA</Label>
          <Select id={`${listId}-iva`} name="ivaPorcentaje" value={ivaPorcentaje} onChange={(e) => onIvaChange(e.target.value)}>
            <option value="">Sin porcentaje</option>
            {IVA_OPCIONES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
        {validas.length > 0 && (
          <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-sm">
            <span className="text-muted-foreground">
              Subtotal sin IVA: <span className="font-medium text-foreground">{fmt(subtotal, currency)}</span>
            </span>
            <span className="text-muted-foreground">
              IVA {iva ? `${String(iva).replace(".", ",")}%` : ""}:{" "}
              <span className="font-medium text-foreground">{fmt(total - subtotal, currency)}</span>
            </span>
            <span className="text-muted-foreground">
              Total: <span className="font-semibold text-foreground">{fmt(total, currency)}</span>
            </span>
          </div>
        )}
      </div>

      <input type="hidden" name="items" value={JSON.stringify(validas)} />
    </div>
  );
}
