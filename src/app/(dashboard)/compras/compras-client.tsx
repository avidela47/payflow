"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search } from "lucide-react";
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
import { cn, formatCurrency } from "@/lib/utils";
import { ItemsEditor, filasValidas, nuevaFila, type ItemRow, type StockOption } from "../ventas/items-editor";
import { resumenItems, subtotalItems, totalConIva, ivaDentroDe } from "@/lib/venta-items";
import type { PurchaseReceiptStatus } from "@/models/Purchase";
import {
  createPurchase,
  updatePurchase,
  deletePurchase,
  setPurchasePaid,
  setPurchaseReceiptStatus,
} from "./actions";

export type ProviderOption = { id: string; nombre: string };

export type PurchaseItem = {
  id: string;
  providerId: string;
  providerName: string;
  purchaseDateISO: string; // "YYYY-MM-DD"
  paymentMethod?: string;
  expectedPaymentDateISO?: string; // "YYYY-MM-DD"
  paid: boolean;
  paidDateISO?: string;
  receiptStatus: PurchaseReceiptStatus;
  amount: number;
  currency: "ARS" | "USD";
  usdAmount?: number;
  exchangeRate?: number;
  remitoNumber?: string;
  invoiceNumber?: string;
  purchaseOrderNumber?: string;
  notes?: string;
  ivaAmount?: number;
  iibbAmount?: number;
  otherTaxAmount?: number;
  items?: {
    sensorFuenteId?: string;
    codigo: string;
    descripcion: string;
    cantidad: number;
    precioUnitario: number;
  }[];
  subtotal?: number;
  ivaPorcentaje?: number;
};

const PAYMENT_METHODS = ["Efectivo", "Transferencia", "Cheque", "Cuenta corriente", "Tarjeta", "Otro"];

// Ciclo de estados de recepción: se click-ea el badge y va rotando en
// este orden, volviendo a "En curso" después de "Recibida total".
const RECEIPT_STATUS_CYCLE: PurchaseReceiptStatus[] = [
  "EN_CURSO",
  "RECIBIDA_PARCIAL",
  "RECIBIDA_TOTAL",
];

const RECEIPT_STATUS_LABELS: Record<PurchaseReceiptStatus, string> = {
  EN_CURSO: "En curso",
  RECIBIDA_PARCIAL: "Recibida parcial",
  RECIBIDA_TOTAL: "Recibida total",
};

const RECEIPT_STATUS_VARIANTS: Record<PurchaseReceiptStatus, "default" | "warning" | "success"> = {
  EN_CURSO: "default",
  RECIBIDA_PARCIAL: "warning",
  RECIBIDA_TOTAL: "success",
};

function nextReceiptStatus(current: PurchaseReceiptStatus): PurchaseReceiptStatus {
  const idx = RECEIPT_STATUS_CYCLE.indexOf(current);
  return RECEIPT_STATUS_CYCLE[(idx + 1) % RECEIPT_STATUS_CYCLE.length];
}

type PaymentTab = "TODAS" | "PENDIENTE" | "PAGADA" | "VENCIDA";

const PAYMENT_TABS: { key: PaymentTab; label: string }[] = [
  { key: "TODAS", label: "Todas" },
  { key: "PENDIENTE", label: "Pendiente pago" },
  { key: "PAGADA", label: "Pagada" },
  { key: "VENCIDA", label: "Vencida" },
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

// Total de los ítems (con IVA) en la moneda de la compra, o null si no hay ítems.
function totalDeFilas(rows: ItemRow[], iva: string): number | null {
  const validas = filasValidas(rows);
  if (validas.length === 0) return null;
  return totalConIva(subtotalItems(validas), iva === "" ? 0 : Number(iva));
}

// Desglose impositivo de la compra (2026-12-11): como el de Oficina en
// Ventas, sin Mercado Libre ni "Ganancia". Montos en pesos copiados de la
// factura; si se eligió IVA en %, el IVA se calcula y no se tipea.
function DesgloseImpositivo({
  idPrefix,
  previewAmount,
  ivaPct,
  ivaCalc,
  ivaAmount,
  setIvaAmount,
  iibbAmount,
  setIibbAmount,
  otherTaxAmount,
  setOtherTaxAmount,
}: {
  idPrefix: string;
  previewAmount: number;
  ivaPct: string;
  ivaCalc: number | null;
  ivaAmount: string;
  setIvaAmount: (v: string) => void;
  iibbAmount: string;
  setIibbAmount: (v: string) => void;
  otherTaxAmount: string;
  setOtherTaxAmount: (v: string) => void;
}) {
  const neto =
    previewAmount - (ivaCalc ?? (Number(ivaAmount) || 0)) - (Number(iibbAmount) || 0) - (Number(otherTaxAmount) || 0);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
      <span className="text-sm font-medium">Desglose impositivo (montos en pesos, opcional — copiados de la factura)</span>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}ivaAmount`}>
            IVA crédito fiscal{ivaCalc != null ? ` (${ivaPct.replace(".", ",")}%)` : ""}
          </Label>
          {ivaCalc != null ? (
            <Input id={`${idPrefix}ivaAmount`} readOnly value={formatCurrency(ivaCalc)} className="bg-muted/50" />
          ) : (
            <Input
              id={`${idPrefix}ivaAmount`}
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
          <Label htmlFor={`${idPrefix}iibbAmount`}>Percepción IIBB</Label>
          <Input
            id={`${idPrefix}iibbAmount`}
            name="iibbAmount"
            type="number"
            step="0.01"
            min="0"
            value={iibbAmount}
            onChange={(e) => setIibbAmount(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}otherTaxAmount`}>Otros impuestos</Label>
          <Input
            id={`${idPrefix}otherTaxAmount`}
            name="otherTaxAmount"
            type="number"
            step="0.01"
            min="0"
            value={otherTaxAmount}
            onChange={(e) => setOtherTaxAmount(e.target.value)}
          />
        </div>
      </div>
      {previewAmount > 0 && (
        <p className="text-sm text-muted-foreground">
          Neto sin impuestos: <span className="font-medium text-foreground">{formatCurrency(neto)}</span>
        </p>
      )}
    </div>
  );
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

export function ComprasClient({
  providers,
  purchases,
  stock,
}: {
  providers: ProviderOption[];
  purchases: PurchaseItem[];
  stock: StockOption[];
}) {
  const router = useRouter();

  const [month, setMonth] = useState(currentMonth());
  const [search, setSearch] = useState("");
  const [paymentTab, setPaymentTab] = useState<PaymentTab>("TODAS");

  // Form de carga
  const [creating, setCreating] = useState(false);
  const [currency, setCurrency] = useState<"ARS" | "USD">("ARS");
  const [amountArs, setAmountArs] = useState("");
  const [usdAmount, setUsdAmount] = useState("");
  const [exchangeRate, setExchangeRate] = useState("");
  const [ivaAmount, setIvaAmount] = useState("");
  const [iibbAmount, setIibbAmount] = useState("");
  const [otherTaxAmount, setOtherTaxAmount] = useState("");
  const [rows, setRows] = useState<ItemRow[]>([]);
  const [ivaPct, setIvaPct] = useState("");

  // Edición / borrado
  const [editing, setEditing] = useState<PurchaseItem | null>(null);
  const [editCurrency, setEditCurrency] = useState<"ARS" | "USD">("ARS");
  const [editUsdAmount, setEditUsdAmount] = useState("");
  const [editExchangeRate, setEditExchangeRate] = useState("");
  const [editAmountArs, setEditAmountArs] = useState("");
  const [editIvaAmount, setEditIvaAmount] = useState("");
  const [editIibbAmount, setEditIibbAmount] = useState("");
  const [editOtherTaxAmount, setEditOtherTaxAmount] = useState("");
  const [editRows, setEditRows] = useState<ItemRow[]>([]);
  const [editIvaPct, setEditIvaPct] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<PurchaseItem | null>(null);
  const [togglingPaidId, setTogglingPaidId] = useState<string | null>(null);
  const [togglingReceiptId, setTogglingReceiptId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const today = todayISO();

  // Previews en vivo: con ítems el monto sale de ellos (subtotal + IVA%).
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

  function purchaseStatus(purchase: PurchaseItem): {
    label: string;
    variant: "success" | "destructive" | "default";
    tab: Exclude<PaymentTab, "TODAS">;
  } {
    if (purchase.paid) return { label: "Pagada", variant: "success", tab: "PAGADA" };
    if (purchase.expectedPaymentDateISO && purchase.expectedPaymentDateISO < today) {
      return { label: "Vencida", variant: "destructive", tab: "VENCIDA" };
    }
    return { label: "Pendiente pago", variant: "default", tab: "PENDIENTE" };
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((purchase) => {
      const matchesMonth = !month || purchase.purchaseDateISO.slice(0, 7) === month;
      const matchesSearch =
        !q ||
        [
          purchase.providerName,
          purchase.remitoNumber,
          purchase.invoiceNumber,
          purchase.purchaseOrderNumber,
          ...(purchase.items ?? []).flatMap((it) => [it.codigo, it.descripcion]),
        ].some((field) => field?.toLowerCase().includes(q));
      const matchesTab = paymentTab === "TODAS" || purchaseStatus(purchase).tab === paymentTab;
      return matchesMonth && matchesSearch && matchesTab;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchases, month, search, paymentTab, today]);

  const totals = useMemo(() => {
    const total = filtered.reduce((sum, p) => sum + p.amount, 0);
    const pendiente = filtered.filter((p) => !p.paid).reduce((sum, p) => sum + p.amount, 0);
    const iva = filtered.reduce((sum, p) => sum + (p.ivaAmount ?? 0), 0);
    return { total, pendiente, iva };
  }, [filtered]);

  function openEdit(purchase: PurchaseItem) {
    setEditing(purchase);
    setEditCurrency(purchase.currency);
    setEditUsdAmount(purchase.usdAmount != null ? String(purchase.usdAmount) : "");
    setEditExchangeRate(purchase.exchangeRate != null ? String(purchase.exchangeRate) : "");
    setEditAmountArs(purchase.currency === "ARS" ? String(purchase.amount) : "");
    setEditIvaAmount(purchase.ivaAmount != null ? String(purchase.ivaAmount) : "");
    setEditIibbAmount(purchase.iibbAmount != null ? String(purchase.iibbAmount) : "");
    setEditOtherTaxAmount(purchase.otherTaxAmount != null ? String(purchase.otherTaxAmount) : "");
    setEditIvaPct(purchase.ivaPorcentaje != null ? String(purchase.ivaPorcentaje) : "");
    setEditRows(
      (purchase.items ?? []).map((it) =>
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

  async function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
    const formData = new FormData(e.currentTarget);
    const result = await createPurchase(formData);
    setCreating(false);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    toast.success("Compra guardada.");
    (e.target as HTMLFormElement).reset();
    setCurrency("ARS");
    setAmountArs("");
    setUsdAmount("");
    setExchangeRate("");
    setIvaAmount("");
    setIibbAmount("");
    setOtherTaxAmount("");
    setRows([]);
    setIvaPct("");
    router.refresh();
  }

  async function handleTogglePaid(purchase: PurchaseItem) {
    setTogglingPaidId(purchase.id);
    const result = await setPurchasePaid(purchase.id, !purchase.paid);
    setTogglingPaidId(null);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }
    router.refresh();
  }

  async function handleCycleReceiptStatus(purchase: PurchaseItem) {
    setTogglingReceiptId(purchase.id);
    const result = await setPurchaseReceiptStatus(purchase.id, nextReceiptStatus(purchase.receiptStatus));
    setTogglingReceiptId(null);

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
    const result = await updatePurchase(editing.id, formData);
    setSavingEdit(false);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    toast.success("Compra actualizada.");
    setEditing(null);
    router.refresh();
  }

  async function performDelete(purchase: PurchaseItem) {
    setDeletingId(purchase.id);
    const result = await deletePurchase(purchase.id);
    setDeletingId(null);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    toast.success("Compra borrada.");
    setConfirmTarget(null);
    router.refresh();
  }

  return (
    <>
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm">
        <span className="text-sm font-medium">Cargar compra</span>

        <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="providerId">Proveedor</Label>
              <Select id="providerId" name="providerId" required defaultValue="">
                <option value="" disabled>
                  Elegir...
                </option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="purchaseDate">Fecha de compra</Label>
              <Input id="purchaseDate" name="purchaseDate" type="date" required defaultValue={today} />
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
              <Label htmlFor="expectedPaymentDate">Fecha de pago esperada</Label>
              <Input id="expectedPaymentDate" name="expectedPaymentDate" type="date" />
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
            descuentaStock={false}
            modo="compra"
          />

          {currency === "USD" && createPreviewAmount > 0 && (
            <p className="text-sm text-muted-foreground">Equivale a {formatCurrency(createPreviewAmount)}</p>
          )}

          <DesgloseImpositivo
            idPrefix=""
            previewAmount={createPreviewAmount}
            ivaPct={ivaPct}
            ivaCalc={createIvaCalc}
            ivaAmount={ivaAmount}
            setIvaAmount={setIvaAmount}
            iibbAmount={iibbAmount}
            setIibbAmount={setIibbAmount}
            otherTaxAmount={otherTaxAmount}
            setOtherTaxAmount={setOtherTaxAmount}
          />

          <div>
            <Button type="submit" disabled={creating}>
              {creating ? "Guardando..." : "Guardar compra"}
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
            placeholder="Buscar por proveedor, remito, factura, OC o ítem..."
            className="pl-9"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {PAYMENT_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setPaymentTab(tab.key)}
            className={cn(
              "rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
              paymentTab === tab.key
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/70"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span>
          Total {month ? "del mes" : "filtrado"}:{" "}
          <span className="font-medium text-foreground">{formatCurrency(totals.total)}</span>
        </span>
        <span>
          Pendiente de pago:{" "}
          <span className="font-medium text-foreground">{formatCurrency(totals.pendiente)}</span>
        </span>
        {totals.iva > 0 && (
          <span>
            IVA crédito fiscal:{" "}
            <span className="font-medium text-foreground">{formatCurrency(totals.iva)}</span>
          </span>
        )}
      </div>

      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>Proveedor</TableHead>
            <TableHead>Fecha / pago</TableHead>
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
                {purchases.length === 0
                  ? "Todavía no hay compras cargadas."
                  : "No hay compras para este filtro."}
              </TableCell>
            </TableRow>
          )}
          {filtered.map((purchase) => {
            const status = purchaseStatus(purchase);
            return (
              <TableRow key={purchase.id}>
                <TableCell className="font-medium">
                  {purchase.providerName}
                  {purchase.items && purchase.items.length > 0 && (
                    <div
                      className="max-w-[14rem] truncate text-xs font-normal text-muted-foreground"
                      title={purchase.items.map((it) => `${it.cantidad}× ${it.codigo} ${it.descripcion}`).join("\n")}
                    >
                      {resumenItems(purchase.items)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDate(purchase.purchaseDateISO)}
                  <div className="text-muted-foreground" title="Pago esperado">
                    Pago: {purchase.expectedPaymentDateISO ? formatDate(purchase.expectedPaymentDateISO) : "—"}
                  </div>
                </TableCell>
                <TableCell>{purchase.paymentMethod ?? "—"}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatCurrency(purchase.amount)}
                  {purchase.currency === "USD" && purchase.usdAmount != null && purchase.exchangeRate != null && (
                    <div className="text-xs text-muted-foreground">
                      U$D {formatUsd(purchase.usdAmount)} × {formatUsd(purchase.exchangeRate)}
                    </div>
                  )}
                  {purchase.ivaAmount != null && purchase.ivaAmount > 0 && (
                    <div className="text-xs text-muted-foreground">
                      IVA{purchase.ivaPorcentaje != null ? ` ${String(purchase.ivaPorcentaje).replace(".", ",")}%` : ""}:{" "}
                      {formatCurrency(purchase.ivaAmount)}
                    </div>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap leading-tight">
                  {!purchase.remitoNumber && !purchase.invoiceNumber && !purchase.purchaseOrderNumber ? (
                    "—"
                  ) : (
                    <>
                      {purchase.remitoNumber && (
                        <div>
                          <span className="text-muted-foreground">Rem </span>
                          {purchase.remitoNumber}
                        </div>
                      )}
                      {purchase.invoiceNumber && (
                        <div>
                          <span className="text-muted-foreground">Fac </span>
                          {purchase.invoiceNumber}
                        </div>
                      )}
                      {purchase.purchaseOrderNumber && (
                        <div>
                          <span className="text-muted-foreground">OC </span>
                          {purchase.purchaseOrderNumber}
                        </div>
                      )}
                    </>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    <button
                      onClick={() => handleTogglePaid(purchase)}
                      disabled={togglingPaidId === purchase.id}
                      title="Click para cambiar el estado de pago"
                    >
                      <Badge variant={status.variant}>
                        {togglingPaidId === purchase.id ? "..." : status.label}
                      </Badge>
                    </button>
                    <button
                      onClick={() => handleCycleReceiptStatus(purchase)}
                      disabled={togglingReceiptId === purchase.id}
                      title="Recepción · click para cambiarla"
                    >
                      <Badge variant={RECEIPT_STATUS_VARIANTS[purchase.receiptStatus]}>
                        {togglingReceiptId === purchase.id
                          ? "..."
                          : RECEIPT_STATUS_LABELS[purchase.receiptStatus]}
                      </Badge>
                    </button>
                  </div>
                </TableCell>
                <TableCell className="w-px">
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="edit"
                      className="h-7 px-2"
                      onClick={() => openEdit(purchase)}
                    >
                      Editar
                    </Button>
                    <Button
                      size="sm"
                      variant="delete"
                      className="h-7 px-2"
                      onClick={() => setConfirmTarget(purchase)}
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
        title={editing ? `Editar compra — ${editing.providerName}` : undefined}
        className="max-w-4xl"
      >
        {editing && (
          <form onSubmit={handleEditSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editProviderId">Proveedor</Label>
              <Select id="editProviderId" name="providerId" required defaultValue={editing.providerId}>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editPurchaseDate">Fecha de compra</Label>
                <Input
                  id="editPurchaseDate"
                  name="purchaseDate"
                  type="date"
                  required
                  defaultValue={editing.purchaseDateISO}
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
              <Label htmlFor="editExpectedPaymentDate">Fecha de pago esperada</Label>
              <Input
                id="editExpectedPaymentDate"
                name="expectedPaymentDate"
                type="date"
                defaultValue={editing.expectedPaymentDateISO ?? ""}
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

            <ItemsEditor
              rows={editRows}
              onChange={setEditRows}
              stock={stock}
              currency={editCurrency}
              ivaPorcentaje={editIvaPct}
              onIvaChange={setEditIvaPct}
              descuentaStock={false}
              modo="compra"
            />
            {editCurrency === "USD" && editItemsTotal != null && editPreviewAmount > 0 && (
              <p className="text-sm text-muted-foreground">Equivale a {formatCurrency(editPreviewAmount)}</p>
            )}

            <DesgloseImpositivo
              idPrefix="edit-"
              previewAmount={editPreviewAmount}
              ivaPct={editIvaPct}
              ivaCalc={editIvaCalc}
              ivaAmount={editIvaAmount}
              setIvaAmount={setEditIvaAmount}
              iibbAmount={editIibbAmount}
              setIibbAmount={setEditIibbAmount}
              otherTaxAmount={editOtherTaxAmount}
              setOtherTaxAmount={setEditOtherTaxAmount}
            />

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
        title="Borrar compra"
        className="max-w-md"
      >
        {confirmTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              ¿Seguro que querés borrar la compra a{" "}
              <span className="font-medium text-foreground">{confirmTarget.providerName}</span> del{" "}
              {formatDate(confirmTarget.purchaseDateISO)}? No se puede deshacer.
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