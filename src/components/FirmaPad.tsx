import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";

/**
 * Recuadro para firmar con el dedo, lápiz o mouse. La firma queda dibujada en el
 * canvas, que sale tal cual al imprimir o guardar como PDF.
 */
export function FirmaPad({
  label,
  nombre,
  onCambio,
}: {
  label: string;
  nombre: string;
  /** Recibe la firma como PNG al terminar cada trazo, o null al borrarla. */
  onCambio?: (png: string | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const [vacia, setVacia] = useState(true);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    // Resolución real según la pantalla para que el trazo no salga pixelado.
    const ratio = Math.max(window.devicePixelRatio || 1, 2);
    const { width, height } = c.getBoundingClientRect();
    c.width = Math.round(width * ratio);
    c.height = Math.round(height * ratio);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  }, []);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dibujando.current = true;
    const { x, y } = punto(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    // Un toque sin mover también deja marca.
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setVacia(false);
  };

  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const { x, y } = punto(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const terminar = () => {
    if (!dibujando.current) return;
    dibujando.current = false;
    onCambio?.(canvas.current?.toDataURL("image/png") ?? null);
  };

  const limpiar = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    setVacia(true);
    onCambio?.(null);
  };

  return (
    <div className="flex flex-col">
      <div className="relative">
        <canvas
          ref={canvas}
          aria-label={`Firma: ${label}`}
          className="h-28 w-full touch-none print:h-20 rounded-md border border-dashed border-slate-300 bg-white print:rounded-none print:border-0"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          onPointerLeave={terminar}
        />
        {vacia && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 print:hidden">
            Firme aquí
          </span>
        )}
        {!vacia && (
          <button
            type="button"
            onClick={limpiar}
            className="absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-white/90 px-1.5 py-0.5 text-xs text-slate-500 hover:text-slate-900 print:hidden"
          >
            <Eraser className="h-3 w-3" /> Borrar
          </button>
        )}
      </div>
      <div className="border-t border-slate-800 pt-1.5 text-center text-xs">
        <div className="font-semibold">{nombre || " "}</div>
        <div className="text-slate-500">{label}</div>
      </div>
    </div>
  );
}
