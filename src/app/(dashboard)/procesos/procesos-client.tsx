"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { initMapaProcesos } from "./mapa-engine";

type SaveResult = { ok: true; version: number } | { ok: false; conflict?: boolean; error?: string };

async function guardar(json: string, version: number): Promise<SaveResult> {
  const res = await fetch("/api/procesos", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: json, version }),
    // Si se cierra la pestaña justo después de un cambio, que el último
    // guardado igual llegue (los navegadores limitan keepalive a 64 KB).
    keepalive: json.length < 60_000,
  });
  return (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as SaveResult;
}

// El editor es el JavaScript del HTML original (mapa-engine.ts): maneja su
// propio DOM dentro de este div, así que React solo lo monta y lo desmonta.
export function ProcesosClient({
  initialJson,
  initialVersion,
  initialStatus,
}: {
  initialJson: string | null;
  initialVersion: number;
  initialStatus: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const ctl = initMapaProcesos(ref.current, {
      initialJson,
      initialVersion,
      initialStatus,
      save: guardar,
      notify: (msg: string, tipo?: string) => (tipo === "error" ? toast.error(msg) : toast(msg)),
    });
    return () => ctl.destroy();
    // Solo al montar: los datos iniciales no cambian mientras se edita.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div id="procesos-app" ref={ref} />;
}
