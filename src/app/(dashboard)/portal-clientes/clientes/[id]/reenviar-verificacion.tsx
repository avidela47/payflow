"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reenviarVerificacion } from "../../actions";

export function ReenviarVerificacion({ id }: { id: string }) {
  const [pendiente, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pendiente}
      onClick={() =>
        startTransition(async () => {
          const r = await reenviarVerificacion(id);
          if (r.ok) toast.success(r.message || "Mail de confirmación reenviado.");
          else toast.error(r.error);
        })
      }
    >
      {pendiente ? "Enviando…" : "Reenviar mail de confirmación"}
    </Button>
  );
}
