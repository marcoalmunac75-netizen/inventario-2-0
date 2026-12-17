/**
 * Monitoreo de impresoras en vivo: lecturas que envía el agente instalado en la red de la empresa
 * (carpeta "Agente impresoras"). Solo se leen aquí; el agente escribe con su propia clave.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { Activo } from "@/lib/inventory";
import { normSerie } from "@/lib/tecnosop";

export type LecturaImpresora = Database["public"]["Tables"]["impresora_lecturas"]["Row"];
export type AgenteImpresoras = Database["public"]["Tables"]["agentes_impresoras"]["Row"];
export interface PaginasDia {
  ip: string;
  dia: string;
  paginas: number;
  contador_final: number;
}
export interface Toner {
  nombre: string;
  pct: number | null;
}

/** Sin lecturas por más de esto, la impresora se muestra "sin datos" (el agente lee cada 5 min). */
export const MIN_SIN_DATOS = 15;
export const TONER_BAJO = 10;
export const REFRESCO_MS = 60_000;

export type EstadoVivo = "caida" | "alerta" | "sin-datos" | "ok";
export const TEXTO_ESTADO: Record<EstadoVivo, string> = {
  caida: "Sin respuesta",
  alerta: "Con alerta",
  "sin-datos": "Sin datos recientes",
  ok: "En línea",
};
const ORDEN: Record<EstadoVivo, number> = { caida: 0, alerta: 1, "sin-datos": 2, ok: 3 };

export function toners(l: Pick<LecturaImpresora, "toner">): Toner[] {
  if (!Array.isArray(l.toner)) return [];
  return l.toner.flatMap((t) => {
    if (!t || typeof t !== "object" || Array.isArray(t)) return [];
    const nombre = typeof t["nombre"] === "string" ? t["nombre"] : "";
    const pct = typeof t["pct"] === "number" ? t["pct"] : null;
    return nombre ? [{ nombre, pct }] : [];
  });
}

/** Cartuchos de tóner o tinta (deja fuera el depósito de residuos y otros consumibles). */
export const esTonerUtil = (t: Toner) =>
  !/waste|residu|desecho|drum|tambor|fuser|fusor/i.test(t.nombre);

export function minutosDesde(iso: string, ahora: Date) {
  return Math.max(0, (ahora.getTime() - new Date(iso).getTime()) / 60_000);
}

export function alertasDe(l: LecturaImpresora): string[] {
  const res = [...(l.errores ?? [])];
  for (const t of toners(l)) {
    if (
      esTonerUtil(t) &&
      t.pct !== null &&
      t.pct <= TONER_BAJO &&
      !res.some((e) => /t[oó]ner/i.test(e) && /sin/i.test(e))
    )
      res.push(`${t.nombre} ${t.pct}%`);
  }
  return res;
}

export function estadoVivo(l: LecturaImpresora, ahora: Date): EstadoVivo {
  if (minutosDesde(l.leido_at, ahora) > MIN_SIN_DATOS) return "sin-datos";
  if (!l.responde || l.estado === "detenida") return "caida";
  if (l.estado === "advertencia" || alertasDe(l).length > 0) return "alerta";
  return "ok";
}

export function ordenar(ls: LecturaImpresora[], ahora: Date) {
  return [...ls].sort(
    (a, b) =>
      ORDEN[estadoVivo(a, ahora)] - ORDEN[estadoVivo(b, ahora)] ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
}

/** MAC solo con sus 12 dígitos hexadecimales, o "" si no es una MAC (ej. "SIN INFORMACIÓN"). */
export function normMac(m: string) {
  const h = (m ?? "").toUpperCase().replace(/[^0-9A-F]/g, "");
  return h.length === 12 &&
    !/[G-Z]/i.test((m ?? "").replace(/[\s:.-]/g, "").replace(/[0-9A-F]/gi, ""))
    ? h
    : "";
}

/** La impresora informa una MAC distinta a la registrada en su activo. */
export function macDistinta(l: Pick<LecturaImpresora, "mac">, activo: Activo | null) {
  const a = activo ? normMac(activo.mac) : "";
  const b = normMac(l.mac);
  return !!a && !!b && a !== b;
}

export type ControlSerie =
  | { tipo: "ok"; activo: Activo }
  | { tipo: "distinta"; activo: Activo }
  | { tipo: "no-registrada" }
  | { tipo: "ip-distinta"; activo: Activo };

/**
 * Compara la serie que informa la impresora con el inventario.
 * - ok: hay un activo con esa serie y la misma IP.
 * - ip-distinta: la serie está en el inventario, pero registrada con otra IP.
 * - distinta: en esa IP el inventario tiene otra impresora (otra serie): se cambió o el dato está mal.
 * - no-registrada: ningún activo tiene esa serie ni esa IP.
 * Sin respuesta o sin serie informada: null (no se puede revisar).
 */
export function controlSerie(l: LecturaImpresora, inventario: Activo[]): ControlSerie | null {
  const s = normSerie(l.serie);
  if (!l.responde || !s) return null;
  const porSerie = inventario.find((a) => a.serie && normSerie(a.serie) === s);
  if (porSerie) {
    const ip = porSerie.ip.trim();
    return /^\d+\.\d+\.\d+\.\d+$/.test(ip) && ip !== l.ip
      ? { tipo: "ip-distinta", activo: porSerie }
      : { tipo: "ok", activo: porSerie };
  }
  const porIp = inventario.find((a) => a.ip.trim() === l.ip && /IMPRESORA/i.test(a.tipo));
  return porIp ? { tipo: "distinta", activo: porIp } : { tipo: "no-registrada" };
}

/** Une la lectura con su activo del inventario: por serie, si no por MAC, si no por IP. */
export function activoDe(l: LecturaImpresora, inventario: Activo[]) {
  const s = normSerie(l.serie);
  const m = normMac(l.mac);
  return (
    (s && inventario.find((a) => a.serie && normSerie(a.serie) === s)) ||
    (m && inventario.find((a) => normMac(a.mac) === m)) ||
    inventario.find((a) => a.ip.trim() === l.ip && /IMPRESORA/i.test(a.tipo)) ||
    null
  );
}

const diaLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function paginasDe(diarias: PaginasDia[], ip: string, ahora: Date) {
  const hoy = diaLocal(ahora);
  const mes = hoy.slice(0, 7);
  const propias = diarias.filter((d) => d.ip === ip);
  return {
    hoy: propias.find((d) => d.dia.slice(0, 10) === hoy)?.paginas ?? 0,
    mes: propias
      .filter((d) => d.dia.slice(0, 7) === mes)
      .reduce((s, d) => s + Number(d.paginas), 0),
  };
}

export function haceTexto(min: number) {
  if (min < 1) return "hace menos de 1 min";
  if (min < 60) return `hace ${Math.floor(min)} min`;
  if (min < 48 * 60) return `hace ${Math.floor(min / 60)} h`;
  return `hace ${Math.floor(min / 1440)} días`;
}

/** La base todavía no tiene las tablas del agente (falta aplicar la migración 0003). */
export function faltaActivar(error: unknown) {
  const e = error as { code?: string; message?: string } | null;
  return (
    !!e &&
    (["PGRST202", "PGRST205", "42883", "42P01"].includes(e.code ?? "") ||
      /could not find the function/i.test(e.message ?? ""))
  );
}

export function useUltimasLecturas() {
  return useQuery({
    queryKey: ["impresoras-vivo"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ultimas_lecturas_impresoras");
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: REFRESCO_MS,
    retry: (n, e) => !faltaActivar(e) && n < 2,
  });
}

export function usePaginasDiarias(activo: boolean) {
  return useQuery({
    queryKey: ["impresoras-paginas"],
    enabled: activo,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("paginas_diarias_impresoras", { dias: 31 });
      if (error) throw error;
      return (data ?? []) as PaginasDia[];
    },
    refetchInterval: 5 * REFRESCO_MS,
    retry: false,
  });
}

export function useAgentes(activo: boolean) {
  return useQuery({
    queryKey: ["agentes-impresoras"],
    enabled: activo,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agentes_impresoras")
        .select("*")
        .order("creado_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: REFRESCO_MS,
    retry: false,
  });
}

export function useCrearAgente() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (nombre: string) => {
      const { data, error } = await supabase.rpc("crear_agente_impresoras", { nombre });
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["agentes-impresoras"] }),
  });
}
