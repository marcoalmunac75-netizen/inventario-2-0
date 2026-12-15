import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enviarAlerta } from "./alertas.server";

const Entrada = z.object({
  accion: z.string().min(1).max(150),
  lineas: z.array(z.string().max(400)).max(60),
  total: z.number().int().nonnegative().optional(),
});

/** Envía al administrador un correo con la modificación del inventario recién hecha. */
export const notificarCambio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Entrada.parse(d))
  .handler(async ({ data, context }) => {
    const email = typeof context.claims["email"] === "string" ? context.claims["email"] : undefined;
    return enviarAlerta(context.supabase, context.userId, email, data);
  });
