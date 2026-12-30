"use client";

import * as React from "react";
import { Calendar } from "lucide-react";
import { abrirCalendario, completarFecha, enmascararFecha, errorFecha, formatFechaISO, parseFecha } from "@/lib/fecha";
import { cn } from "@/lib/utils";

type DateInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

const useIsoLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

// <input type="date"> muestra la fecha según el idioma del navegador de cada
// PC (mm/dd/aaaa si está en inglés) y no hay forma de fijarlo. Acá se escribe
// en un campo de texto dd/mm/aaaa y el input nativo queda oculto: guarda el
// valor ISO, lo manda en el formulario, dispara el onChange de siempre y abre
// el calendario. Para quien lo usa, es igual que un <input type="date">.
const DateInput = React.forwardRef<HTMLInputElement, DateInputProps>(
  (
    { className, value, defaultValue, onChange, name, form, min, max, id, disabled, required, onBlur, onKeyDown, placeholder, ...props },
    ref
  ) => {
    const nativo = React.useRef<HTMLInputElement>(null);
    const visible = React.useRef<HTMLInputElement>(null);
    const [texto, setTexto] = React.useState(() => formatFechaISO(String(value ?? defaultValue ?? ""), ""));

    React.useImperativeHandle(ref, () => visible.current as HTMLInputElement);

    // Si el valor cambió desde afuera (calendario, estado del padre), el texto
    // lo sigue. Un texto a medio escribir equivale a "" y no se pisa.
    useIsoLayoutEffect(() => {
      const iso = nativo.current?.value ?? "";
      if (iso !== parseFecha(texto)) setTexto(formatFechaISO(iso, ""));
    });

    useIsoLayoutEffect(() => {
      visible.current?.setCustomValidity(errorFecha(texto, min?.toString(), max?.toString()));
    }, [texto, min, max]);

    React.useEffect(() => {
      const formulario = nativo.current?.form;
      if (!formulario) return;
      // El evento sale antes de que el navegador restaure los valores.
      const alReiniciar = () => setTimeout(() => setTexto(formatFechaISO(nativo.current?.value, "")));
      formulario.addEventListener("reset", alReiniciar);
      return () => formulario.removeEventListener("reset", alReiniciar);
    }, []);

    function aplicar(nuevo: string) {
      setTexto(nuevo);
      visible.current?.setCustomValidity(errorFecha(nuevo, min?.toString(), max?.toString()));
      const input = nativo.current;
      const iso = parseFecha(nuevo);
      if (!input || input.value === iso) return;
      // Setter del prototipo + evento real: así React dispara onChange.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, iso);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    return (
      <div
        className={cn(
          "relative flex h-10 w-full items-center rounded-md border border-border bg-background px-3 py-2 text-base focus-within:ring-2 focus-within:ring-primary lg:text-sm",
          disabled && "cursor-not-allowed opacity-50",
          className
        )}
      >
        <input
          {...props}
          ref={visible}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder ?? "dd/mm/aaaa"}
          disabled={disabled}
          required={required}
          value={texto}
          onChange={(e) => {
            const { value: escrito, selectionStart } = e.target;
            aplicar(enmascararFecha(escrito, texto, selectionStart === escrito.length));
          }}
          onBlur={(e) => {
            aplicar(completarFecha(texto));
            onBlur?.(e);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") aplicar(completarFecha(texto));
            onKeyDown?.(e);
          }}
          className="w-full min-w-0 flex-1 bg-transparent placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed"
        />
        <button
          type="button"
          aria-label="Abrir calendario"
          disabled={disabled}
          onClick={() => nativo.current && abrirCalendario(nativo.current)}
          className="ml-1 shrink-0 rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed"
        >
          <Calendar className="h-4 w-4" />
        </button>
        <input
          ref={nativo}
          type="date"
          name={name}
          form={form}
          value={value}
          defaultValue={defaultValue}
          onChange={(e) => {
            setTexto((actual) => (parseFecha(actual) === e.target.value ? actual : formatFechaISO(e.target.value, "")));
            onChange?.(e);
          }}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 h-full w-8 opacity-0"
        />
      </div>
    );
  }
);
DateInput.displayName = "DateInput";

export { DateInput };
