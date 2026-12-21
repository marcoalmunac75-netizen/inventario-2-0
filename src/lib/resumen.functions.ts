import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enviarResumen, urlInventario } from "./resumen.server";

/** "Enviarme el resumen ahora" (solo administradores): lo arma con los permisos de quien lo pide. */
export const enviarResumenAhora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ origen: z.string().url().max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: esAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!esAdmin)
      return { enviado: false, motivo: "Solo administradores", asunto: "", conteo: null };
    return enviarResumen(context.supabase, urlInventario(data.origen));
  });
