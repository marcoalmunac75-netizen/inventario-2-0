import { toCsv, type Activo } from "@/lib/inventory";

export const hoyArchivo = () => new Date().toISOString().slice(0, 10);

/** Descarga los activos como CSV (con BOM para que Excel lea bien los acentos). */
export function exportarCsv(list: Activo[], filename: string) {
  const blob = new Blob(["\uFEFF" + toCsv(list)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Descarga filas como CSV con separador ";" (el que Excel en español abre en columnas). */
export function descargarCsv(
  nombre: string,
  encabezado: string[],
  filas: (string | number | null)[][],
) {
  const celda = (v: string | number | null) => {
    const s = v === null ? "" : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const texto = [encabezado, ...filas].map((f) => f.map(celda).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + texto], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
