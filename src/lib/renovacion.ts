import { diasHasta, hoyISO, terminoGarantia } from "@/lib/garantia";
import { quitarAcentos } from "@/lib/importar";
import type { Activo } from "@/lib/inventory";

/**
 * Plan de renovación: puntúa cada computador según riesgos que el inventario ya registra.
 * No estima la edad: usa el sistema operativo, cuánto lleva vencida la garantía, la RAM y el estado.
 */

export const TIPOS_COMPUTADOR = ["NOTEBOOK", "PC", "MINI PC", "SERVIDOR"];

/** Mayúsculas, sin tildes y con un solo espacio. */
const K = (s: string) => quitarAcentos(s).toUpperCase().replace(/\s+/g, " ").trim();

/** Windows sin actualizaciones de seguridad (Windows 10 terminó su soporte el 14-10-2025). */
const SIN_SOPORTE = new Set(["7", "8", "8.1", "10", "XP", "VISTA"]);

/** Lee la versión de Windows aun con errores de tipeo: "WINSOWS 11" → { server: false, version: "11" }. */
export function versionWindows(so: string): { server: boolean; version: string } | null {
  const k = K(so).replace(/\s+/g, "");
  const m = /^(W[A-Z]{3,7})(SERVER)?(\d{1,4}(?:\.1)?|XP|VISTA)$/.exec(k);
  if (!m || distancia(m[1]!, "WINDOWS") > 2) return null;
  let version = m[3]!;
  if (m[2] && /^0\d\d$/.test(version)) version = "2" + version; // "SERVER 016" → 2016
  return { server: !!m[2], version };
}

/** Forma estándar del sistema operativo, o null si no es Windows reconocible. */
export function soEstandar(so: string): string | null {
  const w = versionWindows(so);
  return w ? `WINDOWS ${w.server ? "SERVER " : ""}${w.version}` : null;
}

function distancia(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length]!;
}

/** GB de RAM si el campo trae un número razonable ("16", "8 GB"); null si no se sabe. */
export function ramGb(ram: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)/.exec(ram);
  if (!m) return null;
  const n = parseFloat(m[1]!.replace(",", "."));
  return n > 0 && n <= 128 ? n : null;
}

export type Prioridad = "urgente" | "planificar" | "al-dia";

export interface Motivo {
  texto: string;
  puntos: number;
}

export interface Evaluacion {
  activo: Activo;
  puntos: number;
  prioridad: Prioridad;
  motivos: Motivo[];
  /** Ya está en "GESTION CAMBIO DE EQUIPO": el reemplazo está en curso. */
  enProceso: boolean;
}

export const UMBRAL_URGENTE = 50;
export const UMBRAL_PLANIFICAR = 20;

export function evaluar(a: Activo, hoy = hoyISO()): Evaluacion {
  const motivos: Motivo[] = [];
  const w = versionWindows(a.so);
  if (w && !w.server && SIN_SOPORTE.has(w.version))
    motivos.push({ texto: `Windows ${w.version} sin soporte de seguridad`, puntos: 40 });
  if (w?.server && Number(w.version) < 2016)
    motivos.push({ texto: `Windows Server ${w.version} sin soporte`, puntos: 40 });
  if (K(a.estado) === "DANADO") motivos.push({ texto: "Equipo dañado", puntos: 40 });

  const t = terminoGarantia(a.garantia);
  if (t) {
    const anios = -diasHasta(t, hoy) / 365.25;
    if (anios >= 4)
      motivos.push({ texto: `Garantía vencida hace ${Math.floor(anios)} años`, puntos: 30 });
    else if (anios >= 2)
      motivos.push({ texto: `Garantía vencida hace ${Math.floor(anios)} años`, puntos: 20 });
    else if (anios > 0) motivos.push({ texto: "Garantía vencida hace menos de 2 años", puntos: 5 });
  }

  const ram = ramGb(a.ram);
  if (ram !== null && ram < 8) motivos.push({ texto: `Solo ${ram} GB de RAM`, puntos: 25 });
  else if (ram === 8 && a.tipo !== "SERVIDOR")
    motivos.push({ texto: "8 GB de RAM (justo para Windows 11)", puntos: 5 });

  const puntos = motivos.reduce((s, m) => s + m.puntos, 0);
  return {
    activo: a,
    puntos,
    motivos,
    prioridad:
      puntos >= UMBRAL_URGENTE ? "urgente" : puntos >= UMBRAL_PLANIFICAR ? "planificar" : "al-dia",
    enProceso: K(a.estado) === "GESTION CAMBIO DE EQUIPO",
  };
}

/** Computadores vigentes (sin los dados de baja), ordenados de mayor a menor prioridad. */
export function planRenovacion(list: Activo[], hoy = hoyISO()): Evaluacion[] {
  return list
    .filter((a) => TIPOS_COMPUTADOR.includes(K(a.tipo)) && K(a.estado) !== "BAJA")
    .map((a) => evaluar(a, hoy))
    .sort((x, y) => y.puntos - x.puntos || x.activo.id.localeCompare(y.activo.id));
}
