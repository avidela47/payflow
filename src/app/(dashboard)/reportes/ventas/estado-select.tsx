"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

// 2026-12-11: filtro Todos / Pendientes / Cobrados del Detalle cronológico.
// Cambia ?estado= en la URL (sin perder el período) para que el link de
// impresión lleve el mismo filtro.
export function EstadoSelect({ value }: { value: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <select
      aria-label="Filtrar por estado"
      value={value}
      onChange={(e) => {
        const params = new URLSearchParams(searchParams.toString());
        if (e.target.value === "todos") params.delete("estado");
        else params.set("estado", e.target.value);
        const qs = params.toString();
        router.push(qs ? `${pathname}?${qs}` : pathname);
      }}
      className="h-8 rounded-md border border-input bg-background px-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
    >
      <option value="todos">Todos</option>
      <option value="pendientes">Pendientes</option>
      <option value="cobrados">Cobrados</option>
    </select>
  );
}
