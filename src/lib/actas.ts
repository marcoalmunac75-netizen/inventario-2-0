import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { avisar } from "@/lib/alertas";
import { formatFecha } from "@/lib/inventory";

/** Todo lo que muestra el documento, tal como estaba al firmarse. */
export interface DatosDocumento {
  activoId: string;
  empresa: string;
  numero: string;
  prestamo: boolean;
  /** Solo en actas de leasing: proveedor, contrato y término ("" si no se encontró el contrato). */
  leasing?: string;
  /** AAAA-MM-DD */
  fecha: string;
  devolucion: string;
  motivo: string;
  recibe: string;
  rut: string;
  cargo: string;
  entrega: string;
  equipo: [string, string][];
  condicion: string;
  accesorios: string[];
  observaciones: string;
  compromiso: string;
}

export interface ActaGuardada {
  id: string;
  version: number;
  datos: DatosDocumento;
  firmaRecibe: string | null;
  firmaEntrega: string | null;
  creadoEmail: string;
  creadoAt: string;
}

export interface ActaResumen {
  id: string;
  numero: string;
  version: number;
  activoId: string;
  recibe: string;
  fecha: string;
  firmada: boolean;
}

/** Valida el dígito verificador. Acepta el RUT con o sin puntos y guion. */
export function rutValido(v: string): boolean {
  const m = /^(\d{7,8})([\dK])$/.exec(v.toUpperCase().replace(/[.\-\s]/g, ""));
  if (!m) return false;
  let suma = 0;
  [...m[1]!].reverse().forEach((d, i) => (suma += Number(d) * (2 + (i % 6))));
  const r = 11 - (suma % 11);
  return m[2] === (r === 11 ? "0" : r === 10 ? "K" : String(r));
}

/** "271603282" → "27.160.328-2". Si no parece un RUT, lo deja igual. */
export function formatRut(v: string): string {
  const s = v.toUpperCase().replace(/[.\-\s]/g, "");
  if (!/^\d{7,8}[\dK]$/.test(s)) return v.trim();
  return `${s.slice(0, -1).replace(/\B(?=(\d{3})+$)/g, ".")}-${s.slice(-1)}`;
}

/** La tabla todavía no se crea en la base de datos. */
export const faltaTabla = (e: unknown) => {
  const code = (e as { code?: string } | null)?.code;
  return code === "42P01" || code === "PGRST205";
};

const KEY = ["actas"] as const;

/** Últimas actas; con `activoId`, solo las de ese equipo. Solo las ven los administradores. */
export function useActas(activoId: string | undefined, habilitado: boolean) {
  return useQuery({
    queryKey: [...KEY, "lista", activoId ?? "todas"],
    enabled: habilitado,
    retry: (n, e) => !faltaTabla(e) && n < 2,
    queryFn: async (): Promise<ActaResumen[]> => {
      const out: ActaResumen[] = [];
      for (let desde = 0; ; desde += 1000) {
        // Las firmas pesan: en la lista solo se consulta si existen.
        let q = supabase
          .from("actas")
          .select("id, numero, version, activo_id, recibe, fecha, firmada:datos->firmada")
          .order("creado_at", { ascending: false })
          .order("id")
          .range(desde, desde + 999);
        if (activoId) q = q.eq("activo_id", activoId);
        const { data, error } = await q;
        if (error) throw error;
        out.push(
          ...data.map((r) => ({
            id: r.id,
            numero: r.numero,
            version: r.version,
            activoId: r.activo_id,
            recibe: r.recibe,
            fecha: r.fecha,
            firmada: (r.firmada as unknown) === true,
          })),
        );
        if (data.length < 1000) return out;
      }
    },
  });
}

export function useActa(id: string | undefined, habilitado: boolean) {
  return useQuery({
    queryKey: [...KEY, "una", id],
    enabled: habilitado && !!id,
    retry: (n, e) => !faltaTabla(e) && n < 2,
    queryFn: async (): Promise<ActaGuardada | null> => {
      const { data, error } = await supabase.from("actas").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return (
        data && {
          id: data.id,
          version: data.version,
          datos: data.datos as unknown as DatosDocumento,
          firmaRecibe: data.firma_recibe,
          firmaEntrega: data.firma_entrega,
          creadoEmail: data.creado_email,
          creadoAt: data.creado_at,
        }
      );
    },
  });
}

export function useGuardarActa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: {
      datos: DatosDocumento;
      firmaRecibe: string | null;
      firmaEntrega: string | null;
    }) => {
      const { data, error } = await supabase
        .from("actas")
        .insert({
          numero: a.datos.numero,
          activo_id: a.datos.activoId,
          recibe: a.datos.recibe,
          rut: a.datos.rut,
          fecha: a.datos.fecha,
          datos: { ...a.datos, firmada: !!a.firmaRecibe && !!a.firmaEntrega } as unknown as Json,
          firma_recibe: a.firmaRecibe,
          firma_entrega: a.firmaEntrega,
        })
        .select("id, version")
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (r, { datos, firmaRecibe, firmaEntrega }) => {
      // El correo no lleva el RUT ni las firmas.
      avisar(`Acta guardada ${datos.numero}${r.version > 1 ? ` (versión ${r.version})` : ""}`, [
        `Equipo: ${datos.activoId}`,
        `Recibe: ${datos.recibe}`,
        `Fecha: ${formatFecha(datos.fecha)}`,
        firmaRecibe && firmaEntrega ? "Con ambas firmas" : "Falta al menos una firma",
      ]);
      return qc.invalidateQueries({ queryKey: [...KEY, "lista"] });
    },
  });
}
