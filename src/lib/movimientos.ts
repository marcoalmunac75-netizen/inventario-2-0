/**
 * Movimientos del mes: el historial (activo_eventos) de todos los equipos en un período,
 * clasificado en altas, bajas, cambios de usuario, préstamos, traslados, etc.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Evento } from "@/lib/eventos";

export const CATEGORIAS = [
  "alta",
  "baja",
  "usuario",
  "prestamo",
  "fin-prestamo",
  "danado",
  "traslado",
  "otro",
] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export const TEXTO_CATEGORIA: Record<Categoria, string> = {
  alta: "Altas",
  baja: "Bajas",
  usuario: "Cambios de usuario",
  prestamo: "Préstamos",
  "fin-prestamo": "Préstamos devueltos",
  danado: "Equipos dañados",
  traslado: "Traslados",
  otro: "Otros cambios",
};

const K = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();

export function clasificar(e: Evento): Categoria {
  if (e.tipo_evento === "alta") return "alta";
  if (e.tipo_evento === "baja") return "baja";
  if (e.campo === "estado") {
    const antes = K(e.valor_anterior);
    const ahora = K(e.valor_nuevo);
    if (ahora === "BAJA") return "baja";
    if (ahora === "PRESTAMO") return "prestamo";
    if (antes === "PRESTAMO") return "fin-prestamo";
    if (ahora === "DANADO") return "danado";
    return "otro";
  }
  if (e.campo === "usuario") return "usuario";
  if (e.campo === "ubicacion") return "traslado";
  return "otro";
}

/** Altas o bajas que ocurrieron de a muchas en el mismo minuto: carga o reemplazo de la planilla. */
export const MINIMO_MASIVO = 20;

export function idsMasivos(eventos: Evento[]): Set<number> {
  const grupos = new Map<string, Evento[]>();
  for (const e of eventos) {
    if (e.tipo_evento !== "alta" && e.tipo_evento !== "baja") continue;
    const k = `${e.tipo_evento}|${e.creado_at.slice(0, 16)}`;
    grupos.set(k, [...(grupos.get(k) ?? []), e]);
  }
  const ids = new Set<number>();
  for (const g of grupos.values()) if (g.length >= MINIMO_MASIVO) for (const e of g) ids.add(e.id);
  return ids;
}

export interface Resumen {
  porCategoria: Record<Categoria, number>;
  masivas: { altas: number; bajas: number };
  equipos: number;
  porPersona: [string, number][];
  total: number;
}

export function resumir(eventos: Evento[]): Resumen {
  const masivos = idsMasivos(eventos);
  const porCategoria = Object.fromEntries(CATEGORIAS.map((c) => [c, 0])) as Record<
    Categoria,
    number
  >;
  const masivas = { altas: 0, bajas: 0 };
  const personas = new Map<string, number>();
  for (const e of eventos) {
    if (masivos.has(e.id)) {
      if (e.tipo_evento === "alta") masivas.altas++;
      else masivas.bajas++;
      continue;
    }
    porCategoria[clasificar(e)]++;
    const p = e.usuario_email || "sistema";
    personas.set(p, (personas.get(p) ?? 0) + 1);
  }
  return {
    porCategoria,
    masivas,
    equipos: new Set(eventos.filter((e) => !masivos.has(e.id)).map((e) => e.activo_id)).size,
    porPersona: [...personas.entries()].sort((a, b) => b[1] - a[1]),
    total: eventos.length - masivos.size,
  };
}

/** Inicio y fin (exclusivo) de un mes "AAAA-MM" en hora local, como ISO. */
export function rangoMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return { desde: new Date(a, m - 1, 1).toISOString(), hasta: new Date(a, m, 1).toISOString() };
}

export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(a, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function mesSiguiente(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(a, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function mesActual(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const NOMBRES_MES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
export function nombreMes(mes: string, conAnio = true): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return `${NOMBRES_MES[m - 1] ?? ""}${conAnio ? ` ${a}` : ""}`;
}

/** Eventos de todos los equipos entre dos fechas (la base entrega de a 1000 filas). */
export function useEventosEntre(desde: string, hasta: string) {
  return useQuery({
    queryKey: ["eventos-periodo", desde, hasta],
    queryFn: async () => {
      const filas: Evento[] = [];
      for (let i = 0; i < 50; i++) {
        const { data, error } = await supabase
          .from("activo_eventos")
          .select("*")
          .gte("creado_at", desde)
          .lt("creado_at", hasta)
          .order("creado_at", { ascending: false })
          .order("id", { ascending: false })
          .range(i * 1000, i * 1000 + 999);
        if (error) throw error;
        filas.push(...((data ?? []) as Evento[]));
        if (!data || data.length < 1000) break;
      }
      return filas;
    },
  });
}
