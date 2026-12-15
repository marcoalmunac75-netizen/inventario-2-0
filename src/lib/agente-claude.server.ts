import {
  HERRAMIENTAS,
  ejecutarTool,
  instruccionesDeHoy,
  type Db,
  type Mensaje,
} from "./agente-herramientas.server";

/**
 * Motor del asistente con la API de Claude (Anthropic), llamada directa por HTTP: funciona igual
 * en Lovable y en Cloudflare. Necesita la clave ANTHROPIC_API_KEY (console.anthropic.com).
 * Modelo por defecto: Claude Haiku 5.5, el más económico; se puede cambiar con ANTHROPIC_MODEL
 * (por ejemplo claude-sonnet-5-5).
 */
export const MODELO_POR_DEFECTO = "claude-haiku-5-5";
const API = "https://api.anthropic.com/v1/messages";
const VERSION_API = "2026-10-21";
const MAX_RONDAS = 6;

type Bloque =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean };
type MensajeApi = { role: "user" | "assistant"; content: string | Bloque[] };
type RespuestaApi = {
  content?: Bloque[];
  stop_reason?: string;
  error?: { type?: string; message?: string };
};

/** Herramientas en el formato de la API de Claude. */
export const TOOLS_CLAUDE = HERRAMIENTAS.map((h) => {
  const properties: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(h.campos))
    properties[k] = Array.isArray(v) ? { type: "string", enum: v } : { type: "string" };
  return {
    name: h.name,
    description: h.description,
    input_schema: { type: "object", properties, required: [...h.requeridos] },
  };
});

/**
 * La API exige que la conversación empiece con el usuario y alterne turnos: se quitan los
 * mensajes iniciales del asistente y se juntan los consecutivos del mismo autor.
 */
export function prepararConversacion(mensajes: Mensaje[]): MensajeApi[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of mensajes) {
    const texto = m.texto.trim();
    if (!texto || (!out.length && m.rol === "assistant")) continue;
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.role === m.rol) ultimo.content += `\n\n${texto}`;
    else out.push({ role: m.rol, content: texto });
  }
  while (out.length && out[out.length - 1]!.role === "assistant") out.pop();
  return out;
}

function mensajeDeError(status: number, cuerpo: RespuestaApi | null): string {
  const detalle = `${cuerpo?.error?.type ?? ""} ${cuerpo?.error?.message ?? ""}`.toLowerCase();
  if (status === 401 || status === 403)
    return "La clave de Claude no es válida. Revisa ANTHROPIC_API_KEY.";
  if (detalle.includes("credit"))
    return "La cuenta de Claude no tiene saldo. Carga crédito en console.anthropic.com.";
  if (status === 429) return "Demasiadas consultas; intenta en un momento.";
  if (status === 529 || status >= 500)
    return "Claude está con alta demanda; intenta en un momento.";
  return "El asistente no pudo responder. Intenta de nuevo.";
}

export async function ejecutarConClaude(
  db: Db,
  mensajes: Mensaje[],
  apiKey: string,
  modelo: string = MODELO_POR_DEFECTO,
  fetchImpl: typeof fetch = fetch,
): Promise<{ texto: string; error?: string }> {
  const conversacion = prepararConversacion(mensajes);
  if (!conversacion.length) return { texto: "¿En qué te puedo ayudar con el inventario?" };

  for (let ronda = 0; ronda < MAX_RONDAS; ronda++) {
    let res: Response;
    try {
      res = await fetchImpl(API, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": VERSION_API,
        },
        body: JSON.stringify({
          model: modelo,
          max_tokens: 1024,
          system: instruccionesDeHoy(),
          tools: TOOLS_CLAUDE,
          messages: conversacion,
        }),
      });
    } catch (e) {
      console.error("agente-claude: sin conexión", e);
      return { texto: "", error: "No se pudo conectar con Claude. Intenta de nuevo." };
    }
    const cuerpo = (await res.json().catch(() => null)) as RespuestaApi | null;
    if (!res.ok || !cuerpo) {
      console.error("agente-claude", res.status, cuerpo?.error);
      return { texto: "", error: mensajeDeError(res.status, cuerpo) };
    }

    const bloques = cuerpo.content ?? [];
    const llamadas = bloques.filter(
      (b): b is Extract<Bloque, { type: "tool_use" }> => b.type === "tool_use",
    );
    if (cuerpo.stop_reason !== "tool_use" || !llamadas.length) {
      const texto = bloques
        .filter((b): b is Extract<Bloque, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      return { texto: texto || "No tengo una respuesta para eso." };
    }

    // Se devuelve el turno del asistente tal cual y, a continuación, un resultado por cada herramienta.
    conversacion.push({ role: "assistant", content: bloques });
    const resultados: Bloque[] = [];
    for (const c of llamadas) {
      const r = await ejecutarTool(db, c.name, c.input);
      resultados.push({
        type: "tool_result",
        tool_use_id: c.id,
        content: JSON.stringify(r),
        ...("error" in r ? { is_error: true } : {}),
      });
    }
    conversacion.push({ role: "user", content: resultados });
  }
  return { texto: "La consulta requirió demasiados pasos. Intenta una pregunta más específica." };
}
