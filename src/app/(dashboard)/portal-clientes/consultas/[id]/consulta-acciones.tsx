"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { INQUIRY_STATUSES, INQUIRY_STATUS_LABEL, type InquiryStatus } from "@/lib/web-portal-tipos";
import { cambiarEstadoConsulta } from "../../actions";

const MAX_ARCHIVOS = 3;
const MAX_POR_ARCHIVO = 5 * 1024 * 1024;
const MAX_TOTAL = 7 * 1024 * 1024;
const TIPOS = ["application/pdf", "image/jpeg", "image/png"];

export function ConsultaAcciones({ id, estado }: { id: string; estado: InquiryStatus }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState("");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [cerrar, setCerrar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [pendiente, startTransition] = useTransition();

  function agregarArchivos(lista: FileList | null) {
    if (!lista) return;
    const nuevos = [...archivos];
    for (const f of Array.from(lista)) {
      if (!TIPOS.includes(f.type)) {
        toast.error(`"${f.name}" no es PDF, JPG ni PNG.`);
        continue;
      }
      if (f.size > MAX_POR_ARCHIVO) {
        toast.error(`"${f.name}" supera los 5 MB.`);
        continue;
      }
      nuevos.push(f);
    }
    if (nuevos.length > MAX_ARCHIVOS) toast.error(`Podés adjuntar hasta ${MAX_ARCHIVOS} archivos.`);
    const recortados = nuevos.slice(0, MAX_ARCHIVOS);
    if (recortados.reduce((acc, f) => acc + f.size, 0) > MAX_TOTAL) {
      toast.error("Los archivos juntos superan los 7 MB.");
      return;
    }
    setArchivos(recortados);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function responder(e: React.FormEvent) {
    e.preventDefault();
    if (texto.trim().length < 2 && archivos.length === 0) {
      toast.error("Escribí la respuesta o adjuntá un archivo.");
      return;
    }
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.set("texto", texto.trim());
      fd.set("cerrar", cerrar ? "true" : "false");
      for (const f of archivos) fd.append("archivos", f, f.name);
      const res = await fetch(`/api/portal-web/consultas/${id}/mensajes`, { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "No se pudo enviar la respuesta.");
        return;
      }
      toast.success("Respuesta enviada. Al cliente le llega un mail.");
      setTexto("");
      setArchivos([]);
      setCerrar(false);
      router.refresh();
    } catch {
      toast.error("No se pudo enviar la respuesta.");
    } finally {
      setEnviando(false);
    }
  }

  function cambiarEstado(nuevo: InquiryStatus) {
    startTransition(async () => {
      const r = await cambiarEstadoConsulta(id, nuevo);
      if (r.ok) {
        toast.success(`Consulta marcada como ${INQUIRY_STATUS_LABEL[nuevo].toLowerCase()}.`);
        router.refresh();
      } else toast.error(r.error);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={responder} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-sm">
        <Label htmlFor="respuesta">Responder al cliente</Label>
        {estado === "cerrada" && (
          <p className="text-xs text-muted-foreground">La consulta está cerrada. Si respondés, se vuelve a abrir.</p>
        )}
        <Textarea
          id="respuesta"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={5000}
          rows={4}
          placeholder="Escribí la respuesta…"
        />
        {archivos.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {archivos.map((f, i) => (
              <li
                key={`${f.name}-${i}`}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
              >
                <Paperclip className="h-3 w-3" />
                {f.name}
                <button
                  type="button"
                  aria-label={`Quitar ${f.name}`}
                  onClick={() => setArchivos(archivos.filter((_, j) => j !== i))}
                  className="ml-1 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => agregarArchivos(e.target.files)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={archivos.length >= MAX_ARCHIVOS}
            >
              <Paperclip className="h-4 w-4" />
              Adjuntar
            </Button>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={cerrar}
                onChange={(e) => setCerrar(e.target.checked)}
                className="h-4 w-4"
              />
              Cerrar la consulta con esta respuesta
            </label>
          </div>
          <Button type="submit" disabled={enviando}>
            <Send className="h-4 w-4" />
            {enviando ? "Enviando…" : "Enviar respuesta"}
          </Button>
        </div>
      </form>

      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Cambiar estado sin responder:</span>
        <div className="w-44">
          <Select
            aria-label="Estado de la consulta"
            value={estado}
            disabled={pendiente}
            onChange={(e) => cambiarEstado(e.target.value as InquiryStatus)}
          >
            {INQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {INQUIRY_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </div>
      </div>
    </div>
  );
}
