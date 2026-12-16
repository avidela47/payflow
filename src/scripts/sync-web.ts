import "dotenv/config";
import { connectDB } from "@/lib/db";
import { SensorFuente } from "@/models/SensorFuente";
import { enviarItemsAWeb, precioValido, webSyncActivo } from "@/lib/web-sync";

// Compara Stock → Sensores y fuentes de PayFlow con los productos de la web
// (itelsasas.com), emparejando por código, y opcionalmente deja la web igual
// a PayFlow (precio U$D y stock).
//
//   npx tsx src/scripts/sync-web.ts           → solo informa, no cambia nada
//   npx tsx src/scripts/sync-web.ts --apply   → manda a la web precio y stock
//                                               de todos los códigos que coinciden
//
// Necesita WEB_SYNC_URL y WEB_SYNC_KEY en .env. Los productos que están solo
// en un lado se listan pero no se crean ni se borran.

type WebProduct = { code: string; name: string; priceUSD: number; stock: number; category?: string };

async function main() {
  const apply = process.argv.includes("--apply");
  if (!webSyncActivo()) throw new Error("Faltan WEB_SYNC_URL / WEB_SYNC_KEY en .env");

  const url = process.env.WEB_SYNC_URL!.trim().replace(/\/+$/, "");
  const res = await fetch(`${url}/api/sync/products`, {
    headers: { "x-sync-key": process.env.WEB_SYNC_KEY!.trim() },
  });
  if (!res.ok) throw new Error(`La web respondió ${res.status}: ${await res.text()}`);
  const { products: web } = (await res.json()) as { products: WebProduct[] };

  await connectDB();
  const pf = await SensorFuente.find({}).select("codigo descripcion precio stockActual").lean();

  const webPorCodigo = new Map(web.map((p) => [String(p.code).trim().toUpperCase(), p]));
  const pfPorCodigo = new Map(pf.map((p) => [p.codigo, p]));

  const coinciden = pf.filter((p) => webPorCodigo.has(p.codigo));
  const soloPayflow = pf.filter((p) => !webPorCodigo.has(p.codigo));
  const soloWeb = web.filter((p) => !pfPorCodigo.has(String(p.code).trim().toUpperCase()));

  const conDiferencias = coinciden
    .map((p) => {
      const w = webPorCodigo.get(p.codigo)!;
      const stockWeb = Math.max(0, Math.floor(p.stockActual ?? 0));
      return {
        codigo: p.codigo,
        precioWeb: w.priceUSD,
        precioPayflow: p.precio ?? 0,
        stockWeb: w.stock,
        stockPayflow: p.stockActual ?? 0,
        // Precio 0 o vacío en PayFlow nunca se manda: no cuenta como cambio.
        cambiaPrecio: precioValido(p.precio) && Number(w.priceUSD) !== p.precio,
        cambiaStock: Number(w.stock) !== stockWeb,
      };
    })
    .filter((d) => d.cambiaPrecio || d.cambiaStock);

  console.log(`PayFlow: ${pf.length} sensores/fuentes · Web: ${web.length} productos`);
  console.log(`Coinciden por código: ${coinciden.length} (con diferencias: ${conDiferencias.length})`);
  if (conDiferencias.length) {
    console.table(
      conDiferencias.map((d) => ({
        codigo: d.codigo,
        "precio web": d.precioWeb,
        "precio PayFlow": d.precioPayflow,
        "stock web": d.stockWeb,
        "stock PayFlow": d.stockPayflow,
      }))
    );
  }
  const sinPrecio = coinciden.filter((p) => !precioValido(p.precio));
  if (sinPrecio.length) {
    console.log(`\nCon precio 0 o vacío en PayFlow (${sinPrecio.length}): la web conserva su precio, solo se manda el stock.`);
    console.log(sinPrecio.map((p) => `  ${p.codigo}  (web: ${webPorCodigo.get(p.codigo)!.priceUSD})`).join("\n"));
  }

  console.log(`\nSolo en PayFlow (${soloPayflow.length}, no se crean en la web):`);
  console.log(soloPayflow.map((p) => `  ${p.codigo}  ${p.descripcion}`).join("\n") || "  —");
  console.log(`\nSolo en la web (${soloWeb.length}, quedan como están):`);
  console.log(soloWeb.map((p) => `  ${p.code}  ${p.name}`).join("\n") || "  —");

  if (!apply) {
    console.log("\nModo informe: no se cambió nada. Con --apply se manda PayFlow → web.");
    return;
  }

  const r = await enviarItemsAWeb(
    coinciden.map((p) => ({ code: p.codigo, priceUSD: p.precio ?? 0, stock: p.stockActual ?? 0 }))
  );
  if (!r.ok) {
    console.error("Error al actualizar la web:", r.error ?? r.errores);
    process.exitCode = 1;
    return;
  }
  console.log(`\nWeb actualizada: ${r.actualizados?.length ?? 0} cambiados, ${r.sinCambios?.length ?? 0} ya estaban iguales.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
