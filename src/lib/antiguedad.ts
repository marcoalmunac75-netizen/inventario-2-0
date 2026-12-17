/**
 * Antigüedad del parque. El inventario no guarda la fecha de compra, así que se estima:
 * 1. Con el término de garantía menos los años de garantía (por defecto 3, lo habitual en equipos corporativos).
 * 2. Si no hay garantía con fecha, con la fecha de entrega al usuario (el equipo tiene al menos esa edad).
 * 3. Sin ninguna de las dos, el equipo queda "sin fecha".
 */
import { hoyISO, leerTerminoGarantia } from "@/lib/garantia";
import type { Activo } from "@/lib/inventory";

export type Base = "garantia" | "entrega";

export interface Edad {
  activo: Activo;
  /** Fecha estimada de compra (AAAA-MM-DD) o null si no hay cómo estimarla. */
  compra: string | null;
  base: Base | null;
  /** Años con un decimal, o null. */
  anios: number | null;
}

export const TRAMOS = ["0-2", "2-4", "4-6", "6+", "sin-fecha"] as const;
export type Tramo = (typeof TRAMOS)[number];
export const TEXTO_TRAMO: Record<Tramo, string> = {
  "0-2": "Menos de 2 años",
  "2-4": "2 a 4 años",
  "4-6": "4 a 6 años",
  "6+": "Más de 6 años",
  "sin-fecha": "Sin fecha",
};
/** Desde esta edad un computador ya cumplió su vida útil habitual. */
export const VIDA_UTIL = 4;

const restarAnios = (iso: string, n: number) =>
  `${Number(iso.slice(0, 4)) - n}${iso.slice(4)}`.replace(/-02-29$/, "-02-28");

function aniosEntre(desde: string, hasta: string) {
  const ms = Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`);
  return Math.max(0, Math.round((ms / (365.25 * 86_400_000)) * 10) / 10);
}

export function edadDe(a: Activo, aniosGarantia = 3, hoy = hoyISO()): Edad {
  const t = leerTerminoGarantia(a.garantia);
  if (t) {
    const compra = restarAnios(t, aniosGarantia);
    return { activo: a, compra, base: "garantia", anios: aniosEntre(compra, hoy) };
  }
  const e = leerTerminoGarantia(a.fechaEntrega);
  if (e && e <= hoy) return { activo: a, compra: e, base: "entrega", anios: aniosEntre(e, hoy) };
  return { activo: a, compra: null, base: null, anios: null };
}

export function tramoDe(anios: number | null): Tramo {
  if (anios === null) return "sin-fecha";
  if (anios < 2) return "0-2";
  if (anios < 4) return "2-4";
  if (anios < 6) return "4-6";
  return "6+";
}

export interface Grupo {
  nombre: string;
  total: number;
  conFecha: number;
  promedio: number | null;
  tramos: Record<Tramo, number>;
  /** Equipos con VIDA_UTIL años o más. */
  cumplidos: number;
}

export function resumir(edades: Edad[], clave: (e: Edad) => string): Grupo[] {
  const mapa = new Map<string, Edad[]>();
  for (const e of edades) {
    const k = clave(e).trim() || "SIN INFORMACIÓN";
    mapa.set(k, [...(mapa.get(k) ?? []), e]);
  }
  return [...mapa.entries()]
    .map(([nombre, es]) => grupo(nombre, es))
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, "es"));
}

export function grupo(nombre: string, es: Edad[]): Grupo {
  const tramos = Object.fromEntries(TRAMOS.map((t) => [t, 0])) as Record<Tramo, number>;
  for (const e of es) tramos[tramoDe(e.anios)]++;
  const con = es.filter((e) => e.anios !== null);
  return {
    nombre,
    total: es.length,
    conFecha: con.length,
    promedio: con.length
      ? Math.round((con.reduce((s, e) => s + e.anios!, 0) / con.length) * 10) / 10
      : null,
    tramos,
    cumplidos: con.filter((e) => e.anios! >= VIDA_UTIL).length,
  };
}
