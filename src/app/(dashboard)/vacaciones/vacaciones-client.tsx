"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Plus, Printer, X } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ALERTA_PERSONAS, FERIADOS, VACACION_COLORS } from "@/lib/vacaciones";
import { createVacacion, deleteVacacion, updateVacacion } from "./actions";

export type VacacionPeriodo = { desde: string; hasta: string };
export type VacacionItem = {
  id: string;
  employeeId: string;
  nombre: string; // "Nombre Apellido" — tabla y referencias
  apodo: string;
  nombreCorto: string; // apodo o primer nombre — pastillas del calendario
  color: string;
  periodos: VacacionPeriodo[];
};

const MESES_VISIBLES = 3;
const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// Todo con fechas "YYYY-MM-DD" y Date LOCAL solo para contar días/armar la
// grilla — nunca se mandan Date al servidor (ver models/Vacacion.ts).
function pad2(n: number) {
  return String(n).padStart(2, "0");
}
function toISO(y: number, m: number, d: number) {
  return `${y}-${pad2(m + 1)}-${pad2(d)}`;
}
function parseISO(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function dias(p: VacacionPeriodo) {
  return Math.round((parseISO(p.hasta).getTime() - parseISO(p.desde).getTime()) / 86_400_000) + 1;
}
function fechaCorta(s: string) {
  return parseISO(s).toLocaleDateString("es-AR", { day: "numeric", month: "short" }).replace(".", "");
}
function resumen(item: VacacionItem) {
  if (item.periodos.length === 0) return "Sin fechas cargadas";
  const total = item.periodos.reduce((acc, p) => acc + dias(p), 0);
  return `${item.periodos.map((p) => `${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`).join(" y ")} · ${total} días`;
}

// Arranque de la vista: diciembre de la temporada de verano actual (de
// junio en adelante, el diciembre de este año; antes, el del año pasado).
function inicioTemporada() {
  const hoy = new Date();
  const y = hoy.getMonth() >= 5 ? hoy.getFullYear() : hoy.getFullYear() - 1;
  return { y, m: 11 };
}

export type EmpleadoOption = { id: string; nombre: string };

export function VacacionesClient({ items, empleados }: { items: VacacionItem[]; empleados: EmpleadoOption[] }) {
  const router = useRouter();
  const [inicio, setInicio] = useState(inicioTemporada);
  const [editing, setEditing] = useState<VacacionItem | "new" | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<VacacionItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const hoyISO = useMemo(() => {
    const h = new Date();
    return toISO(h.getFullYear(), h.getMonth(), h.getDate());
  }, []);

  function quienes(dia: string) {
    return items.filter((it) => it.periodos.some((p) => dia >= p.desde && dia <= p.hasta));
  }

  function moverMeses(delta: number) {
    setInicio(({ y, m }) => {
      const total = y * 12 + m + delta;
      return { y: Math.floor(total / 12), m: total % 12 };
    });
  }

  const meses = Array.from({ length: MESES_VISIBLES }, (_, i) => {
    const total = inicio.y * 12 + inicio.m + i;
    return { y: Math.floor(total / 12), m: total % 12 };
  });

  const rango = `${new Date(meses[0].y, meses[0].m, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" })} a ${new Date(meses[meses.length - 1].y, meses[meses.length - 1].m, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" })}`;

  async function copiarResumen() {
    const texto =
      "Vacaciones ITELSA\n" + items.map((it) => `${it.nombre}: ${resumen(it)}`).join("\n");
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Resumen copiado.");
    } catch {
      toast.error("No se pudo copiar.");
    }
  }

  async function performDelete(item: VacacionItem) {
    setDeleting(true);
    const result = await deleteVacacion(item.id);
    setDeleting(false);
    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }
    toast.success(`${item.nombre} borrado del calendario.`);
    setConfirmTarget(null);
    router.refresh();
  }

  return (
    <>
      {/* Referencias: una pastilla por persona con su resumen */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium">Referencias</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={copiarResumen} disabled={items.length === 0}>
              Copiar resumen
            </Button>
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" /> Agregar persona
            </Button>
          </div>
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay nadie cargado.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {items.map((it) => (
              <div key={it.id} className="flex items-center gap-2 rounded-md bg-muted px-3 py-1.5 text-xs">
                <span className="h-3 w-3 flex-none rounded-sm" style={{ background: it.color }} />
                <span className="font-semibold">{it.nombreCorto}</span>
                <span className="text-muted-foreground">{resumen(it)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Calendario */}
      <div className="flex flex-col gap-6 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium capitalize">{rango}</span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                window.open(`/imprimir/vacaciones?desde=${inicio.y}-${inicio.m + 1}&meses=${MESES_VISIBLES}`, "_blank")
              }
            >
              <Printer className="h-4 w-4" /> Imprimir
            </Button>
            <Button variant="outline" size="sm" onClick={() => setInicio(inicioTemporada())}>
              Verano
            </Button>
            <Button variant="outline" size="sm" aria-label="Mes anterior" onClick={() => moverMeses(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" aria-label="Mes siguiente" onClick={() => moverMeses(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {meses.map(({ y, m }) => {
          const diasDelMes = new Date(y, m + 1, 0).getDate();
          const offset = (new Date(y, m, 1).getDay() + 6) % 7; // lunes = 0
          return (
            <section key={`${y}-${m}`} className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold capitalize">
                {new Date(y, m, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" })}
              </h2>
              <div className="grid grid-cols-7 overflow-hidden rounded-md border-l border-t border-border">
                {DIAS_SEMANA.map((d) => (
                  <div
                    key={d}
                    className="border-b border-r border-border bg-muted px-2 py-1.5 text-xs font-medium text-muted-foreground"
                  >
                    {d}
                  </div>
                ))}
                {Array.from({ length: offset }, (_, i) => (
                  <div key={`e${i}`} className="border-b border-r border-border bg-page/40" />
                ))}
                {Array.from({ length: diasDelMes }, (_, i) => {
                  const d = i + 1;
                  const iso = toISO(y, m, d);
                  const finde = [5, 6].includes((offset + i) % 7);
                  const fuera = quienes(iso);
                  const alerta = fuera.length >= ALERTA_PERSONAS;
                  const feriado = FERIADOS[iso];
                  return (
                    <div
                      key={iso}
                      title={fuera.map((f) => f.nombre).join(", ")}
                      className={cn(
                        "flex min-h-[64px] flex-col gap-1 border-b border-r border-border p-1 sm:min-h-[92px] sm:p-1.5",
                        finde || feriado ? "bg-muted" : "bg-card",
                        alerta && "ring-2 ring-inset ring-warning"
                      )}
                    >
                      <div className="flex items-baseline justify-between text-xs font-semibold">
                        <span
                          className={cn(
                            iso === hoyISO &&
                              "flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
                          )}
                        >
                          {d}
                        </span>
                        {alerta && (
                          <span className="hidden text-[11px] font-medium text-warning sm:inline">
                            {fuera.length} afuera
                          </span>
                        )}
                      </div>
                      {feriado && (
                        <span className="hidden text-[11px] leading-tight text-muted-foreground sm:block">
                          {feriado}
                        </span>
                      )}
                      {fuera.map((f) => (
                        <span
                          key={f.id}
                          className="h-2 truncate rounded-sm text-[0px] text-white sm:h-auto sm:px-1.5 sm:py-0.5 sm:text-[11px] sm:font-semibold"
                          style={{ background: f.color }}
                        >
                          {f.nombreCorto}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm ring-2 ring-inset ring-warning" /> {ALERTA_PERSONAS} o más personas afuera
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border border-border bg-muted" /> Fin de semana o feriado
          </span>
        </div>
      </div>

      {/* Personas */}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Persona</TableHead>
            <TableHead>Vacaciones</TableHead>
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="text-center text-muted-foreground">
                Todavía no hay nadie cargado.
              </TableCell>
            </TableRow>
          )}
          {items.map((it) => (
            <TableRow key={it.id}>
              <TableCell className="font-medium">
                <span className="flex items-center gap-2">
                  <span className="h-3 w-3 flex-none rounded-sm" style={{ background: it.color }} />
                  {it.nombre}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">{resumen(it)}</TableCell>
              <TableCell className="text-right">
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="edit" onClick={() => setEditing(it)}>
                    Editar
                  </Button>
                  <Button size="sm" variant="delete" onClick={() => setConfirmTarget(it)}>
                    Borrar
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing === "new" ? "Agregar persona" : "Editar vacaciones"}
        className="max-w-lg"
      >
        {editing !== null && (
          <VacacionForm
            key={editing === "new" ? "new" : editing.id}
            item={editing === "new" ? null : editing}
            empleados={empleados.filter(
              (e) => !items.some((it) => it.employeeId === e.id && (editing === "new" || it.id !== editing.id))
            )}
            colorSugerido={VACACION_COLORS[items.length % VACACION_COLORS.length]}
            onDone={() => {
              setEditing(null);
              router.refresh();
            }}
            onCancel={() => setEditing(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
        title="Borrar persona"
        className="max-w-md"
      >
        {confirmTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              ¿Seguro que querés borrar a{" "}
              <span className="font-medium text-foreground">{confirmTarget.nombre}</span> del calendario,
              con todas sus vacaciones? No se puede deshacer.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirmTarget(null)}>
                Cancelar
              </Button>
              <Button variant="destructive" disabled={deleting} onClick={() => performDelete(confirmTarget)}>
                {deleting ? "Borrando..." : "Sí, borrar"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}

function VacacionForm({
  item,
  empleados,
  colorSugerido,
  onDone,
  onCancel,
}: {
  item: VacacionItem | null;
  empleados: EmpleadoOption[];
  colorSugerido: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [employee, setEmployee] = useState(item?.employeeId ?? "");
  const [apodo, setApodo] = useState(item?.apodo ?? "");
  const [color, setColor] = useState(item?.color ?? colorSugerido);
  const [periodos, setPeriodos] = useState<VacacionPeriodo[]>(
    item && item.periodos.length > 0 ? item.periodos : [{ desde: "", hasta: "" }]
  );
  const [saving, setSaving] = useState(false);

  function setPeriodo(i: number, campo: keyof VacacionPeriodo, valor: string) {
    setPeriodos((prev) => prev.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData();
    formData.set("employee", employee);
    formData.set("apodo", apodo);
    formData.set("color", color);
    formData.set("periodos", JSON.stringify(periodos));
    setSaving(true);
    const result = item ? await updateVacacion(item.id, formData) : await createVacacion(formData);
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }
    toast.success("Vacaciones guardadas.");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="vac-empleado">Empleado</Label>
        <Select id="vac-empleado" value={employee} onChange={(e) => setEmployee(e.target.value)} required>
          <option value="" disabled>
            Elegí un empleado
          </option>
          {/* Si la ficha es de alguien dado de baja, igual se muestra. */}
          {item && !empleados.some((e) => e.id === item.employeeId) && (
            <option value={item.employeeId}>{item.nombre}</option>
          )}
          {empleados.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="vac-apodo">Cómo aparece en el calendario (opcional)</Label>
        <Input
          id="vac-apodo"
          value={apodo}
          maxLength={30}
          placeholder="Ej: Pajarito, Flor — vacío = primer nombre"
          onChange={(e) => setApodo(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>Color</Label>
        <div className="flex flex-wrap gap-2">
          {VACACION_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn(
                "h-8 w-8 rounded-md transition-shadow",
                color === c && "ring-2 ring-primary ring-offset-2"
              )}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Períodos</Label>
        {periodos.map((p, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              aria-label="Desde"
              value={p.desde}
              onChange={(e) => setPeriodo(i, "desde", e.target.value)}
              className="w-auto flex-1"
            />
            <span className="text-sm text-muted-foreground">al</span>
            <Input
              type="date"
              aria-label="Hasta"
              value={p.hasta}
              min={p.desde || undefined}
              onChange={(e) => setPeriodo(i, "hasta", e.target.value)}
              className="w-auto flex-1"
            />
            <span className="w-14 text-xs text-muted-foreground">
              {p.desde && p.hasta && p.hasta >= p.desde ? `${dias(p)} días` : ""}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Quitar período"
              onClick={() =>
                setPeriodos((prev) => (prev.length === 1 ? [{ desde: "", hasta: "" }] : prev.filter((_, j) => j !== i)))
              }
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPeriodos((prev) => [...prev, { desde: "", hasta: "" }])}
          >
            <Plus className="h-4 w-4" /> Agregar período
          </Button>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
