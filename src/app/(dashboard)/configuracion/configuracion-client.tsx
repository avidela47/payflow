"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actualizarStockMinimoFabricacion } from "./actions";

export function ConfiguracionClient({ stockMinimoFabricacion }: { stockMinimoFabricacion: number }) {
  const [valor, setValor] = useState(String(stockMinimoFabricacion));
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    const formData = new FormData(e.currentTarget);
    const result = await actualizarStockMinimoFabricacion(formData);
    setSaving(false);

    if (!result.ok) {
      toast.error(result.error ?? "Ocurrió un error.");
      return;
    }
    toast.success("Guardado.");
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-md flex-col gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="stockMinimoFabricacion">Piso de stock para fabricación</Label>
        <p className="text-xs text-muted-foreground">
          Cantidad de cada luminaria FABRICADA que nunca se usa para cubrir un pedido nuevo — al ejecutar
          una OT, se manda a fabricar lo que haga falta para no bajar de este número, aunque el stock total
          ya alcanzara para el pedido. Aplica igual a toda luminaria fabricada (no se configura por modelo)
          y no afecta el stock comprado (NACIONAL/IMPORTADA), que se sigue usando entero. 0 = sin piso,
          el comportamiento de siempre.
        </p>
        <Input
          id="stockMinimoFabricacion"
          name="stockMinimoFabricacion"
          type="number"
          min={0}
          step={1}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className="max-w-[160px]"
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
