import qrcode from "qrcode-generator";

/**
 * Dirección pública del sistema. Los QR impresos apuntan aquí, aunque se generen desde la
 * vista previa de Lovable. Si el sistema cambia de dominio, hay que cambiarla y reimprimir.
 */
export const URL_PUBLICA = "https://inventario-2-0.lovable.app";

export const urlFicha = (id: string) => `${URL_PUBLICA}/equipo/${encodeURIComponent(id.trim())}`;

/**
 * Matriz del QR como trazado SVG (un cuadrado por módulo oscuro), con 4 módulos de margen
 * en blanco, que es lo que piden los lectores. Corrección de errores "M": sigue leyéndose
 * con ~15 % de la etiqueta rayada o sucia.
 */
export function qrSvg(texto: string): { tam: number; d: string } {
  const qr = qrcode(0, "M");
  qr.addData(texto, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const m = 4;
  let d = "";
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(f, c)) d += `M${c + m} ${f + m}h1v1h-1z`;
    }
  }
  return { tam: n + 2 * m, d };
}
