import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { avisar } from "@/lib/alertas";
import { quitarAcentos } from "@/lib/importar";
import { diasHasta, hoyISO } from "@/lib/garantia";
import { formatFecha } from "@/lib/inventory";

/** Leasing Activos: contratos y sus equipos. Van aparte del inventario. */

/** Desde cuántos días antes del término se avisa: da tiempo para decidir compra o devolución. */
export const DIAS_AVISO_LEASING = 90;
export const MONEDAS = ["CLP", "UF", "USD"] as const;
export const OPCIONES = ["POR DEFINIR", "COMPRA", "DEVOLUCIÓN"] as const;
export type Moneda = (typeof MONEDAS)[number];

export interface EquipoLeasing {
  tipo: string;
  marca: string;
  modelo: string;
  serie: string;
  usuario: string;
  area: string;
  ubicacion: string;
}

export interface Contrato {
  /** null mientras es nuevo. */
  id: number | null;
  proveedor: string;
  numero: string;
  empresa: string;
  inicio: string;
  termino: string;
  cuota: number;
  moneda: Moneda;
  opcion: string;
  observaciones: string;
  equipos: EquipoLeasing[];
}

export type EstadoLeasing = "por-iniciar" | "vigente" | "por-vencer" | "vencido";

export function estadoLeasing(c: Pick<Contrato, "inicio" | "termino">, hoy = hoyISO()): EstadoLeasing {
  const d = diasHasta(c.termino, hoy);
  if (d < 0) return "vencido";
  if (c.inicio > hoy) return "por-iniciar";
  return d <= DIAS_AVISO_LEASING ? "por-vencer" : "vigente";
}

/** En curso hoy: vigentes, incluidos los que están por vencer. */
export const enCurso = (c: Contrato, hoy = hoyISO()) =>
  ["vigente", "por-vencer"].includes(estadoLeasing(c, hoy));

/** Suma de cuotas de los contratos en curso, separada por moneda: nunca se mezclan. */
export function costoMensual(list: Contrato[], hoy = hoyISO()): { moneda: Moneda; total: number }[] {
  return MONEDAS.map((moneda) => ({
    moneda,
    // Se suma en centésimas para no arrastrar decimales imprecisos.
    total:
      list
        .filter((c) => c.moneda === moneda && enCurso(c, hoy))
        .reduce((n, c) => n + Math.round(c.cuota * 100), 0) / 100,
  })).filter((x) => x.total > 0);
}

export function formatMonto(n: number, moneda: Moneda): string {
  const dec = moneda === "CLP" ? 0 : 2;
  // Formato chileno a mano: no depende del idioma instalado en el equipo.
  const [ent, frac] = n.toFixed(dec).split(".");
  const texto = ent!.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (frac ? `,${frac}` : "");
  return moneda === "CLP" ? `$${texto}` : moneda === "UF" ? `UF ${texto}` : `US$ ${texto}`;
}

/** "1.250.000", "12,5" o "1250000". Devuelve null si no es un monto válido. */
export function leerMonto(v: string): number | null {
  const t = v.replace(/[\s$]/g, "");
  const n = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)
    ? Number(t.replace(/\./g, "").replace(",", "."))
    : /^\d+([.,]\d{1,2})?$/.test(t)
      ? Number(t.replace(",", "."))
      : NaN;
  return Number.isFinite(n) && n < 1e12 ? n : null;
}

export function buscarContratos(list: Contrato[], q: string): Contrato[] {
  const norm = (s: string) => quitarAcentos(s).toLowerCase();
  const s = norm(q).trim();
  if (!s) return list;
  return list.filter((c) =>
    [c.proveedor, c.numero, c.empresa, c.observaciones, ...c.equipos.flatMap((e) => Object.values(e))].some(
      (v) => norm(String(v)).includes(s),
    ),
  );
}

export const LEASING_KEY = ["leasing"] as const;

export function useLeasing() {
  return useQuery({
    queryKey: LEASING_KEY,
    retry: false,
    queryFn: async (): Promise<Contrato[]> => {
      const out: Contrato[] = [];
      for (let desde = 0; ; desde += 500) {
        const { data, error } = await supabase
          .from("leasing_contratos")
          .select("*, leasing_equipos(*)")
          .order("termino")
          .order("id")
          .order("id", { referencedTable: "leasing_equipos" })
          .range(desde, desde + 499);
        if (error) throw error;
        out.push(
          ...data.map(({ leasing_equipos, creado_at: _c, ...c }) => ({
            ...c,
            cuota: Number(c.cuota),
            moneda: c.moneda as Moneda,
            equipos: leasing_equipos.map(({ id: _i, contrato_id: _k, ...e }) => e),
          })),
        );
        if (data.length < 500) return out;
      }
    },
  });
}

/** true si el error indica que aún no se ejecuta el SQL que crea las tablas. */
export const faltanTablas = (e: unknown) =>
  ["42P01", "PGRST205", "PGRST200"].includes((e as { code?: string } | null)?.code ?? "");

const nombre = (c: Pick<Contrato, "proveedor" | "numero">) =>
  [c.proveedor, c.numero].filter(Boolean).join(" · ");

export function useGuardarLeasing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ equipos, ...contrato }: Contrato) => {
      const { error } = await supabase.rpc("guardar_leasing", {
        contrato: contrato as unknown as Json,
        equipos: equipos as unknown as Json,
      });
      if (error) throw error;
    },
    onSuccess: (_d, c) => {
      avisar(`${c.id === null ? "Nuevo leasing" : "Leasing modificado"}: ${nombre(c)}`, [
        `Vigencia: ${formatFecha(c.inicio)} a ${formatFecha(c.termino)}`,
        `Cuota mensual: ${formatMonto(c.cuota, c.moneda)}`,
        `Al término: ${c.opcion}`,
        `Equipos: ${c.equipos.length}`,
      ]);
      return qc.invalidateQueries({ queryKey: LEASING_KEY });
    },
  });
}

export function useEliminarLeasing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: Contrato) => {
      // select(): sin permiso la base no falla, solo no borra ninguna fila.
      const { data, error } = await supabase
        .from("leasing_contratos")
        .delete()
        .eq("id", c.id!)
        .select("id");
      if (error) throw error;
      if (!data.length) throw new Error("No se eliminó ningún contrato");
    },
    onSuccess: (_d, c) => {
      avisar(`Leasing eliminado: ${nombre(c)}`, [
        `Vigencia: ${formatFecha(c.inicio)} a ${formatFecha(c.termino)}`,
        `Cuota mensual: ${formatMonto(c.cuota, c.moneda)}`,
        ...c.equipos.map((e) => `${e.tipo} ${e.marca} ${e.modelo} · serie ${e.serie || "—"}`),
      ]);
      return qc.invalidateQueries({ queryKey: LEASING_KEY });
    },
  });
}

export const TEXTO_ESTADO: Record<EstadoLeasing, string> = {
  "por-iniciar": "Por iniciar",
  vigente: "Vigente",
  "por-vencer": "Por vencer",
  vencido: "Vencido",
};

/** Hojas del Excel: contratos y equipos. */
export function hojasLeasing(list: Contrato[], hoy = hoyISO()) {
  // Número de serie de Excel: así la fecha llega como fecha y no como texto.
  const fecha = (iso: string) => ({ fecha: Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569 });
  return {
    Contratos: [
      ["PROVEEDOR", "N° DE CONTRATO", "EMPRESA", "INICIO", "TÉRMINO", "ESTADO", "DÍAS RESTANTES", "CUOTA MENSUAL", "MONEDA", "AL TÉRMINO", "EQUIPOS", "OBSERVACIONES"],
      ...list.map((c) => [
        c.proveedor, c.numero, c.empresa, fecha(c.inicio), fecha(c.termino), TEXTO_ESTADO[estadoLeasing(c, hoy)],
        diasHasta(c.termino, hoy), c.cuota, c.moneda, c.opcion, c.equipos.length, c.observaciones,
      ]),
    ],
    Equipos: [
      ["PROVEEDOR", "N° DE CONTRATO", "TÉRMINO", "TIPO", "MARCA", "MODELO", "N° DE SERIE", "USUARIO", "ÁREA", "UBICACIÓN"],
      ...list.flatMap((c) =>
        c.equipos.map((e) => [
          c.proveedor, c.numero, fecha(c.termino), e.tipo, e.marca, e.modelo, e.serie, e.usuario, e.area, e.ubicacion,
        ]),
      ),
    ],
  };
}

export async function exportarLeasing(list: Contrato[]) {
  const XLSX = await import("xlsx");
  const libro = XLSX.utils.book_new();
  for (const [hoja, filas] of Object.entries(hojasLeasing(list))) {
    const ws = XLSX.utils.aoa_to_sheet(
      filas.map((f) =>
        f.map((v) => (typeof v === "object" ? { t: "n", v: v.fecha, z: "dd-mm-yyyy" } : v)),
      ),
    );
    ws["!cols"] = filas[0]!.map((_, i) => ({
      wch: Math.min(45, Math.max(12, ...filas.map((f) => (typeof f[i] === "object" ? 12 : String(f[i]).length + 2)))),
    }));
    if (ws["!ref"]) ws["!autofilter"] = { ref: ws["!ref"] };
    XLSX.utils.book_append_sheet(libro, ws, hoja);
  }
  XLSX.writeFile(libro, `leasing-activos-${hoyISO()}.xlsx`);
}
