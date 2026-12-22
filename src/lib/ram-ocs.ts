import { sinDato } from "@/lib/calidad";
import { claveSerie, quitarAcentos } from "@/lib/importar";
import type { Activo } from "@/lib/inventory";
import { ramGb, TIPOS_COMPUTADOR } from "@/lib/renovacion";

/**
 * Compara la RAM del inventario con la que detectó OCS Inventory en cada equipo.
 * El cruce es por N° de serie: en OCS el equipo se llama NB-serie o PC-serie.
 */

/** Con más días que esto sin reportar, el dato de OCS se muestra pero no viene marcado. */
export const DIAS_VIGENTE = 90;

export interface FilaOcs {
  dispositivo: string;
  ramMb: number;
  /** Último inventario; null si la fecha no se pudo leer. */
  fecha: Date | null;
}

export interface DiferenciaRam {
  id: string;
  equipo: string;
  serie: string;
  usuario: string;
  antes: string;
  despues: string;
  dispositivo: string;
  dias: number | null;
  avisos: string[];
  /** true si viene marcada para aplicar. */
  sugerida: boolean;
}

/** Separa un CSV a mano: así las fechas DD-MM-AAAA no se leen como MM-DD-AAAA. */
export function leerCsv(texto: string): string[][] {
  const lineas = texto
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const primera = lineas[0] ?? "";
  const sep = [";", "\t", ","].find((s) => primera.includes(s)) ?? ";";
  return lineas.map((linea) => {
    const celdas: string[] = [];
    let actual = "";
    let comillas = false;
    for (let i = 0; i < linea.length; i++) {
      const c = linea[i]!;
      if (c === '"' && comillas && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else if (c === '"') comillas = !comillas;
      else if (c === sep && !comillas) {
        celdas.push(actual.trim());
        actual = "";
      } else actual += c;
    }
    celdas.push(actual.trim());
    return celdas;
  });
}

/** "22-12-2026 9:38" o "2026-12-22 09:38". */
export function fechaOcs(v: string): Date | null {
  const dma = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(v);
  const amd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(v);
  const [a, m, d] = dma ? [dma[3], dma[2], dma[1]] : amd ? [amd[1], amd[2], amd[3]] : [];
  if (!a || !m || !d || +m < 1 || +m > 12 || +d < 1 || +d > 31) return null;
  return new Date(+a, +m - 1, +d);
}

export function filasOcs(grid: unknown[][]): FilaOcs[] {
  const norm = (v: unknown) =>
    quitarAcentos(String(v ?? ""))
      .toUpperCase()
      .trim();
  const inicio = grid.findIndex(
    (f) => f.some((c) => norm(c) === "DISPOSITIVO") && f.some((c) => norm(c) === "RAM (MB)"),
  );
  if (inicio < 0)
    throw new Error('El archivo no parece de OCS: faltan las columnas "Dispositivo" y "RAM (MB)".');
  const enc = grid[inicio]!.map(norm);
  const cDisp = enc.indexOf("DISPOSITIVO");
  const cRam = enc.indexOf("RAM (MB)");
  const cFecha = enc.indexOf("ULTIMO INVENTARIO");
  return grid
    .slice(inicio + 1)
    .map((f) => ({
      dispositivo: String(f[cDisp] ?? "").trim(),
      ramMb: Number(String(f[cRam] ?? "").trim()),
      fecha: cFecha < 0 ? null : fechaOcs(String(f[cFecha] ?? "").trim()),
    }))
    .filter((f) => f.dispositivo && f.ramMb > 0);
}

export function compararRam(ocs: FilaOcs[], activos: Activo[], hoy = new Date()) {
  // Si un equipo aparece dos veces en OCS, vale el reporte más reciente.
  const porSerie = new Map<string, FilaOcs>();
  for (const f of ocs) {
    if (!/^(NB|PC|NT)-/i.test(f.dispositivo)) continue;
    const k = claveSerie(f.dispositivo.replace(/^(NB|PC|NT)-\s*/i, ""));
    const previo = porSerie.get(k);
    if (k && (!previo || (f.fecha?.getTime() ?? 0) > (previo.fecha?.getTime() ?? 0)))
      porSerie.set(k, f);
  }

  const computadores = activos.filter(
    (a) => TIPOS_COMPUTADOR.includes(a.tipo.trim().toUpperCase()) && !sinDato(a.serie),
  );
  const veces = new Map<string, string[]>();
  for (const a of computadores) {
    const k = claveSerie(a.serie);
    veces.set(k, [...(veces.get(k) ?? []), a.id]);
  }

  const diferencias: DiferenciaRam[] = [];
  let encontrados = 0;
  for (const a of computadores) {
    const k = claveSerie(a.serie);
    const o = porSerie.get(k);
    if (!o) continue;
    encontrados++;
    const gb = Math.round(o.ramMb / 1024);
    if (gb < 1 || (!sinDato(a.ram) && ramGb(a.ram) === gb)) continue;

    const dias = o.fecha
      ? Math.round(
          (new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime() -
            o.fecha.getTime()) /
            86_400_000,
        )
      : null;
    const antiguo = dias === null || dias > DIAS_VIGENTE;
    const aproximado = o.ramMb % 1024 !== 0;
    const avisos: string[] = [];
    if (dias === null) avisos.push("sin fecha de reporte");
    else if (antiguo) avisos.push(`no reporta hace ${dias} días`);
    if (aproximado) avisos.push("valor aproximado: parte de la RAM la usa el sistema");
    const otros = veces.get(k)!.filter((id) => id !== a.id);
    if (otros.length) avisos.push(`misma serie que ${otros.join(", ")}`);

    diferencias.push({
      id: a.id,
      equipo: `${a.tipo} · ${a.marca} ${a.modelo}`.trim(),
      serie: a.serie,
      usuario: a.usuario,
      antes: a.ram,
      despues: String(gb),
      dispositivo: o.dispositivo,
      dias,
      avisos,
      sugerida: !antiguo && !aproximado,
    });
  }
  diferencias.sort((x, y) => Number(y.sugerida) - Number(x.sugerida) || x.id.localeCompare(y.id));
  return { diferencias, encontrados, computadores: computadores.length };
}
