import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { obtenerConfiguracion } from "@/lib/configuracion";
import { ConfiguracionClient } from "./configuracion-client";

// Pantalla chica, solo OWNER — es un ajuste global de toda la empresa, no
// un módulo por usuario (por eso chequea el rol directo en vez de usar
// requireModuleAccess/RestrictableModule, mismo criterio que "esAdmin" en
// fabrica-proyectos/page.tsx). Pedido de Ariel, 2026-12-01: poder cambiar
// el piso de stock de fábrica él mismo, sin pedírmelo cada vez.
export default async function ConfiguracionPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }
  if (session.user.role !== "OWNER") {
    redirect("/");
  }

  const config = await obtenerConfiguracion();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Configuración</h1>
        <p className="text-sm text-muted-foreground">Ajustes globales de PayFlow.</p>
      </div>
      <ConfiguracionClient stockMinimoFabricacion={config.stockMinimoFabricacion} />
    </div>
  );
}
