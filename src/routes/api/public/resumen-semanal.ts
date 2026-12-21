import { createFileRoute } from "@tanstack/react-router";

/**
 * Envía el resumen semanal por correo. Lo llama la tarea programada de cada lunes:
 * - el cron de Lovable Cloud (encabezado Authorization: Bearer LOVABLE_CRON_SECRET), o
 * - un Worker de Cloudflare con cron (encabezado x-resumen-clave: RESUMEN_CLAVE).
 * Sin una de esas claves responde 401: nadie más puede gatillar el correo.
 */
async function manejar(request: Request): Promise<Response> {
  const propia = process.env["RESUMEN_CLAVE"];
  const enviada = request.headers.get("x-resumen-clave");
  if (!(propia && enviada && propia.length >= 20 && enviada === propia)) {
    const { authenticateCronRequest } = await import("@/integrations/supabase/cron-auth");
    const rechazo = await authenticateCronRequest(request);
    if (rechazo) return rechazo;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { enviarResumen, urlInventario } = await import("@/lib/resumen.server");
  try {
    const r = await enviarResumen(supabaseAdmin, urlInventario(new URL(request.url).origin));
    return Response.json(r, { status: r.enviado ? 200 : 502 });
  } catch (e) {
    console.error("[resumen] error", e);
    return Response.json({ enviado: false, motivo: "Error al armar el resumen" }, { status: 500 });
  }
}

export const Route = createFileRoute("/api/public/resumen-semanal")({
  server: {
    handlers: {
      POST: ({ request }) => manejar(request),
      GET: ({ request }) => manejar(request),
    },
  },
});
