"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Search, Download, Trash2, Pencil } from "lucide-react";
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
} from "firebase/firestore";
import { dbProyectos } from "@/lib/firebase-proyectos";
import { TEAM, TEAM_ALL, PROYECTO_COLORS } from "@/lib/proyectos-team";
import { notificarProyectoNuevo, notificarEstadoFinal } from "@/lib/proyectos-notify";
import { logActivity } from "@/lib/proyectos-activity";
import { crearControlDesdeProyecto, CTL_COLS } from "@/lib/control-en-vivo";
import { useQuienSos, QuienSos } from "./quien-sos";
import { Cronograma } from "./cronograma";
import { InfoUtil } from "./info-util";
import { Notificaciones } from "./notificaciones";
import {
  PROYECTO_PRIORIDADES,
  prioridadLabel,
  prioridadBadgeVariant,
  proyectoEstadoLabel,
  proyectoEstadoBadgeVariant,
  type ProyectoEstado,
  type ProyectoPrioridad,
} from "@/lib/proyectos-estados";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { formatFechaISO } from "@/lib/fecha";

export type ClienteOption = { id: string; nombre: string };

// Para el checklist de Seguros de Gestión de Proyectos — viene de Employee
// (Mongo), NO de una lista hardcodeada (a diferencia de TEAM/proyectos-team.ts,
// que se mantiene fijo a propósito para la identidad de "quién sos" del
// tablero). Acá es al revés: es gente real con DNI para pedir un seguro,
// tiene que salir de Empleados. `nac` es opcional porque Employee no tenía
// fecha de nacimiento — se agregó el campo (ver models/Employee.ts) pero
// puede venir vacío en los que ya existían.
export type EmpleadoOption = { id: string; nombre: string; apellido: string; dni?: string; nac?: string };

// Forma MÍNIMA que PayFlow necesita de un documento de "projects" en
// Firestore. A propósito es un tipo abierto ([key: string]: unknown): la
// colección es compartida con otras pestañas del tablero original (Gestión
// de Proyectos, Arquitectura) y tiene más campos (obra, aspectos, computos,
// carpeta, necesario, arqProjectId, notasPeg, checklist, contactosObra...)
// que PayFlow todavía no edita. Tipar solo lo que usamos, y escribir SIEMPRE
// con { merge: true }, evita que este módulo pise o borre datos de esas
// otras pantallas al guardar.
// Un "cómputo de luminarias aprobado" cargado a mano sobre el proyecto — es
// una tablita de seguimiento (fecha/entregado/link de Dropbox/aprobado), NO
// es el Generador de Cómputos (/computos, otra colección, "computosGen").
// Port de buildComputosBlock (líneas 2894-2950 del original).
export type ComputoAprobado = {
  id: string;
  fecha?: string;
  entregado?: boolean;
  link?: string;
  aprobado?: boolean;
};

// ── Gestión de Proyectos (Fase 1b) — campos exclusivos de esa sección.
// Port de buildGestionBlocks y los 6 bloques que arma (líneas 3415-3703 del
// original: Seguros, Alojamiento, Contactos de obra, Checklist de obra,
// Diagrama de Gantt, Informes enviados).
export type SeguroOtro = { id: string; nombre: string; dni?: string; nac?: string };
export type Seguros = {
  empleados?: string[]; // ids de Employee (Mongo) tildados para este seguro
  otros?: SeguroOtro[]; // gente que no está en Empleados (subcontratistas, etc.)
  desde?: string;
  hasta?: string;
  datos?: string;
  enviado?: boolean;
  enviadoTxt?: string;
  sacados?: boolean;
};
export type Alojamiento = { link?: string; desde?: string; hasta?: string; reservado?: boolean };
export type ContactoObra = { id: string; nombre: string; apellido?: string; telefono?: string };
export type ChecklistObraItem = { id: string; texto: string; necesario: boolean; realizado: boolean };
export type GanttFile = { fileId: string; name: string; size: number; subido?: string };
export type Informe = { id: string; nombre: string; fecha?: string };

export type ProyectoDoc = {
  id: string;
  name: string;
  color: string;
  members: string[];
  start?: string;
  end?: string;
  notes?: string;
  section: string;
  priority: ProyectoPrioridad;
  status: ProyectoEstado;
  fechaVenta?: string;
  clienteId?: string;
  clienteNombre?: string;
  // Necesario del proyecto, Aspectos importantes y Cómputos aprobados — no
  // se usan en esta lista, viven en el detalle (pipeline-detail-client.tsx),
  // pero el tipo es compartido porque ambas pantallas leen el mismo doc.
  necesario?: Record<string, boolean>;
  aspectos?: string;
  computos?: ComputoAprobado[];
  // Exclusivos de Gestión de Proyectos (section "gestion").
  seguros?: Seguros;
  alojamiento?: Alojamiento;
  contactosObra?: ContactoObra[];
  checkObra?: ChecklistObraItem[];
  ganttFile?: GanttFile;
  ganttLink?: string;
  informes?: Informe[];
  [key: string]: unknown;
};

// Las tres secciones que hoy arma PayFlow sobre esta misma colección
// Firestore ("projects"), discriminadas por `section` — mismo patrón que el
// original (DEPTS). "proyectos" es el valor interno histórico de
// Arquitectura (se mantiene por compatibilidad con datos ya guardados).
export type ProyectosSection = "pipeline" | "proyectos" | "gestion";

function seccionLabel(section: ProyectosSection): string {
  if (section === "proyectos") return "ARQUITECTURA";
  if (section === "gestion") return "GESTION DE PROYECTOS";
  return "PROYECTOS";
}

// Ruta de la lista/detalle de cada sección — para armar links y el botón
// "volver" sin repetir el mismo condicional en todos lados.
export function seccionBasePath(section: string): string {
  if (section === "proyectos") return "/arquitectura";
  if (section === "gestion") return "/gestion-de-proyectos";
  return "/pipeline";
}

function ProyectoForm({
  clientes,
  quienSos,
  section,
  proyecto,
  onDone,
}: {
  clientes: ClienteOption[];
  quienSos: string;
  section: ProyectosSection;
  // Si viene, el formulario edita ese proyecto en vez de crear uno nuevo.
  proyecto?: ProyectoDoc;
  onDone: () => void;
}) {
  const editando = !!proyecto;
  const [saving, setSaving] = useState(false);
  const [nombre, setNombre] = useState(proyecto?.name ?? "");
  const [clienteId, setClienteId] = useState(proyecto?.clienteId ?? "");
  const [inicio, setInicio] = useState(proyecto?.start ?? "");
  const [fin, setFin] = useState(proyecto?.end ?? "");
  const [prioridad, setPrioridad] = useState<ProyectoPrioridad>(proyecto?.priority ?? "media");
  const [color, setColor] = useState(proyecto?.color || PROYECTO_COLORS[0]);
  const [miembros, setMiembros] = useState<string[]>(proyecto?.members ?? []);
  // Si el cliente guardado ya no está en la lista de PayFlow, se lo muestra
  // igual para no perderlo al editar otra cosa.
  const clienteHuerfano =
    proyecto?.clienteId && !clientes.some((c) => c.id === proyecto.clienteId)
      ? { id: proyecto.clienteId, nombre: proyecto.clienteNombre || "(cliente borrado)" }
      : null;

  function toggleMiembro(id: string) {
    setMiembros((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!nombre.trim()) {
      toast.error("Falta el nombre del proyecto.");
      return;
    }
    setSaving(true);
    if (proyecto) {
      try {
        const cliente =
          clientes.find((c) => c.id === clienteId) ?? (clienteHuerfano?.id === clienteId ? clienteHuerfano : undefined);
        const cambios = {
          name: nombre.trim(),
          color,
          members: miembros,
          start: inicio || "",
          end: fin || "",
          priority: prioridad,
          clienteId: cliente?.id ?? "",
          clienteNombre: cliente?.nombre ?? "",
        };
        // merge: true — solo se tocan estos campos, el resto del doc
        // (checklists, seguros, cómputos, etc.) queda intacto.
        await setDoc(doc(dbProyectos, "projects", proyecto.id), cambios, { merge: true });
        logActivity("edito el proyecto", cambios.name, quienSos);
        // Mantiene nombre y cliente de la ficha de Control en vivo (si existe).
        if (
          section === "pipeline" &&
          (cambios.name !== proyecto.name || cambios.clienteId !== (proyecto.clienteId ?? ""))
        ) {
          updateDoc(doc(dbProyectos, CTL_COLS.proy, `cp_${proyecto.id}`), {
            nombre: cambios.name,
            clienteId: cambios.clienteId || null,
            clienteNombre: cambios.clienteNombre,
            actualizado: Date.now(),
          }).catch(() => {
            /* sin ficha en Control: no pasa nada */
          });
        }
        toast.success("Proyecto actualizado.");
        onDone();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Ocurrió un error.");
      } finally {
        setSaving(false);
      }
      return;
    }
    try {
      const cliente = clientes.find((c) => c.id === clienteId);
      const ref = doc(collection(dbProyectos, "projects"));
      const data: ProyectoDoc = {
        id: ref.id,
        name: nombre.trim(),
        color,
        members: miembros,
        // Strings vacíos, no undefined — Firestore rechaza `undefined` como
        // valor de campo en un setDoc sin merge (bug real: crear un proyecto
        // sin fechas o sin cliente tiraba error antes de este fix).
        start: inicio || "",
        end: fin || "",
        section,
        priority: prioridad,
        status: "activo",
        clienteId: cliente?.id ?? "",
        clienteNombre: cliente?.nombre ?? "",
      };
      await setDoc(ref, data);
      notificarProyectoNuevo(data, quienSos);
      logActivity("creo el proyecto", data.name, quienSos);
      // Todo proyecto nuevo del Pipeline entra solo a Control en vivo, en
      // "Ingreso / Ingeniería". Si falla (p.ej. reglas de Firestore) no
      // frena la creación del proyecto.
      if (section === "pipeline") {
        crearControlDesdeProyecto(data, quienSos).catch((err) =>
          console.error("Control en vivo: no se pudo crear la ficha", err)
        );
      }
      toast.success("Proyecto creado.");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ocurrió un error.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nombre">Nombre</Label>
        <Input id="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del proyecto" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="cliente">Cliente (opcional)</Label>
        <Select id="cliente" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
          <option value="">Sin cliente</option>
          {clienteHuerfano && <option value={clienteHuerfano.id}>{clienteHuerfano.nombre}</option>}
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inicio">Fecha inicio</Label>
          <Input id="inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fin">Fecha fin</Label>
          <Input id="fin" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="prioridad">Prioridad</Label>
          <Select id="prioridad" value={prioridad} onChange={(e) => setPrioridad(e.target.value as ProyectoPrioridad)}>
            {PROYECTO_PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                {prioridadLabel(p)}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="color">Color</Label>
          <Input id="color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 p-1" />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label>Miembros</Label>
        <div className="flex flex-wrap gap-1.5">
          {TEAM.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => toggleMiembro(m.id)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                miembros.includes(m.id)
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={saving}>
          {editando ? (saving ? "Guardando..." : "Guardar cambios") : saving ? "Creando..." : "Crear proyecto"}
        </Button>
      </div>
    </form>
  );
}

function miembrosNombres(ids: string[]): string {
  if (!ids || ids.length === 0) return "—";
  return ids
    .map((id) => TEAM_ALL.find((m) => m.id === id)?.name)
    .filter(Boolean)
    .join(", ");
}

async function cambiarEstado(p: ProyectoDoc, estado: ProyectoEstado, quienSos: string) {
  const ref = doc(dbProyectos, "projects", p.id);
  const estadoAnterior = p.status;
  let fechaVenta = p.fechaVenta;
  if (estado === "vendido") {
    fechaVenta = p.fechaVenta ?? new Date().toISOString();
    await setDoc(ref, { status: "vendido", fechaVenta }, { merge: true });
  } else {
    await setDoc(ref, { status: estado }, { merge: true });
  }
  // Igual que el original: solo se notifica cuando el estado REALMENTE
  // cambia a vendido/finalizado, no en cada edición mientras ya está en ese
  // estado.
  if (estado !== estadoAnterior && (estado === "vendido" || estado === "finalizado")) {
    notificarEstadoFinal({ ...p, fechaVenta }, estado, quienSos);
  }
  if (estado !== estadoAnterior) {
    logActivity(`cambio el estado del proyecto a ${proyectoEstadoLabel(estado, p.section === "proyectos")}`, p.name, quienSos);
  }
}

async function borrarProyecto(id: string) {
  // Se borran también sus tareas — evita dejar huérfanas en la colección
  // "tasks" (la app original no deja claro si hace este cascade; se opta
  // por el comportamiento más seguro).
  const tareasSnap = await getDocs(query(collection(dbProyectos, "tasks"), where("projId", "==", id)));
  await Promise.all(tareasSnap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(dbProyectos, "projects", id));
}

function exportarExcel(filename: string, rows: (string | number)[][]) {
  import("xlsx").then((XLSX) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Proyectos");
    XLSX.writeFile(wb, filename);
  });
}

function ProyectosTabla({
  items,
  quienSos,
  section,
  onDelete,
  onEdit,
}: {
  items: ProyectoDoc[];
  quienSos: string;
  section: ProyectosSection;
  onDelete: (id: string) => void;
  onEdit: (p: ProyectoDoc) => void;
}) {
  const isArq = section === "proyectos";
  const base = seccionBasePath(section);
  if (items.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">Sin proyectos.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Proyecto</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead>Equipo</TableHead>
          <TableHead>Fechas</TableHead>
          <TableHead>Prioridad</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead className="text-right">Acciones</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((p) => (
          <TableRow key={p.id}>
            <TableCell>
              <div className="flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                <Link href={`${base}/${p.id}`} className="font-medium hover:underline">
                  {p.name}
                </Link>
              </div>
            </TableCell>
            <TableCell>{p.clienteNombre || "—"}</TableCell>
            <TableCell className="text-sm text-muted-foreground">{miembrosNombres(p.members)}</TableCell>
            <TableCell className="text-xs text-muted-foreground">
              {p.start ? formatFechaISO(p.start) : "—"}
              {" – "}
              {p.end ? formatFechaISO(p.end) : "—"}
            </TableCell>
            <TableCell>
              <Badge variant={prioridadBadgeVariant(p.priority)}>{prioridadLabel(p.priority)}</Badge>
            </TableCell>
            <TableCell>
              <Select
                value={p.status}
                onChange={(e) =>
                  cambiarEstado(p, e.target.value as ProyectoEstado, quienSos).catch(() =>
                    toast.error("No se pudo cambiar el estado.")
                  )
                }
                className="h-8 w-32 text-xs"
              >
                <option value="activo">Activo</option>
                {!isArq && <option value="vendido">Vendido</option>}
                <option value="finalizado">{isArq ? "Terminado" : "Finalizado"}</option>
              </Select>
            </TableCell>
            <TableCell className="text-right">
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="outline" asChild>
                  <Link href={`${base}/${p.id}`}>Ver</Link>
                </Button>
                <Button size="sm" variant="outline" onClick={() => onEdit(p)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </Button>
                <Button
                  size="sm"
                  variant="delete"
                  className="h-8 w-8 p-0"
                  title="Borrar"
                  onClick={() => {
                    if (confirm(`¿Borrar "${p.name}" y sus tareas? No se puede deshacer.`)) {
                      onDelete(p.id);
                    }
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function PipelineClient({
  clientes,
  section = "pipeline",
}: {
  clientes: ClienteOption[];
  section?: ProyectosSection;
}) {
  const isArq = section === "proyectos";
  const [proyectos, setProyectos] = useState<ProyectoDoc[] | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [creandoOpen, setCreandoOpen] = useState(false);
  const [editando, setEditando] = useState<ProyectoDoc | null>(null);
  const [vista, setVista] = useState<"tablero" | "cronograma" | "info">("tablero");
  const { quienSos, elegir } = useQuienSos();

  useEffect(() => {
    const q = query(collection(dbProyectos, "projects"), where("section", "==", section));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setProyectos(snap.docs.map((d) => d.data() as ProyectoDoc));
      },
      (err) => {
        console.error(err);
        toast.error(`No se pudo conectar con la base de ${seccionLabel(section)}.`);
      }
    );
    return () => unsub();
  }, [section]);

  const filtrados = useMemo(() => {
    if (!proyectos) return [];
    const term = busqueda.trim().toLowerCase();
    return proyectos.filter(
      (p) => !term || p.name.toLowerCase().includes(term) || (p.clienteNombre ?? "").toLowerCase().includes(term)
    );
  }, [proyectos, busqueda]);

  const activos = filtrados.filter((p) => p.status === "activo");
  const finalizados = filtrados.filter((p) => p.status === "finalizado");
  const vendidos = filtrados.filter((p) => p.status === "vendido");

  async function handleDelete(id: string) {
    try {
      await borrarProyecto(id);
      toast.success("Proyecto borrado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo borrar.");
    }
  }

  if (!quienSos) {
    return <QuienSos onElegir={elegir} />;
  }

  if (proyectos === null) {
    return <p className="text-sm text-muted-foreground">Cargando proyectos…</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex gap-1.5">
          <Button size="sm" variant={vista === "tablero" ? "default" : "outline"} onClick={() => setVista("tablero")}>
            Tablero
          </Button>
          <Button size="sm" variant={vista === "cronograma" ? "default" : "outline"} onClick={() => setVista("cronograma")}>
            Cronograma
          </Button>
          <Button size="sm" variant={vista === "info" ? "default" : "outline"} onClick={() => setVista("info")}>
            Info Útil
          </Button>
        </div>
        <Notificaciones nombresProyectos={proyectos.map((p) => p.name)} quienSos={quienSos} />
      </div>

      {vista !== "info" && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre o cliente..."
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            {vista === "tablero" && (
              <Button
                variant="outline"
                onClick={() =>
                  exportarExcel(
                    "proyectos-detalle.xlsx",
                    [
                      ["Proyecto", "Cliente", "Equipo", "Inicio", "Fin", "Prioridad", "Estado"],
                      ...activos.map((p) => [
                        p.name,
                        p.clienteNombre || "",
                        miembrosNombres(p.members),
                        p.start || "",
                        p.end || "",
                        prioridadLabel(p.priority),
                        proyectoEstadoLabel(p.status, isArq),
                      ]),
                    ]
                  )
                }
              >
                <Download className="h-4 w-4" />
                Exportar detalle a Excel
              </Button>
            )}
            <Button onClick={() => setCreandoOpen(true)}>
              <Plus className="h-4 w-4" />
              Nuevo proyecto
            </Button>
          </div>
        </div>
      )}

      {vista === "info" ? (
        <InfoUtil dept={section} />
      ) : vista === "cronograma" ? (
        <Cronograma proyectos={filtrados} />
      ) : (
        <>
          <ProyectosTabla items={activos} quienSos={quienSos} section={section} onDelete={handleDelete} onEdit={setEditando} />

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-muted-foreground">{isArq ? "Terminados" : "Finalizados"}</h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  exportarExcel(
                    "proyectos-finalizados.xlsx",
                    [
                      ["Proyecto", "Cliente", "Equipo"],
                      ...finalizados.map((p) => [p.name, p.clienteNombre || "", miembrosNombres(p.members)]),
                    ]
                  )
                }
              >
                <Download className="h-4 w-4" />
                Exportar Excel
              </Button>
            </div>
            <ProyectosTabla items={finalizados} quienSos={quienSos} section={section} onDelete={handleDelete} onEdit={setEditando} />
          </div>

          {!isArq && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-muted-foreground">Vendidos</h2>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    exportarExcel(
                      "proyectos-vendidos.xlsx",
                      [
                        ["Proyecto", "Cliente", "Fecha de venta"],
                        ...vendidos.map((p) => [
                          p.name,
                          p.clienteNombre || "",
                          p.fechaVenta ? new Date(p.fechaVenta).toLocaleDateString("es-AR") : "",
                        ]),
                      ]
                    )
                  }
                >
                  <Download className="h-4 w-4" />
                  Exportar Excel
                </Button>
              </div>
              <ProyectosTabla items={vendidos} quienSos={quienSos} section={section} onDelete={handleDelete} onEdit={setEditando} />
            </div>
          )}
        </>
      )}

      <Dialog
        open={creandoOpen}
        onOpenChange={setCreandoOpen}
        title={`Nuevo proyecto — ${seccionLabel(section)}`}
        className="max-w-lg"
      >
        {/* Se remonta en cada apertura para que no quede con datos viejos. */}
        {creandoOpen && (
          <ProyectoForm clientes={clientes} quienSos={quienSos} section={section} onDone={() => setCreandoOpen(false)} />
        )}
      </Dialog>

      <Dialog
        open={editando !== null}
        onOpenChange={(o) => {
          if (!o) setEditando(null);
        }}
        title={`Editar proyecto — ${seccionLabel(section)}`}
        className="max-w-lg"
      >
        {editando && (
          <ProyectoForm
            key={editando.id}
            clientes={clientes}
            quienSos={quienSos}
            section={section}
            proyecto={editando}
            onDone={() => setEditando(null)}
          />
        )}
      </Dialog>
    </div>
  );
}
