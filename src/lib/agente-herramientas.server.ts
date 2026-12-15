import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Instrucciones y herramientas del asistente, comunes a los dos motores (Claude y Lovable). */

export type Db = SupabaseClient<Database>;
export type Mensaje = { rol: "user" | "assistant"; texto: string };

export const INSTRUCCIONES = `Eres el asistente del Inventario TI de la Gerencia de Informática. Responde siempre en español de Chile, breve y directo (máximo unas pocas líneas o una lista corta).
Usa las herramientas para obtener datos reales; nunca inventes activos ni cifras. Solo puedes consultar, no modificar.
Cuando menciones un activo escribe su código tal cual (por ejemplo ACT-0001); la app lo convierte en link a su ficha. No uses formato de link markdown.
Los valores de tipo, estado y ubicación suelen estar en MAYÚSCULAS (ej. NOTEBOOK, OPERATIVO, SANTIAGO).
El campo garantia trae la fecha de término de la garantía como AAAA-MM-DD (o SI/NO si no hay fecha).`;

export const instruccionesDeHoy = () =>
  `${INSTRUCCIONES}\nHoy es ${new Date().toISOString().slice(0, 10)}.`;

/** Descripción neutral de las herramientas; cada motor la traduce a su formato. */
export const HERRAMIENTAS = [
  {
    name: "buscar_activos",
    description:
      "Busca activos del inventario. Todos los filtros son opcionales y parciales (no distinguen mayúsculas).",
    campos: {
      tipo: "string",
      estado: "string",
      responsable: "string",
      ubicacion: "string",
      marca: "string",
    },
    requeridos: [] as string[],
  },
  {
    name: "contar_activos",
    description: "Cuenta todos los activos agrupados por tipo, estado o área.",
    campos: { agrupar_por: ["tipo", "estado", "area"] },
    requeridos: ["agrupar_por"],
  },
  {
    name: "ver_historial",
    description:
      "Historial de un activo: datos actuales y cambios registrados, por código ACT-XXXX.",
    campos: { codigo: "string" },
    requeridos: ["codigo"],
  },
] as const;

const limpiar = (v: unknown) => (typeof v === "string" ? v.replace(/[%,()]/g, "").trim() : "");

async function buscar(db: Db, a: Record<string, unknown>) {
  let q = db
    .from("activos")
    .select(
      "id, tipo, marca, modelo, serie, usuario, area, ubicacion, estado, responsable, garantia",
    )
    .order("id")
    .limit(40);
  for (const k of ["tipo", "estado", "responsable", "ubicacion", "marca"] as const) {
    const v = limpiar(a[k]);
    if (v) q = q.ilike(k, `%${v}%`);
  }
  const { data, error } = await q;
  if (error) return { error: "No se pudo consultar" };
  return {
    mostrados: data.length,
    nota: data.length === 40 ? "Hay más resultados; se muestran 40." : undefined,
    activos: data,
  };
}

async function contar(db: Db, a: Record<string, unknown>) {
  const col =
    a["agrupar_por"] === "estado" ? "estado" : a["agrupar_por"] === "area" ? "area" : "tipo";
  const conteo: Record<string, number> = {};
  let total = 0;
  for (let desde = 0; ;) {
    const { data, error } = await db
      .from("activos")
      .select(`id, ${col}`)
      .order("id")
      .range(desde, desde + 999);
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

/** Ejecuta una herramienta. `args` llega como texto JSON (Lovable) o como objeto (Claude). */
export async function ejecutarTool(db: Db, nombre: string, args: string | Record<string, unknown>) {
  let a: Record<string, unknown> = {};
  if (typeof args === "string") {
    try {
      a = JSON.parse(args) as Record<string, unknown>;
    } catch {
      return { error: "Argumentos inválidos" };
    }
  } else a = args ?? {};
  if (nombre === "buscar_activos") return buscar(db, a);
  if (nombre === "contar_activos") return contar(db, a);
  if (nombre === "ver_historial") return historial(db, a);
  return { error: "Herramienta desconocida" };
}
