"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { collection, deleteDoc, doc, getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { dbProyectos } from "@/lib/firebase-proyectos";
import { logActivity } from "@/lib/proyectos-activity";
import { CTL_COLS } from "@/lib/control-en-vivo";
import { initControlEnVivo } from "./control-engine";

export type ControlCliente = { id: string; nombre: string; cuit: string };
export type ControlEmpleado = { id: string; nombre: string; apellido: string; dni: string; cuit: string };

type Doc = { id: string; [k: string]: unknown };

// Firestore no acepta `undefined` (mismo dcClean del adaptador original).
const limpiar = (o: unknown) => JSON.parse(JSON.stringify(o));

// ObjectId de Mongo generado en el navegador (timestamp + aleatorio): el
// módulo necesita el id del cliente nuevo en el momento, antes de que
// vuelva la respuesta del servidor.
function nuevoObjectId() {
  const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, "0");
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  return ts + rnd;
}

function errorFirestore(err: unknown) {
  console.error("Control en vivo:", err);
  const code = (err as { code?: string })?.code;
  toast.error(
    code === "permission-denied"
      ? "Firestore no permite guardar en Control en vivo: hay que habilitar las colecciones ctlProyectos, ctlObras y ctlAdjuntos en las reglas."
      : "No se pudo guardar en Control en vivo."
  );
}

// El módulo (control-engine.ts) dibuja su propio DOM dentro de este div;
// acá se le da el "store" que en el tablero armaba adaptador_firestore.js.
export function ControlClient({
  clientes,
  empleados,
  usuario,
}: {
  clientes: ControlCliente[];
  empleados: ControlEmpleado[];
  usuario: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const cache: Record<string, Doc[]> = {
      [CTL_COLS.proy]: [],
      [CTL_COLS.obras]: [],
      clientes: clientes.map((c) => ({ ...c })),
      empleados: empleados.map((e) => ({ ...e })),
    };

    const store = {
      list: (c: string) => cache[c] ?? (cache[c] = []),
      save: (c: string, o: Doc) => {
        if (c === "empleados") return; // se editan en Finanzas → Empleados
        if (c !== CTL_COLS.adj) {
          const a = cache[c] ?? (cache[c] = []);
          const i = a.findIndex((x) => x.id === o.id);
          if (i >= 0) a[i] = o;
          else a.push(o);
        }
        if (c === "clientes") {
          void fetch("/api/control/clientes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: o.id, nombre: o.nombre, cuit: o.cuit ?? "" }),
          })
            .then(async (r) => {
              const res = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
              if (res.ok) toast.success(`Cliente ${String(o.nombre)} agregado a Clientes.`);
              else toast.error(res.error ?? "No se pudo crear el cliente.");
            })
            .catch(() => toast.error("No se pudo crear el cliente."));
          return;
        }
        setDoc(doc(dbProyectos, c, o.id), limpiar(o)).catch(errorFirestore);
      },
      remove: (c: string, id: string) => {
        if (c === "clientes" || c === "empleados") return;
        cache[c] = (cache[c] ?? []).filter((x) => x.id !== id);
        deleteDoc(doc(dbProyectos, c, id)).catch(errorFirestore);
      },
      // Adjuntos: no se escuchan en vivo, se leen solo al abrirlos.
      get: (c: string, id: string) => getDoc(doc(dbProyectos, c, id)).then((s) => (s.exists() ? s.data() : null)),
    };

    const ctl = initControlEnVivo(ref.current, {
      store,
      user: () => usuario,
      onEvent: (ev: { accion: string; etapa?: string; nombre: string }) =>
        logActivity(`[Control] ${ev.accion}${ev.etapa ? ` «${ev.etapa}»` : ""}`, ev.nombre, usuario),
      newClientId: nuevoObjectId,
    });

    const unsubs = [CTL_COLS.proy, CTL_COLS.obras].map((c) =>
      onSnapshot(
        collection(dbProyectos, c),
        (snap) => {
          cache[c] = snap.docs.map((d) => d.data() as Doc);
          ctl.refresh();
        },
        (err) => {
          console.error(err);
          toast.error("No se pudo conectar con la base de Control en vivo.");
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
      ctl.destroy();
    };
    // Solo al montar: clientes/empleados se leen al entrar a la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={ref} />;
}
