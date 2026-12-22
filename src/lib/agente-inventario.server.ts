import { streamResponse, GatewayError, type ResponsesInputItem } from "@lovable.dev/ai-gateway";
import { ejecutarConClaude } from "./agente-claude.server";
import {
  HERRAMIENTAS,
  ejecutarTool,
  instruccionesDeHoy,
  type Db,
  type Mensaje,
} from "./agente-herramientas.server";

type Respuesta = { texto: string; error?: string };

/**
 * Motor del asistente:
 *  - Con ANTHROPIC_API_KEY configurada: Claude (funciona en Lovable y en Cloudflare, sin créditos de Lovable).
 *  - Sin ella: el conector de IA de Lovable (solo funciona publicado en Lovable).
 */
export async function ejecutarAgente(db: Db, mensajes: Mensaje[]): Promise<Respuesta> {
  const key = process.env["ANTHROPIC_API_KEY"];
  if (key) return ejecutarConClaude(db, mensajes, key, process.env["ANTHROPIC_MODEL"] || undefined);
  return ejecutarConLovable(db, mensajes);
}

/** Herramientas en el formato del conector de IA de Lovable. */
const TOOLS_LOVABLE = HERRAMIENTAS.map((h) => {
  const properties: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(h.campos))
    properties[k] =
      typeof v !== "string"
        ? h.requeridos.includes(k)
          ? { type: "string", enum: v }
          : { type: ["string", "null"], enum: [...v, null] }
        : { type: [v, "null"] };
  return {
    type: "function" as const,
    name: h.name,
    description: h.description,
    strict: true,
    parameters: {
      type: "object",
      properties,
      required: Object.keys(h.campos),
      additionalProperties: false,
    },
  };
});

async function ejecutarConLovable(db: Db, mensajes: Mensaje[]): Promise<Respuesta> {
  const input: ResponsesInputItem[] = mensajes.map(
    (m) => ({ role: m.rol, content: m.texto }) as ResponsesInputItem,
  );
  try {
    for (let ronda = 0; ronda < 6; ronda++) {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions: instruccionesDeHoy(),
        input,
        tools: TOOLS_LOVABLE,
      });
      let salida: unknown[] = [];
      for await (const ev of stream) {
        if (ev.type === "response.completed") salida = (ev.response.output ?? []) as unknown[];
      }
      const llamadas = salida.filter(
        (o): o is { type: "function_call"; call_id: string; name: string; arguments: string } =>
          (o as { type?: string }).type === "function_call",
      );
      if (!llamadas.length) {
        const texto = salida
          .flatMap((o) =>
            (o as { type?: string }).type === "message"
              ? ((o as { content?: { type: string; text?: string }[] }).content ?? [])
              : [],
          )
          .filter((c) => c.type === "output_text")
          .map((c) => c.text ?? "")
          .join("")
          .trim();
        return { texto: texto || "No tengo una respuesta para eso." };
      }
      input.push(...(salida as ResponsesInputItem[]));
      for (const c of llamadas) {
        const r = await ejecutarTool(db, c.name, c.arguments);
        input.push({
          type: "function_call_output",
          call_id: c.call_id,
          output: JSON.stringify(r),
        } as ResponsesInputItem);
      }
    }
    return { texto: "La consulta requirió demasiados pasos. Intenta una pregunta más específica." };
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("agente-inventario", e.code, e.ids);
      if (e.code === "payment_required" || e.httpStatus === 402)
        return { texto: "", error: "Se agotaron los créditos de IA del espacio de trabajo." };
      if (e.httpStatus === 429)
        return { texto: "", error: "Demasiadas consultas; intenta en un momento." };
      return { texto: "", error: "El asistente no pudo responder. Intenta de nuevo." };
    }
    // Fuera de Lovable (por ejemplo en Cloudflare) el conector de Lovable no está disponible.
    console.error("agente-inventario", e);
    return {
      texto: "",
      error: "El asistente no está configurado en este sitio: falta ANTHROPIC_API_KEY.",
    };
  }
}
