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
