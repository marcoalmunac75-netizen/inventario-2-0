import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Historial de un activo (tabla activo_eventos, la llena la base de datos con cada cambio). */
export interface Evento {
  id: number;
  activo_id: string;
  tipo_evento: string;
  campo: string;
  valor_anterior: string;
  valor_nuevo: string;
  usuario_email: string;
  creado_at: string;
}

export const CAMPOS_EVENTO: Record<string, string> = {
  estado: "Estado",
  usuario: "Usuario",
  area: "Área",
  responsable: "Responsable",
  ubicacion: "Ubicación",
  empresa: "Empresa",
};

export function useEventos(id: string | undefined) {
  return useQuery({
    queryKey: ["activo-eventos", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activo_eventos")
        .select("*")
        .eq("activo_id", id ?? "")
        .order("creado_at", { ascending: true })
        .order("id", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Evento[];
    },
  });
}

/** "Cambio de Usuario: ANA → PEDRO", "Alta en el inventario", "Baja del inventario". */
export function tituloEvento(e: Evento): string {
  if (e.tipo_evento === "alta")
    return `Alta en el inventario${e.valor_nuevo ? ` · ${e.valor_nuevo}` : ""}`;
  if (e.tipo_evento === "baja") return "Baja del inventario";
  const campo = CAMPOS_EVENTO[e.campo] ?? e.campo;
  const antes = e.valor_anterior || "sin dato";
  const ahora = e.valor_nuevo || "sin dato";
  return `Cambio de ${campo}: ${antes} → ${ahora}`;
}

/** "2026-11-20T16:41:00Z" → "20-11-2026 13:41" (hora local de Chile) */
export function formatFechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
