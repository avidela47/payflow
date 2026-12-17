"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { PO_ADMIN_STATUSES, PO_STATUS_LABEL, type PoStatus } from "@/lib/web-portal-tipos";
import { actualizarOrden } from "../../actions";

export function OrdenAcciones({ id, estado }: { id: string; estado: PoStatus }) {
  const router = useRouter();
  const [nuevo, setNuevo] = useState<PoStatus>(estado === "enviada" ? "recibida" : estado);
  const [nota, setNota] = useState("");
  const [notificar, setNotificar] = useState(true);
  const [pendiente, startTransition] = useTransition();

  const sinCambios = nuevo === estado && nota.trim() === "";

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (sinCambios) return;
    startTransition(async () => {
      const r = await actualizarOrden(id, { estado: nuevo, nota: nota.trim(), notificar });
      if (r.ok) {
        toast.success(notificar ? "Orden actualizada. Al cliente le llega un mail." : "Orden actualizada.");
        setNota("");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-sm">
      <h2 className="font-semibold">Actualizar orden</h2>
      <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="estado-oc">Estado</Label>
          <Select id="estado-oc" value={nuevo} onChange={(e) => setNuevo(e.target.value as PoStatus)}>
            {PO_ADMIN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PO_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="nota-oc">Mensaje para el cliente (opcional)</Label>
          <Textarea
            id="nota-oc"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Ej: fecha estimada de entrega, motivo del rechazo…"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={notificar}
            onChange={(e) => setNotificar(e.target.checked)}
            className="h-4 w-4"
          />
          Avisarle al cliente por mail
        </label>
        <Button type="submit" disabled={pendiente || sinCambios}>
          {pendiente ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
