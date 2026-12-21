import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Evento } from "@/lib/eventos";
import type { LecturaImpresora } from "@/lib/impresoras-vivo";
import { fromRow, type Activo } from "@/lib/inventory";
import { armarResumen, type DatosResumen, type Resumen } from "@/lib/resumen";

/**
 * Resumen semanal: junta los datos y lo envía con Resend, con la misma configuración que las
 * alertas (RESEND_API_KEY, ALERTA_EMAIL, ALERTA_REMITENTE en los Secrets de Lovable Cloud).
 */
const DESTINATARIO = "marco.almuna@grupocabal.cl";
const REMITENTE = "Inventario TI <onboarding@resend.dev>";
type Sb = SupabaseClient<Database>;

async function todas<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const filas: T[] = [];
  for (let i = 0; i < 50; i++) {
    const { data, error } = await pagina(i * 1000, i * 1000 + 999);
    if (error) throw error;
    filas.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return filas;
}

export async function datosResumen(sb: Sb, url: string, ahora = new Date()): Promise<DatosResumen> {
  const activos: Activo[] = (
    await todas((a, b) => sb.from("activos").select("*").order("id").range(a, b))
  ).map(fromRow);
  const semana = new Date(ahora.getTime() - 7 * 86_400_000).toISOString();
  const eventosSemana = (await todas((a, b) =>
    sb
      .from("activo_eventos")
      .select("*")
      .gte("creado_at", semana)
      .order("creado_at", { ascending: false })
      .range(a, b),
  )) as Evento[];
  const enPrestamo = activos.filter((x) => /^PR[EÉ]STAMO$/i.test(x.estado.trim())).map((x) => x.id);
  const eventosPrestamo = enPrestamo.length
    ? ((await todas((a, b) =>
        sb
          .from("activo_eventos")
          .select("*")
          .eq("campo", "estado")
          .in("activo_id", enPrestamo)
          .range(a, b),
      )) as Evento[])
    : [];
  // Sin el monitoreo de impresoras activado, el resumen sale igual, sin esa sección.
  let lecturas: LecturaImpresora[] = [];
  try {
    const { data } = await sb.rpc("ultimas_lecturas_impresoras");
    lecturas = (data ?? []) as LecturaImpresora[];
  } catch {
    lecturas = [];
  }
  return { activos, eventosSemana, eventosPrestamo, lecturas, ahora, url: url.replace(/\/+$/, "") };
}

export async function enviarPorCorreo(r: Resumen): Promise<{ enviado: boolean; motivo?: string }> {
  const key = process.env["RESEND_API_KEY"];
  if (!key) return { enviado: false, motivo: "Falta RESEND_API_KEY en los Secrets" };
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env["ALERTA_REMITENTE"] || REMITENTE,
      to: [process.env["ALERTA_EMAIL"] || DESTINATARIO],
      subject: r.asunto,
      html: r.html,
      text: r.texto,
    }),
  });
  if (!resp.ok) {
    const detalle = await resp.text().catch(() => "");
    console.error(`[resumen] Resend ${resp.status}: ${detalle.slice(0, 300)}`);
    return { enviado: false, motivo: `Resend respondió ${resp.status}` };
  }
  return { enviado: true };
}

export async function enviarResumen(sb: Sb, url: string) {
  const r = armarResumen(await datosResumen(sb, url));
  const envio = await enviarPorCorreo(r);
  return { ...envio, asunto: r.asunto, conteo: r.conteo };
}

/** Dirección del inventario para los enlaces del correo. */
export function urlInventario(origen?: string) {
  return (
    process.env["URL_PUBLICA"] ||
    process.env["VITE_URL_PUBLICA"] ||
    origen ||
    "https://inventario-2-0.lovable.app"
  );
}
