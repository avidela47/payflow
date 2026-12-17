// Portal de clientes de itelsasas.com administrado desde PayFlow (pedido de
// Ariel, 2026-12-17). Los clientes se registran y mandan consultas/OC desde
// la web; los datos y los archivos viven en el backend de la web. PayFlow
// es la pantalla de administración: cada acción de acá llama a la API de la
// web (/api/sync/portal/*) desde el servidor, con la misma clave que ya usa
// la sincronización de stock. Hay una sola copia de los datos, así que lo
// que se hace acá se ve en la web al instante y viceversa.
//
// Variables en .env (las mismas que la sincronización de stock):
//   WEB_SYNC_URL=http://127.0.0.1:5000
//   WEB_SYNC_KEY=<la misma clave que PAYFLOW_SYNC_KEY en la web>

export * from "@/lib/web-portal-tipos";

export class PortalWebError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function config() {
  const url = (process.env.WEB_SYNC_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.WEB_SYNC_KEY || "").trim();
  return url && key ? { url, key } : null;
}

export function portalWebActivo(): boolean {
  return config() !== null;
}

// Solo caracteres imprimibles en un header HTTP.
function actorHeader(actor?: string): string {
  return (actor || "").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").trim().slice(0, 60);
}

/** Llamada cruda a la web. Devuelve la Response para poder pasar archivos tal cual. */
export async function portalFetchRaw(
  path: string,
  init: { method?: string; body?: BodyInit; json?: unknown; actor?: string; timeoutMs?: number } = {}
): Promise<Response> {
  const cfg = config();
  if (!cfg) throw new PortalWebError("Conexión con la web apagada (faltan WEB_SYNC_URL/WEB_SYNC_KEY).", 503);

  const headers: Record<string, string> = { "x-sync-key": cfg.key };
  const actor = actorHeader(init.actor);
  if (actor) headers["x-sync-actor"] = actor;
  let body = init.body;
  if (init.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.json);
  }

  try {
    return await fetch(`${cfg.url}/api/sync/portal${path}`, {
      method: init.method || "GET",
      headers,
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(init.timeoutMs ?? 15000),
    });
  } catch (e) {
    console.error("[portal-web]", path, e);
    throw new PortalWebError("No se pudo conectar con la web. Probá de nuevo en un momento.");
  }
}

/** Llamada JSON a la web; tira PortalWebError con el mensaje de la web si falla. */
export async function portalFetch<T>(
  path: string,
  init: Parameters<typeof portalFetchRaw>[1] = {}
): Promise<T> {
  const res = await portalFetchRaw(path, init);
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; msg?: string };
  if (!res.ok) {
    throw new PortalWebError(data.message || data.msg || `La web respondió ${res.status}.`, res.status);
  }
  return data;
}

export function queryString(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export const isObjectId = (id: string) => /^[a-f0-9]{24}$/i.test(id);
