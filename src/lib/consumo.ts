/**
 * Consumo de impresión por mes, con los contadores que envía el agente de impresoras.
 * Páginas del mes = último contador del mes − último contador antes del mes.
 * Si el monitoreo empezó dentro del mes, se suma lo registrado día a día y el dato queda "parcial".
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PaginasDia } from "@/lib/impresoras-vivo";

export interface ConsumoMes {
  ip: string;
  paginas: number;
  parcial: boolean;
  diasConDatos: number;
}

const dia = (d: PaginasDia) => d.dia.slice(0, 10);

export function consumoMes(diarias: PaginasDia[], ip: string, mes: string): ConsumoMes | null {
  const propias = diarias.filter((d) => d.ip === ip).sort((a, b) => dia(a).localeCompare(dia(b)));
  const delMes = propias.filter((d) => dia(d).slice(0, 7) === mes);
  if (delMes.length === 0) return null;
  const antes = propias.filter((d) => dia(d).slice(0, 7) < mes).at(-1);
  const final = Number(delMes.at(-1)!.contador_final);
  if (antes && final >= Number(antes.contador_final)) {
    return {
      ip,
      paginas: final - Number(antes.contador_final),
      parcial: false,
      diasConDatos: delMes.length,
    };
  }
  return {
    ip,
    paginas: delMes.reduce((s, d) => s + Math.max(0, Number(d.paginas)), 0),
    parcial: true,
    diasConDatos: delMes.length,
  };
}

/** Páginas por día del mes, sumando todas las impresoras (para el gráfico). */
export function porDia(diarias: PaginasDia[], mes: string): { dia: string; paginas: number }[] {
  const mapa = new Map<string, number>();
  for (const d of diarias) {
    if (dia(d).slice(0, 7) !== mes) continue;
    mapa.set(dia(d), (mapa.get(dia(d)) ?? 0) + Math.max(0, Number(d.paginas)));
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([d, paginas]) => ({ dia: d, paginas }));
}

export function variacion(actual: number, anterior: number | null | undefined): number | null {
  if (anterior === null || anterior === undefined || anterior === 0) return null;
  return Math.round(((actual - anterior) / anterior) * 100);
}

/** Días desde el primer día de `mesInicio` hasta hoy (para pedir el período a la base). */
export function diasDesde(mesInicio: string, hoy = new Date()) {
  const [a, m] = mesInicio.split("-").map(Number) as [number, number];
  const ms = hoy.getTime() - new Date(a, m - 1, 1).getTime();
  return Math.min(400, Math.max(1, Math.ceil(ms / 86_400_000) + 1));
}

/** Páginas por día de cada impresora en los últimos `dias` días (la base entrega de a 1000 filas). */
export function usePaginasPeriodo(dias: number) {
  return useQuery({
    queryKey: ["impresoras-paginas-periodo", dias],
    queryFn: async () => {
      const filas: PaginasDia[] = [];
      for (let i = 0; i < 20; i++) {
        const { data, error } = await supabase
          .rpc("paginas_diarias_impresoras", { dias })
          .range(i * 1000, i * 1000 + 999);
        if (error) throw error;
        filas.push(...((data ?? []) as PaginasDia[]));
        if (!data || data.length < 1000) break;
      }
      return filas;
    },
    retry: false,
  });
}

/** Páginas de un mes contando solo hasta el día `diaMax` (para comparar un mes en curso). */
export function paginasHastaDia(
  diarias: PaginasDia[],
  ip: string,
  mes: string,
  diaMax: number,
): number {
  return diarias
    .filter(
      (d) => d.ip === ip && dia(d).slice(0, 7) === mes && Number(dia(d).slice(8, 10)) <= diaMax,
    )
    .reduce((s, d) => s + Math.max(0, Number(d.paginas)), 0);
}
