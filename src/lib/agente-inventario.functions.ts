import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ejecutarAgente } from "./agente-inventario.server";

const Entrada = z.object({
  mensajes: z
    .array(z.object({ rol: z.enum(["user", "assistant"]), texto: z.string().max(4000) }))
    .min(1)
    .max(30),
});

/** Agente del inventario: solo lectura, con los permisos (RLS) del usuario conectado. */
export const agenteInventario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Entrada.parse(d))
  .handler(async ({ data, context }) => ejecutarAgente(context.supabase, data.mensajes));
