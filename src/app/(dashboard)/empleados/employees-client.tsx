"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { Dialog } from "@/components/ui/dialog";
import { EmployeeForm, type EmployeeFormValues } from "./employee-form";
import { deleteEmployee, setEmployeeActive } from "./actions";
import EmployeeCard from "./employee-card";

export type EmployeeListItem = EmployeeFormValues & {
  id: string;
  active: boolean;
};

// Iniciales del nombre para el avatar circular.
function getInitials(nombre?: string, apellido?: string): string {
  const first = (nombre ?? "").trim();
  const last = (apellido ?? "").trim();
  if (first && last) return (first[0] + last[0]).toUpperCase();
  if (first) return first.slice(0, 2).toUpperCase();
  return "?";
}

// Color del avatar según el tipo de empleado (no por id como antes):
// rojo = monotributista, verde = relación de dependencia.
function avatarColorClass(category?: string): string {
  return category === "MONOTRIBUTISTA" ? "bg-destructive" : "bg-success";
}

// Avatar chico de la tabla (el disparador del hover).
function EmployeeAvatar({ emp }: { emp: EmployeeListItem }) {
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full">
      {emp.foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={emp.foto} alt="" className="h-full w-full object-cover" />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center text-[10px] font-bold text-white ${avatarColorClass(emp.category)}`}
        >
          {getInitials(emp.nombre, emp.apellido)}
        </div>
      )}
    </div>
  );
}

export function EmployeesClient({ employees }: { employees: EmployeeListItem[] }) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeListItem | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<EmployeeListItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [hoveredEmp, setHoveredEmp] = useState<EmployeeListItem | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // 2026-11-30, pedido de Ariel: poder pasar un empleado de Activo a Baja
  // (y viceversa) desde la propia columna Estado, sin tocar Editar/Borrar
  // que ya andaban bien. Reusa setEmployeeActive, que ya existía pero no
  // se llamaba desde ningún lado del cliente todavía.
  async function toggleActive(emp: EmployeeListItem) {
    setTogglingId(emp.id);
    const result = await setEmployeeActive(emp.id, !emp.active);
    setTogglingId(null);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }
    router.refresh();
  }

  async function performDelete(emp: EmployeeListItem) {
    setDeletingId(emp.id);
    const result = await deleteEmployee(emp.id);
    setDeletingId(null);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }

    toast.success("Empleado borrado.");
    setConfirmTarget(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Empleados</h1>
          <p className="text-sm text-muted-foreground">
            Ficha de cada persona: datos de contacto y tipo.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>Nuevo empleado</Button>
      </div>

      <Table compact>
        <TableHeader>
          <TableRow>
            <TableHead>Nombre</TableHead>
            <TableHead>DNI / CUIT</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Forma de pago</TableHead>
            <TableHead>Contacto</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead className="text-right">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {employees.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="text-center text-muted-foreground">
                Todavía no hay empleados cargados.
              </TableCell>
            </TableRow>
          )}
          {employees.map((emp) => (
            <TableRow key={emp.id}>
              <TableCell>
                <button
                  type="button"
                  className="flex min-w-0 items-center gap-2 rounded-md text-left transition-colors hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                  aria-label={`Ver ficha de ${emp.nombre} ${emp.apellido}`}
                  aria-haspopup="dialog"
                  onClick={() => setHoveredEmp(emp)}
                >
                  <EmployeeAvatar emp={emp} />
                  <div className="min-w-0 truncate font-medium">
                    {emp.nombre} {emp.apellido}
                  </div>
                </button>
              </TableCell>
              <TableCell className="truncate text-muted-foreground">
                {emp.dni ?? emp.cuit ?? "—"}
              </TableCell>
              <TableCell>
                <Badge variant={emp.category === "MONOTRIBUTISTA" ? "default" : "primary"}>
                  {emp.category === "MONOTRIBUTISTA"
                    ? `Monotributista${emp.monotributoCategoria ? ` (${emp.monotributoCategoria})` : ""}`
                    : "Empleado"}
                </Badge>
              </TableCell>
              <TableCell className="truncate text-muted-foreground">
                {emp.category === "EMPLEADO"
                  ? emp.paymentType === "POR_HORA"
                    ? "Por hora"
                    : "Sueldo fijo"
                  : "—"}
              </TableCell>
              <TableCell className="truncate text-muted-foreground">
                {emp.telefono || emp.email || "—"}
              </TableCell>
              <TableCell>
                <button
                  type="button"
                  disabled={togglingId === emp.id}
                  onClick={() => toggleActive(emp)}
                  title={emp.active ? "Pasar a Baja" : "Pasar a Activo"}
                  className="disabled:opacity-50"
                >
                  <Badge variant={emp.active ? "success" : "destructive"}>
                    {togglingId === emp.id ? "..." : emp.active ? "Activo" : "Baja"}
                  </Badge>
                </button>
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="edit"
                    onClick={() => setEditing(emp)}
                  >
                    Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="delete"
                    onClick={() => setConfirmTarget(emp)}
                  >
                    Borrar
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Dialog
        open={hoveredEmp !== null}
        onOpenChange={(open) => {
          if (!open) setHoveredEmp(null);
        }}
        className="employee-profile-dialog"
        contentClassName="employee-profile-dialog__content"
      >
        {hoveredEmp && (
          <EmployeeCard
            logo="/logo2.png"
            nombre={`${hoveredEmp.nombre} ${hoveredEmp.apellido}`.trim()}
            cargo={
              hoveredEmp.area ||
              (hoveredEmp.category === "MONOTRIBUTISTA" ? "Monotributista" : "Empleado")
            }
            imagen={hoveredEmp.foto}
            fallbackInitials={getInitials(hoveredEmp.nombre, hoveredEmp.apellido)}
            fallbackColorClass={avatarColorClass(hoveredEmp.category)}
            ingresoIso={hoveredEmp.fechaIngreso}
            activo={hoveredEmp.active}
            onVerPerfil={() => {
              setHoveredEmp(null);
              setEditing(hoveredEmp);
            }}
          />
        )}
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Nuevo empleado">
        <EmployeeForm mode="create" onSuccess={() => setCreateOpen(false)} />
      </Dialog>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing ? `${editing.nombre} ${editing.apellido}` : undefined}
      >
        {editing && (
          <EmployeeForm
            mode="edit"
            employeeId={editing.id}
            defaultValues={editing}
            onSuccess={() => setEditing(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
        title="Borrar empleado"
        className="max-w-md"
      >
        {confirmTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              ¿Seguro que querés borrar a{" "}
              <span className="font-medium text-foreground">
                {confirmTarget.nombre} {confirmTarget.apellido}
              </span>
              ? No se puede deshacer.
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
    </div>
  );
}