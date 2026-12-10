"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Printer, Search } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import { createSale, updateSale, deleteSale, setSaleCollected } from "./actions";
import { ItemsEditor, filasValidas, nuevaFila, type ItemRow, type StockOption } from "./items-editor";
import { resumenItems, subtotalItems, totalConIva, ivaDentroDe } from "@/lib/venta-items";

export type ClientOption = { id: string; nombre: string };

export type SaleItem = {
  id: string;
  clientId: string;
  clientName: string;
  saleDateISO: string; // "YYYY-MM-DD"
  paymentMethod?: string;
  expectedCollectionDateISO?: string; // "YYYY-MM-DD"
  collected: boolean;
  collectedDateISO?: string;
  amount: number;
  currency: "ARS" | "USD";
  usdAmount?: number;
  exchangeRate?: number;
  remitoNumber?: string;
  invoiceNumber?: string;
  purchaseOrderNumber?: string;
  notes?: string;
  channel: "OFICINA" | "MERCADO_LIBRE";
  mlCommission?: number;
  mlShipping?: number;
  mlTaxes?: number;
  profitAmount?: number;
  iibbAmount?: number;
  ivaAmount?: number;
  otherAmount?: number;
  items?: {
    sensorFuenteId?: string;
    codigo: string;
    descripcion: string;
    cantidad: number;
    precioUnitario: number;
  }[];
  subtotal?: number;
  ivaPorcentaje?: number;
  stockDescontado?: boolean;
};

const PAYMENT_METHODS = ["Efectivo", "Transferencia", "Cheque", "Cuenta corriente", "Tarjeta", "Otro"];

const CHANNELS: { value: "OFICINA" | "MERCADO_LIBRE"; label: string }[] = [
  { value: "OFICINA", label: "Oficina" },
  { value: "MERCADO_LIBRE", label: "Mercado Libre" },
];

function formatUsd(value: number): string {
  return new Intl.NumberFormat("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(
    value
  );
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(y, m - 1, d)
  );
}

function fmtMoneda(n: number, currency: "ARS" | "USD") {
  return currency === "USD" ? `U$D ${formatUsd(n)}` : formatCurrency(n);
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

// Total de los ítems (con IVA) en la moneda de la venta, o null si no hay ítems.
function totalDeFilas(rows: ItemRow[], iva: string): number | null {
  const validas = filasValidas(rows);
  if (validas.length === 0) return null;
  return totalConIva(subtotalItems(validas), iva === "" ? 0 : Number(iva));
}

function abrirImpresion(id: string) {
  window.open(`/imprimir/ventas/${id}`, "_blank");
}

export function VentasClient({
  clients,
  sales,
  stock,
  descuentaStock,
}: {
  clients: ClientOption[];
  sales: SaleItem[];
  stock: StockOption[];
  descuentaStock: boolean;
}) {
  const router = useRouter();

  const [month, setMonth] = useState(currentMonth());
  const [search, setSearch] = useState("");

  // Form de carga
  const [creating, setCreating] = useState(false);
  const [currency, setCurrency] = useState<"ARS" | "USD">("ARS");
  const [amountArs, setAmountArs] = useState("");
  const [usdAmount, setUsdAmount] = useState("");
  const [exchangeRate, setExchangeRate] = useState("");
  const [channel, setChannel] = useState<"OFICINA" | "MERCADO_LIBRE">("OFICINA");
  const [mlCommission, setMlCommission] = useState("");
  const [mlShipping, setMlShipping] = useState("");
  const [mlTaxes, setMlTaxes] = useState("");
  const [profitAmount, setProfitAmount] = useState("");
  const [iibbAmount, setIibbAmount] = useState("");
  const [ivaAmount, setIvaAmount] = useState("");
  const [otherAmount, setOtherAmount] = useState("");
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [ivaPct, setIvaPct] = useState("");

  // Edición / borrado
  const [editing, setEditing] = useState<SaleItem | null>(null);
  const [editCurrency, setEditCurrency] = useState<"ARS" | "USD">("ARS");
  const [editAmountArs, setEditAmountArs] = useState("");
  const [editUsdAmount, setEditUsdAmount] = useState("");
  const [editExchangeRate, setEditExchangeRate] = useState("");
  const [editChannel, setEditChannel] = useState<"OFICINA" | "MERCADO_LIBRE">("OFICINA");
  const [editMlCommission, setEditMlCommission] = useState("");
  const [editMlShipping, setEditMlShipping] = useState("");
  const [editMlTaxes, setEditMlTaxes] = useState("");
  const [editProfitAmount, setEditProfitAmount] = useState("");
  const [editIibbAmount, setEditIibbAmount] = useState("");
  const [editIvaAmount, setEditIvaAmount] = useState("");
  const [editOtherAmount, setEditOtherAmount] = useState("");
  const [editRows, setEditRows] = useState<ItemRow[]>([]);
  const [editIvaPct, setEditIvaPct] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<SaleItem | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const today = todayISO();

  // Previews en vivo del desglose por canal (informativo — no se guarda
  // como tal, se recalcula siempre a partir del monto + los montos fijos
  // cargados). Oficina usa la misma resta directa que Mercado Libre — los
  // 4 campos son montos en pesos copiados de la factura, no porcentajes.
  // Con ítems, el monto sale de ellos (subtotal + IVA%) y no se carga a mano.
  const createItemsTotal = totalDeFilas(rows, ivaPct);
  const createPreviewAmount =
    createItemsTotal != null
      ? currency === "ARS"
        ? createItemsTotal
        : createItemsTotal * (Number(exchangeRate) || 0)
      : currency === "ARS"
        ? Number(amountArs) || 0
        : (Number(usdAmount) || 0) * (Number(exchangeRate) || 0);
  const createIvaCalc = ivaPct === "" ? null : ivaDentroDe(createPreviewAmount, Number(ivaPct));
  const createNetoRealML =
    createPreviewAmount - (Number(mlCommission) || 0) - (Number(mlShipping) || 0) - (Number(mlTaxes) || 0);
  const createCostoNetoOficina =
    createPreviewAmount -
    (Number(profitAmount) || 0) -
    (Number(iibbAmount) || 0) -
    (createIvaCalc ?? (Number(ivaAmount) || 0)) -
    (Number(otherAmount) || 0);

  const editItemsTotal = totalDeFilas(editRows, editIvaPct);
  const editPreviewAmount =
    editItemsTotal != null
      ? editCurrency === "ARS"
        ? editItemsTotal
        : editItemsTotal * (Number(editExchangeRate) || 0)
      : editCurrency === "ARS"
        ? Number(editAmountArs) || 0
        : (Number(editUsdAmount) || 0) * (Number(editExchangeRate) || 0);
  const editIvaCalc = editIvaPct === "" ? null : ivaDentroDe(editPreviewAmount, Number(editIvaPct));
  const editNetoRealML =
    editPreviewAmount -
    (Number(editMlCommission) || 0) -
    (Number(editMlShipping) || 0) -
    (Number(editMlTaxes) || 0);
  const editCostoNetoOficina =
    editPreviewAmount -
    (Number(editProfitAmount) || 0) -
    (Number(editIibbAmount) || 0) -
    (editIvaCalc ?? (Number(editIvaAmount) || 0)) -
    (Number(editOtherAmount) || 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((sale) => {
      const matchesMonth = !month || sale.saleDateISO.slice(0, 7) === month;
      const matchesSearch =
        !q ||
        [
          sale.clientName,
          sale.remitoNumber,
          sale.invoiceNumber,
          sale.purchaseOrderNumber,
          ...(sale.items ?? []).flatMap((it) => [it.codigo, it.descripcion]),
        ].some((field) => field?.toLowerCase().includes(q));
      return matchesMonth && matchesSearch;
    });
  }, [sales, month, search]);

  const totals = useMemo(() => {
    const total = filtered.reduce((sum, s) => sum + s.amount, 0);
    const pendiente = filtered
      .filter((s) => !s.collected)
      .reduce((sum, s) => sum + s.amount, 0);
    return { total, pendiente };
  }, [filtered]);

  function saleStatus(sale: SaleItem): { label: string; variant: "success" | "destructive" | "default" } {
    if (sale.collected) return { label: "Cobrada", variant: "success" };
    if (sale.expectedCollectionDateISO && sale.expectedCollectionDateISO < today) {
      return { label: "Vencida", variant: "destructive" };
    }
    return { label: "Pendiente", variant: "default" };
  }

  function openEdit(sale: SaleItem) {
    setEditing(sale);
    setEditCurrency(sale.currency);
    setEditAmountArs(sale.currency === "ARS" ? String(sale.amount) : "");
    setEditUsdAmount(sale.usdAmount != null ? String(sale.usdAmount) : "");
    setEditExchangeRate(sale.exchangeRate != null ? String(sale.exchangeRate) : "");
    setEditChannel(sale.channel);
    setEditMlCommission(sale.mlCommission != null ? String(sale.mlCommission) : "");
    setEditMlShipping(sale.mlShipping != null ? String(sale.mlShipping) : "");
    setEditMlTaxes(sale.mlTaxes != null ? String(sale.mlTaxes) : "");
    setEditProfitAmount(sale.profitAmount != null ? String(sale.profitAmount) : "");
    setEditIibbAmount(sale.iibbAmount != null ? String(sale.iibbAmount) : "");
    setEditIvaAmount(sale.ivaAmount != null ? String(sale.ivaAmount) : "");
    setEditOtherAmount(sale.otherAmount != null ? String(sale.otherAmount) : "");
    setEditIvaPct(sale.ivaPorcentaje != null ? String(sale.ivaPorcentaje) : "");
    setEditRows(
      (sale.items ?? []).map((it) =>
        nuevaFila({
          sensorFuenteId: it.sensorFuenteId,
          codigo: it.codigo,
          descripcion: it.descripcion,
          cantidad: String(it.cantidad),
          precio: String(it.precioUnitario),
        })
      )
    );
  }

  // Lo que la venta que se edita ya descontó de stock (para el aviso de faltante).
  const editYaDescontado = useMemo(() => {
    const m: Record<string, number> = {};
    for (const it of editing?.items ?? []) {
      if (it.sensorFuenteId) m[it.sensorFuenteId] = (m[it.sensorFuenteId] ?? 0) + it.cantidad;
    }
    return m;
  }, [editing]);

  async function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
    const formData = new FormData(e.currentTarget);
    const result = await createSale(formData);
    setCreating(false);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    const nuevaId = "id" in result ? result.id : undefined;
    toast.success("Venta guardada.", nuevaId
      ? { action: { label: "Imprimir", onClick: () => abrirImpresion(nuevaId) } }
      : undefined);
    (e.target as HTMLFormElement).reset();
    setRows([]);
    setIvaPct("");
    setCurrency("ARS");
    setAmountArs("");
    setUsdAmount("");
    setExchangeRate("");
    setChannel("OFICINA");
    setMlCommission("");
    setMlShipping("");
    setMlTaxes("");
    setProfitAmount("");
    setIibbAmount("");
    setIvaAmount("");
    setOtherAmount("");
    router.refresh();
  }

  async function handleToggleCollected(sale: SaleItem) {
    setTogglingId(sale.id);
    const result = await setSaleCollected(sale.id, !sale.collected);
    setTogglingId(null);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }
    router.refresh();
  }

  async function handleEditSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;

    setSavingEdit(true);
    const formData = new FormData(e.currentTarget);
    const result = await updateSale(editing.id, formData);
    setSavingEdit(false);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    toast.success("Venta actualizada.");
    setEditing(null);
    router.refresh();
  }

  async function performDelete(sale: SaleItem) {
    setDeletingId(sale.id);
    const result = await deleteSale(sale.id);
    setDeletingId(null);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    toast.success("Venta borrada.");
    setConfirmTarget(null);
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm">
        <span className="text-sm font-medium">Cargar venta</span>

        <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="clientId">Cliente</Label>
              <Select id="clientId" name="clientId" required defaultValue="">
                <option value="" disabled>
                  Elegir...
                </option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="saleDate">Fecha de venta</Label>
              <Input id="saleDate" name="saleDate" type="date" required defaultValue={today} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="paymentMethod">Forma de pago</Label>
              <Select id="paymentMethod" name="paymentMethod" defaultValue="">
                <option value="">Elegir...</option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="expectedCollectionDate">Fecha de cobro esperada</Label>
              <Input id="expectedCollectionDate" name="expectedCollectionDate" type="date" />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="currency">Moneda</Label>
              <Select
                id="currency"
                name="currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as "ARS" | "USD")}
              >
                <option value="ARS">Pesos</option>
                <option value="USD">Dólares</option>
              </Select>
            </div>

            {createItemsTotal != null ? (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label>Monto (calculado de los ítems)</Label>
                  <Input readOnly value={fmtMoneda(createItemsTotal, currency)} className="bg-muted/50" />
                </div>
                {currency === "USD" && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="exchangeRate">Cotización ($ por USD)</Label>
                    <Input
                      id="exchangeRate"
                      name="exchangeRate"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(e.target.value)}
                    />
                  </div>
                )}
              </>
            ) : currency === "ARS" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="amount">Monto</Label>
                <Input
                  id="amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={amountArs}
                  onChange={(e) => setAmountArs(e.target.value)}
                />
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="usdAmount">Monto en USD</Label>
                  <Input
                    id="usdAmount"
                    name="usdAmount"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={usdAmount}
                    onChange={(e) => setUsdAmount(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="exchangeRate">Cotización ($ por USD)</Label>
                  <Input
                    id="exchangeRate"
                    name="exchangeRate"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(e.target.value)}
                  />
                </div>
              </>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="channel">Canal</Label>
              <Select
                id="channel"
                name="channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value as "OFICINA" | "MERCADO_LIBRE")}
              >
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="remitoNumber">Número de remito</Label>
              <Input id="remitoNumber" name="remitoNumber" />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="invoiceNumber">Número de factura</Label>
              <Input id="invoiceNumber" name="invoiceNumber" />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="purchaseOrderNumber">Número de orden de compra</Label>
              <Input id="purchaseOrderNumber" name="purchaseOrderNumber" />
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-2">
              <Label htmlFor="notes">Notas</Label>
              <Input id="notes" name="notes" />
            </div>
          </div>

          <ItemsEditor
            rows={rows}
            onChange={setRows}
            stock={stock}
            currency={currency}
            ivaPorcentaje={ivaPct}
            onIvaChange={setIvaPct}
            descuentaStock={descuentaStock}
          />

          {currency === "USD" && createPreviewAmount > 0 && (
            <p className="text-sm text-muted-foreground">Equivale a {formatCurrency(createPreviewAmount)}</p>
          )}

          {channel === "MERCADO_LIBRE" ? (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
              <span className="text-sm font-medium">Desglose Mercado Libre (montos fijos, opcional)</span>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mlCommission">Comisión ML</Label>
                  <Input
                    id="mlCommission"
                    name="mlCommission"
                    type="number"
                    step="0.01"
                    min="0"
                    value={mlCommission}
                    onChange={(e) => setMlCommission(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mlShipping">Envío</Label>
                  <Input
                    id="mlShipping"
                    name="mlShipping"
                    type="number"
                    step="0.01"
                    min="0"
                    value={mlShipping}
                    onChange={(e) => setMlShipping(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mlTaxes">Impuestos</Label>
                  <Input
                    id="mlTaxes"
                    name="mlTaxes"
                    type="number"
                    step="0.01"
                    min="0"
                    value={mlTaxes}
                    onChange={(e) => setMlTaxes(e.target.value)}
                  />
                </div>
              </div>
              {createPreviewAmount > 0 && (
                <p className="text-sm text-muted-foreground">
                  Precio neto real:{" "}
                  <span className="font-medium text-foreground">{formatCurrency(createNetoRealML)}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
              <span className="text-sm font-medium">Desglose Oficina (montos, opcional — copiados de la factura)</span>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="profitAmount">Ganancia</Label>
                  <Input
                    id="profitAmount"
                    name="profitAmount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={profitAmount}
                    onChange={(e) => setProfitAmount(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="iibbAmount">IIBB</Label>
                  <Input
                    id="iibbAmount"
                    name="iibbAmount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={iibbAmount}
                    onChange={(e) => setIibbAmount(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ivaAmount">IVA{createIvaCalc != null ? ` (${ivaPct.replace(".", ",")}%)` : ""}</Label>
                  {createIvaCalc != null ? (
                    <Input id="ivaAmount" readOnly value={formatCurrency(createIvaCalc)} className="bg-muted/50" />
                  ) : (
                    <Input
                      id="ivaAmount"
                      name="ivaAmount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={ivaAmount}
                      onChange={(e) => setIvaAmount(e.target.value)}
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="otherAmount">Otros</Label>
                  <Input
                    id="otherAmount"
                    name="otherAmount"
                    type="number"
                    step="0.01"
                    min="0"
                    value={otherAmount}
                    onChange={(e) => setOtherAmount(e.target.value)}
                  />
                </div>
              </div>
              {createPreviewAmount > 0 && (
                <p className="text-sm text-muted-foreground">
                  Costo neto:{" "}
                  <span className="font-medium text-foreground">{formatCurrency(createCostoNetoOficina)}</span>
                </p>
              )}
            </div>
          )}

          <div>
            <Button type="submit" disabled={creating}>
              {creating ? "Guardando..." : "Guardar venta"}
            </Button>
          </div>
        </form>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-auto"
          />
          {month && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setMonth("")}>
              Ver todas
            </Button>
          )}
        </div>
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, remito, factura u OC..."
            className="pl-9"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span>
          Total {month ? "del mes" : "filtrado"}:{" "}
          <span className="font-medium text-foreground">{formatCurrency(totals.total)}</span>
        </span>
        <span>
          Pendiente de cobro:{" "}
          <span className="font-medium text-foreground">{formatCurrency(totals.pendiente)}</span>
        </span>
      </div>

      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>Cliente</TableHead>
            <TableHead>Fecha / cobro</TableHead>
            <TableHead>Forma de pago</TableHead>
            <TableHead>Monto</TableHead>
            <TableHead>Comprobantes</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-muted-foreground">
                {sales.length === 0 ? "Todavía no hay ventas cargadas." : "No hay ventas para este filtro."}
              </TableCell>
            </TableRow>
          )}
          {filtered.map((sale) => {
            const status = saleStatus(sale);
            return (
              <TableRow key={sale.id}>
                <TableCell className="font-medium">
                  {sale.clientName}
                  {sale.items && sale.items.length > 0 && (
                    <div
                      className="max-w-[14rem] truncate text-xs font-normal text-muted-foreground"
                      title={sale.items.map((it) => `${it.cantidad}× ${it.codigo} ${it.descripcion}`).join("\n")}
                    >
                      {resumenItems(sale.items)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDate(sale.saleDateISO)}
                  <div className="text-muted-foreground" title="Cobro esperado">
                    Cobro: {sale.expectedCollectionDateISO ? formatDate(sale.expectedCollectionDateISO) : "—"}
                  </div>
                </TableCell>
                <TableCell>{sale.paymentMethod ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatCurrency(sale.amount)}
                  {sale.currency === "USD" && sale.usdAmount != null && sale.exchangeRate != null && (
                    <div className="text-xs text-muted-foreground">
                      U$D {formatUsd(sale.usdAmount)} × {formatUsd(sale.exchangeRate)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap leading-tight">
                  {!sale.remitoNumber && !sale.invoiceNumber && !sale.purchaseOrderNumber ? (
                    "—"
                  ) : (
                    <>
                      {sale.remitoNumber && (
                        <div>
                          <span className="text-muted-foreground">Rem </span>
                          {sale.remitoNumber}
                        </div>
                      )}
                      {sale.invoiceNumber && (
                        <div>
                          <span className="text-muted-foreground">Fac </span>
                          {sale.invoiceNumber}
                        </div>
                      )}
                      {sale.purchaseOrderNumber && (
                        <div>
                          <span className="text-muted-foreground">OC </span>
                          {sale.purchaseOrderNumber}
                        </div>
                      )}
                    </>
                  )}
                </TableCell>
                <TableCell>
                  <button
                    onClick={() => handleToggleCollected(sale)}
                    disabled={togglingId === sale.id}
                    title="Click para cambiar el estado"
                  >
                    <Badge variant={status.variant}>
                      {togglingId === sale.id ? "..." : status.label}
                    </Badge>
                  </button>
                </TableCell>
                <TableCell className="w-px">
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 w-7 px-0"
                      onClick={() => abrirImpresion(sale.id)}
                      title="Imprimir venta"
                      aria-label="Imprimir venta"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="edit"
                      className="h-7 px-2"
                      onClick={() => openEdit(sale)}
                    >
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="delete"
                      className="h-7 px-2"
                      onClick={() => setConfirmTarget(sale)}
                    >
                      Borrar
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing ? `Editar venta — ${editing.clientName}` : undefined}
        className="max-w-4xl"
      >
        {editing && (
          <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editClientId">Cliente</Label>
              <Select id="editClientId" name="clientId" required defaultValue={editing.clientId}>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editSaleDate">Fecha de venta</Label>
                <Input
                  id="editSaleDate"
                  name="saleDate"
                  type="date"
                  required
                  defaultValue={editing.saleDateISO}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editPaymentMethod">Forma de pago</Label>
                <Select
                  id="editPaymentMethod"
                  name="paymentMethod"
                  defaultValue={editing.paymentMethod ?? ""}
                >
                  <option value="">Elegir...</option>
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editExpectedCollectionDate">Fecha de cobro esperada</Label>
              <Input
                id="editExpectedCollectionDate"
                name="expectedCollectionDate"
                type="date"
                defaultValue={editing.expectedCollectionDateISO ?? ""}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editCurrency">Moneda</Label>
              <Select
                id="editCurrency"
                name="currency"
                value={editCurrency}
                onChange={(e) => setEditCurrency(e.target.value as "ARS" | "USD")}
              >
                <option value="ARS">Pesos</option>
                <option value="USD">Dólares</option>
              </Select>
            </div>

            {editItemsTotal != null ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>Monto (calculado de los ítems)</Label>
                  <Input readOnly value={fmtMoneda(editItemsTotal, editCurrency)} className="bg-muted/50" />
                </div>
                {editCurrency === "USD" && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editExchangeRate">Cotización ($ por USD)</Label>
                    <Input
                      id="editExchangeRate"
                      name="exchangeRate"
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={editExchangeRate}
                      onChange={(e) => setEditExchangeRate(e.target.value)}
                    />
                  </div>
                )}
              </div>
            ) : editCurrency === "ARS" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editAmount">Monto</Label>
                <Input
                  id="editAmount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editAmountArs}
                  onChange={(e) => setEditAmountArs(e.target.value)}
                />
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="editUsdAmount">Monto en USD</Label>
                  <Input
                    id="editUsdAmount"
                    name="usdAmount"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editUsdAmount}
                    onChange={(e) => setEditUsdAmount(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="editExchangeRate">Cotización ($ por USD)</Label>
                  <Input
                    id="editExchangeRate"
                    name="exchangeRate"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editExchangeRate}
                    onChange={(e) => setEditExchangeRate(e.target.value)}
                  />
                </div>
                {Number(editUsdAmount) > 0 && Number(editExchangeRate) > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Equivale a {formatCurrency(Number(editUsdAmount) * Number(editExchangeRate))}
                  </p>
                )}
              </>
            )}

            <ItemsEditor
              rows={editRows}
              onChange={setEditRows}
              stock={stock}
              currency={editCurrency}
              ivaPorcentaje={editIvaPct}
              onIvaChange={setEditIvaPct}
              stockYaDescontado={editYaDescontado}
              descuentaStock={editing.stockDescontado === true}
            />
            {editCurrency === "USD" && editItemsTotal != null && editPreviewAmount > 0 && (
              <p className="text-sm text-muted-foreground">Equivale a {formatCurrency(editPreviewAmount)}</p>
            )}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editChannel">Canal</Label>
              <Select
                id="editChannel"
                name="channel"
                value={editChannel}
                onChange={(e) => setEditChannel(e.target.value as "OFICINA" | "MERCADO_LIBRE")}
              >
                {CHANNELS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>

            {editChannel === "MERCADO_LIBRE" ? (
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
                <span className="text-sm font-medium">Desglose Mercado Libre (montos fijos, opcional)</span>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editMlCommission">Comisión ML</Label>
                    <Input
                      id="editMlCommission"
                      name="mlCommission"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editMlCommission}
                      onChange={(e) => setEditMlCommission(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editMlShipping">Envío</Label>
                    <Input
                      id="editMlShipping"
                      name="mlShipping"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editMlShipping}
                      onChange={(e) => setEditMlShipping(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editMlTaxes">Impuestos</Label>
                    <Input
                      id="editMlTaxes"
                      name="mlTaxes"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editMlTaxes}
                      onChange={(e) => setEditMlTaxes(e.target.value)}
                    />
                  </div>
                </div>
                {editPreviewAmount > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Precio neto real:{" "}
                    <span className="font-medium text-foreground">{formatCurrency(editNetoRealML)}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
                <span className="text-sm font-medium">Desglose Oficina (montos, opcional — copiados de la factura)</span>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editProfitAmount">Ganancia</Label>
                    <Input
                      id="editProfitAmount"
                      name="profitAmount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editProfitAmount}
                      onChange={(e) => setEditProfitAmount(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editIibbAmount">IIBB</Label>
                    <Input
                      id="editIibbAmount"
                      name="iibbAmount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editIibbAmount}
                      onChange={(e) => setEditIibbAmount(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editIvaAmount">
                      IVA{editIvaCalc != null ? ` (${editIvaPct.replace(".", ",")}%)` : ""}
                    </Label>
                    {editIvaCalc != null ? (
                      <Input id="editIvaAmount" readOnly value={formatCurrency(editIvaCalc)} className="bg-muted/50" />
                    ) : (
                      <Input
                        id="editIvaAmount"
                        name="ivaAmount"
                        type="number"
                        step="0.01"
                        min="0"
                        value={editIvaAmount}
                        onChange={(e) => setEditIvaAmount(e.target.value)}
                      />
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="editOtherAmount">Otros</Label>
                    <Input
                      id="editOtherAmount"
                      name="otherAmount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editOtherAmount}
                      onChange={(e) => setEditOtherAmount(e.target.value)}
                    />
                  </div>
                </div>
                {editPreviewAmount > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Costo neto:{" "}
                    <span className="font-medium text-foreground">{formatCurrency(editCostoNetoOficina)}</span>
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editRemitoNumber">Número de remito</Label>
                <Input id="editRemitoNumber" name="remitoNumber" defaultValue={editing.remitoNumber} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editInvoiceNumber">Número de factura</Label>
                <Input id="editInvoiceNumber" name="invoiceNumber" defaultValue={editing.invoiceNumber} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editPurchaseOrderNumber">Número de orden de compra</Label>
                <Input
                  id="editPurchaseOrderNumber"
                  name="purchaseOrderNumber"
                  defaultValue={editing.purchaseOrderNumber}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editNotes">Notas</Label>
              <Input id="editNotes" name="notes" defaultValue={editing.notes} />
            </div>

            <div>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? "Guardando..." : "Guardar cambios"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
        title="Borrar venta"
        className="max-w-md"
      >
        {confirmTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              ¿Seguro que querés borrar la venta a{" "}
              <span className="font-medium text-foreground">{confirmTarget.clientName}</span> del{" "}
              {formatDate(confirmTarget.saleDateISO)}? No se puede deshacer.
              {confirmTarget.stockDescontado &&
                confirmTarget.items?.some((it) => it.sensorFuenteId) &&
                " Lo que descontó de Sensores y fuentes vuelve al stock."}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmTarget(null)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={deletingId === confirmTarget.id}
                onClick={() => performDelete(confirmTarget)}
              >
                {deletingId === confirmTarget.id ? "Borrando..." : "Sí, borrar"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}