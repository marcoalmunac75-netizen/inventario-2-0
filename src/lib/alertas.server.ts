import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * Alertas por correo de cada modificación del inventario, enviadas con Resend
 * (https://resend.com). Configuración, en los Secrets de Lovable Cloud:
 *   RESEND_API_KEY  clave de la cuenta de Resend (obligatoria; sin ella no se envía nada)
 *   ALERTA_EMAIL    destinatario (opcional; por defecto el administrador de abajo)
 *   ALERTA_REMITENTE remitente (opcional; por defecto el de pruebas de Resend, que solo
 *                    puede enviar al correo dueño de la cuenta de Resend)
 */
const DESTINATARIO = "marco.almuna@grupocabal.cl";
const REMITENTE = "Inventario TI <onboarding@resend.dev>";

export interface Alerta {
  accion: string;
  lineas: string[];
  total?: number | undefined;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function armarCorreo(a: Alerta, autor: string, cuando: Date) {
  const fecha = cuando.toLocaleString("es-CL", {
    timeZone: "America/Santiago",
    dateStyle: "long",
    timeStyle: "short",
  });
  const extra = a.total && a.total > a.lineas.length ? a.total - a.lineas.length : 0;
  const lineas = a.lineas.map((l) => `<li style="margin:2px 0">${esc(l)}</li>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a">
<p style="margin:0 0 4px;color:#64748b;font-size:12px">Inventario TI · Gerencia de Informática</p>
<h2 style="margin:0 0 8px;font-size:18px">${esc(a.accion)}</h2>
<p style="margin:0 0 12px">Por <b>${esc(autor)}</b> · ${esc(fecha)}</p>
${lineas ? `<ul style="padding-left:18px;margin:0">${lineas}</ul>` : ""}
${extra ? `<p style="color:#64748b">… y ${extra} más.</p>` : ""}
<p style="margin-top:16px;color:#94a3b8;font-size:12px">Aviso automático: se envía con cada modificación del inventario.</p>
</div>`;
  const texto = [
    a.accion,
    `Por ${autor} · ${fecha}`,
    "",
    ...a.lineas.map((l) => `- ${l}`),
    extra ? `… y ${extra} más.` : "",
  ].join("\n");
  return { asunto: `Inventario TI: ${a.accion}`, html, texto };
}

export async function enviarAlerta(
  supabase: SupabaseClient<Database>,
  userId: string,
  email: string | undefined,
  alerta: Alerta,
): Promise<{ enviado: boolean; motivo?: string }> {
  const key = process.env["RESEND_API_KEY"];
  if (!key) return { enviado: false, motivo: "Falta RESEND_API_KEY" };

  // Solo los administradores pueden modificar el inventario; así nadie más puede gatillar correos.
  const { data: esAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!esAdmin) return { enviado: false, motivo: "No es administrador" };

  const { data: perfil } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();
  const autor = perfil?.full_name || email || "un administrador";
  const { asunto, html, texto } = armarCorreo(alerta, autor, new Date());

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env["ALERTA_REMITENTE"] || REMITENTE,
      to: [process.env["ALERTA_EMAIL"] || DESTINATARIO],
      subject: asunto,
      html,
      text: texto,
    }),
  });
  if (!r.ok) {
    const detalle = await r.text().catch(() => "");
    console.error(`[alertas] Resend ${r.status}: ${detalle.slice(0, 300)}`);
    return { enviado: false, motivo: `Resend respondió ${r.status}` };
  }
  return { enviado: true };
}
