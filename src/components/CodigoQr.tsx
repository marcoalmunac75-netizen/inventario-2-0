import { useMemo } from "react";
import { qrSvg } from "@/lib/qr";

/** Código QR vectorial: se imprime nítido en cualquier tamaño. */
export function CodigoQr({
  texto,
  className,
  titulo,
}: {
  texto: string;
  className?: string;
  titulo?: string;
}) {
  const { tam, d } = useMemo(() => qrSvg(texto), [texto]);
  return (
    <svg
      viewBox={`0 0 ${tam} ${tam}`}
      className={className}
      role="img"
      aria-label={titulo ?? `Código QR: ${texto}`}
      shapeRendering="crispEdges"
    >
      <rect width={tam} height={tam} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
