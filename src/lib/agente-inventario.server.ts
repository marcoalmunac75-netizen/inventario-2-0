import { streamResponse, GatewayError, type ResponsesInputItem } from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Db = SupabaseClient<Database>;
type Mensaje = { rol: "user" | "assistant"; texto: string };

const INSTRUCCIONES = `Eres el asistente del Inventario TI de la Gerencia de Informática. Responde siempre en español de Chile, breve y directo (máximo unas pocas líneas o una lista corta).
Usa las herramientas para obtener datos reales; nunca inventes activos ni cifras. Solo puedes consultar, no modificar.
Cuando menciones un activo escribe su código tal cual (por ejemplo ACT-0001); la app lo convierte en link a su ficha. No uses formato de link markdown.
Los valores de tipo, estado y ubicación suelen estar en MAYÚSCULAS (ej. NOTEBOOK, OPERATIVO, SANTIAGO).
El campo garantia trae la fecha de término de la garantía como AAAA-MM-DD (o SI/NO si no hay fecha).`;

const TOOLS = [
  {
    type: "function" as const,
    name: "buscar_activos",
    description: "Busca activos del inventario. Todos los filtros son opcionales y parciales (no distinguen mayúsculas).",
    strict: true,
    parameters: {
      type: "object",
      properties: {
        tipo: { type: ["string", "null"] },
        estado: { type: ["string", "null"] },
        responsable: { type: ["string", "null"] },
        ubicacion: { type: ["string", "null"] },
        marca: { type: ["string", "null"] },
      },
      required: ["tipo", "estado", "responsable", "ubicacion", "marca"],
      additionalProperties: false,
    },
  },
  {
    type: "function" as const,
    name: "contar_activos",
    description: "Cuenta todos los activos agrupados por tipo, estado o área.",
    strict: true,
    parameters: {
      type: "object",
      properties: { agrupar_por: { type: "string", enum: ["tipo", "estado", "area"] } },
      required: ["agrupar_por"],
      additionalProperties: false,
    },
  },
  {
    type: "function" as const,
    name: "ver_historial",
    description: "Historial de un activo: datos actuales y cambios registrados, por código ACT-XXXX.",
    strict: true,
    parameters: {
      type: "object",
      properties: { codigo: { type: "string" } },
      required: ["codigo"],
      additionalProperties: false,
    },
  },
];

const limpiar = (v: unknown) => (typeof v === "string" ? v.replace(/[%,()]/g, "").trim() : "");

async function buscar(db: Db, a: Record<string, unknown>) {
  let q = db
    .from("activos")
    .select("id, tipo, marca, modelo, serie, usuario, area, ubicacion, estado, responsable, garantia")
    .order("id")
    .limit(40);
  for (const k of ["tipo", "estado", "responsable", "ubicacion", "marca"] as const) {
    const v = limpiar(a[k]);
    if (v) q = q.ilike(k, `%${v}%`);
  }
  const { data, error } = await q;
  if (error) return { error: "No se pudo consultar" };
  return { mostrados: data.length, nota: data.length === 40 ? "Hay más resultados; se muestran 40." : undefined, activos: data };
}

async function contar(db: Db, a: Record<string, unknown>) {
  const col = a["agrupar_por"] === "estado" ? "estado" : a["agrupar_por"] === "area" ? "area" : "tipo";
  const conteo: Record<string, number> = {};
  let total = 0;
  for (let desde = 0; ; ) {
    const { data, error } = await db.from("activos").select(`id, ${col}`).order("id").range(desde, desde + 999);
    if (error) return { error: "No se pudo consultar" };
    for (const r of data as Record<string, string>[]) {
      const k = r[col] || "(sin dato)";
      conteo[k] = (conteo[k] ?? 0) + 1;
    }
    total += data.length;
    if (data.length === 0) break;
    desde += data.length;
  }
  return { agrupado_por: col, total, conteo };
}

async function historial(db: Db, a: Record<string, unknown>) {
  const codigo = limpiar(a["codigo"]).toUpperCase();
  const [act, ev] = await Promise.all([
    db.from("activos").select("*").eq("id", codigo).maybeSingle(),
    db
      .from("activo_eventos")
      .select("tipo_evento, campo, valor_anterior, valor_nuevo, usuario_email, creado_at")
      .eq("activo_id", codigo)
      .order("creado_at")
      .order("id")
      .limit(100),
  ]);
  if (act.error || ev.error) return { error: "No se pudo consultar" };
  if (!act.data && !ev.data.length) return { error: `No existe ${codigo}` };
  return { activo: act.data, eventos: ev.data };
}

async function ejecutarTool(db: Db, nombre: string, args: string) {
  let a: Record<string, unknown> = {};
  try {
    a = JSON.parse(args) as Record<string, unknown>;
  } catch {
    return { error: "Argumentos inválidos" };
  }
  if (nombre === "buscar_activos") return buscar(db, a);
  if (nombre === "contar_activos") return contar(db, a);
  if (nombre === "ver_historial") return historial(db, a);
  return { error: "Herramienta desconocida" };
}

export async function ejecutarAgente(db: Db, mensajes: Mensaje[]): Promise<{ texto: string; error?: string }> {
  const input: ResponsesInputItem[] = mensajes.map((m) => ({ role: m.rol, content: m.texto }) as ResponsesInputItem);
  try {
    for (let ronda = 0; ronda < 6; ronda++) {
      const stream = await streamResponse({
        model: "openai/gpt-6-astra",
        instructions: `${INSTRUCCIONES}\nHoy es ${new Date().toISOString().slice(0, 10)}.`,
        input,
        tools: TOOLS,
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
          .flatMap((o) => ((o as { type?: string }).type === "message" ? ((o as { content?: { type: string; text?: string }[] }).content ?? []) : []))
          .filter((c) => c.type === "output_text")
          .map((c) => c.text ?? "")
          .join("")
          .trim();
        return { texto: texto || "No tengo una respuesta para eso." };
      }
      input.push(...(salida as ResponsesInputItem[]));
      for (const c of llamadas) {
        const r = await ejecutarTool(db, c.name, c.arguments);
        input.push({ type: "function_call_output", call_id: c.call_id, output: JSON.stringify(r) } as ResponsesInputItem);
      }
    }
    return { texto: "La consulta requirió demasiados pasos. Intenta una pregunta más específica." };
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("agente-inventario", e.code, e.ids);
      if (e.code === "payment_required" || e.httpStatus === 402) return { texto: "", error: "Se agotaron los créditos de IA del espacio de trabajo." };
      if (e.httpStatus === 429) return { texto: "", error: "Demasiadas consultas; intenta en un momento." };
      return { texto: "", error: "El asistente no pudo responder. Intenta de nuevo." };
    }
    throw e;
  }
}
