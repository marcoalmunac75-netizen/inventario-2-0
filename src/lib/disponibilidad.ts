/**
 * Disponibilidad de impresoras en un mes, con las lecturas del agente (una cada ~5 minutos).
 * Una "caída" son lecturas seguidas sin respuesta; un "incidente" son lecturas seguidas con el mismo error.
 * Lecturas separadas por más de HUECO_MIN minutos son episodios distintos.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const INTERVALO_MIN = 5;
export const HUECO_MIN = 15;

/** Umbrales para recomendar pedir revisión a Tecnosop. */
export const UMBRAL = { disponibilidad: 97, atascos: 10, caidas: 5 };

export interface LecturaProblema {
  leido_at: string;
  ip: string;
  nombre: string;
  responde: boolean;
  estado: string;
  errores: string[];
}

export const TIPOS_ALERTA = ["atasco", "papel", "toner", "puerta", "servicio", "otro"] as const;
export type TipoAlerta = (typeof TIPOS_ALERTA)[number];
export const TEXTO_ALERTA: Record<TipoAlerta, string> = {
  atasco: "Atascos",
  papel: "Sin papel",
  toner: "Tóner",
  puerta: "Puerta abierta",
  servicio: "Servicio técnico",
  otro: "Otras",
};

export function tipoAlerta(error: string): TipoAlerta {
  const e = error
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (e.includes("atasco")) return "atasco";
  if (e.includes("papel") || e.includes("bandeja de entrada")) return "papel";
  if (e.includes("toner")) return "toner";
  if (e.includes("puerta")) return "puerta";
  if (e.includes("servicio") || e.includes("mantencion")) return "servicio";
  return "otro";
}

export interface Episodio {
  inicio: string;
  fin: string;
  minutos: number;
}

/** Agrupa marcas de tiempo (ISO) en episodios continuos. */
export function episodios(fechas: string[]): Episodio[] {
  const ts = [...fechas].sort();
  const res: Episodio[] = [];
  let ini: string | null = null;
  let ult: string | null = null;
  const cerrar = () => {
    if (ini && ult)
      res.push({
        inicio: ini,
        fin: ult,
        minutos: Math.round((Date.parse(ult) - Date.parse(ini)) / 60_000) + INTERVALO_MIN,
      });
  };
  for (const t of ts) {
    if (ult && (Date.parse(t) - Date.parse(ult)) / 60_000 > HUECO_MIN) {
      cerrar();
      ini = null;
    }
    if (!ini) ini = t;
    ult = t;
  }
  cerrar();
  return res;
}

export interface Disponibilidad {
  ip: string;
  nombre: string;
  lecturas: number;
  /** Porcentaje del tiempo monitoreado en que la impresora respondió, o null sin lecturas. */
  disponibilidad: number | null;
  horasCaida: number;
  caidas: Episodio[];
  incidentes: Record<TipoAlerta, number>;
  revisar: boolean;
}

export function calcular(
  ip: string,
  nombre: string,
  lecturas: number,
  problemas: LecturaProblema[],
): Disponibilidad {
  const propias = problemas.filter((p) => p.ip === ip);
  const caidas = episodios(
    propias.filter((p) => !p.responde || p.estado === "detenida").map((p) => p.leido_at),
  );
  const minCaida = caidas.reduce((s, e) => s + e.minutos, 0);
  const incidentes = Object.fromEntries(TIPOS_ALERTA.map((t) => [t, 0])) as Record<
    TipoAlerta,
    number
  >;
  for (const t of TIPOS_ALERTA) {
    const fechas = propias
      .filter((p) => p.responde && p.errores.some((e) => tipoAlerta(e) === t))
      .map((p) => p.leido_at);
    incidentes[t] = episodios(fechas).length;
  }
  const minMonitoreo = lecturas * INTERVALO_MIN;
  const disponibilidad = minMonitoreo
    ? Math.max(0, Math.round((1 - Math.min(minCaida, minMonitoreo) / minMonitoreo) * 1000) / 10)
    : null;
  return {
    ip,
    nombre,
    lecturas,
    disponibilidad,
    horasCaida: Math.round((minCaida / 60) * 10) / 10,
    caidas,
    incidentes,
    revisar:
      (disponibilidad !== null && disponibilidad < UMBRAL.disponibilidad) ||
      incidentes.atasco >= UMBRAL.atascos ||
      caidas.length >= UMBRAL.caidas ||
      incidentes.servicio > 0,
  };
}

/** Motivos legibles de por qué conviene pedir revisión. */
export function motivos(d: Disponibilidad): string[] {
  const m: string[] = [];
  if (d.disponibilidad !== null && d.disponibilidad < UMBRAL.disponibilidad)
    m.push(`disponibilidad ${String(d.disponibilidad).replace(".", ",")}%`);
  if (d.caidas.length >= UMBRAL.caidas) m.push(`${d.caidas.length} caídas`);
  if (d.incidentes.atasco >= UMBRAL.atascos) m.push(`${d.incidentes.atasco} atascos`);
  if (d.incidentes.servicio > 0) m.push("pidió servicio técnico");
  return m;
}

/** Lecturas con problema (sin respuesta o con advertencia) del período, de a 1000 filas. */
export function useProblemas(desde: string, hasta: string) {
  return useQuery({
    queryKey: ["impresoras-problemas", desde, hasta],
    queryFn: async () => {
      const filas: LecturaProblema[] = [];
      for (let i = 0; i < 100; i++) {
        const { data, error } = await supabase
          .from("impresora_lecturas")
          .select("leido_at, ip, nombre, responde, estado, errores")
          .gte("leido_at", desde)
          .lt("leido_at", hasta)
          .or("responde.eq.false,estado.neq.en-linea")
          .order("leido_at", { ascending: true })
          .order("id", { ascending: true })
          .range(i * 1000, i * 1000 + 999);
        if (error) throw error;
        filas.push(...((data ?? []) as LecturaProblema[]));
        if (!data || data.length < 1000) break;
      }
      return filas;
    },
    retry: false,
  });
}

/** Cuántas lecturas hubo de cada impresora en el período (base para el % de disponibilidad). */
export function useConteos(ips: string[], desde: string, hasta: string) {
  return useQuery({
    queryKey: ["impresoras-conteos", ips.join(","), desde, hasta],
    enabled: ips.length > 0,
    queryFn: async () => {
      const pares = await Promise.all(
        ips.map(async (ip) => {
          const { count, error } = await supabase
            .from("impresora_lecturas")
            .select("id", { count: "exact", head: true })
            .eq("ip", ip)
            .gte("leido_at", desde)
            .lt("leido_at", hasta);
          if (error) throw error;
          return [ip, count ?? 0] as const;
        }),
      );
      return new Map(pares);
    },
    retry: false,
  });
}
