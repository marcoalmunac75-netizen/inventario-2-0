import { clave, sinDato } from "@/lib/calidad";
import type { Evento } from "@/lib/eventos";
import { CAMPOS_EVENTO } from "@/lib/eventos";
import { diasHasta, terminoGarantia } from "@/lib/garantia";
import { claveSerie } from "@/lib/importar";
import type { Activo } from "@/lib/inventory";
import { clasificar, idsMasivos, resumir, TEXTO_CATEGORIA } from "@/lib/movimientos";
import { planRenovacion, ramGb, TIPOS_COMPUTADOR } from "@/lib/renovacion";

/**
 * Consultas del asistente. Son funciones puras sobre la lista de activos y usan los mismos
 * cálculos que las pantallas (garantías, plan de renovación, movimientos), para que el
 * asistente y la app nunca den cifras distintas. Los totales siempre son exactos, aunque la
 * lista de equipos venga recortada.
 */

export const MAX_LISTA = 40;
export type Args = Record<string, unknown>;

/** Campos de texto por los que se puede filtrar. */
export const FILTROS_TEXTO = [
  "tipo",
  "estado",
  "usuario",
  "responsable",
  "area",
  "ubicacion",
  "empresa",
  "marca",
  "modelo",
  "serie",
  "ip",
  "so",
] as const;
export const GRUPOS = [
  "tipo",
  "estado",
  "area",
  "ubicacion",
  "empresa",
  "marca",
  "modelo",
  "usuario",
  "so",
  "ram",
  "disco",
] as const;
type Grupo = (typeof GRUPOS)[number];

const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const numero = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : texto(v) ? Number(texto(v).replace(",", ".")) : NaN;
  return Number.isFinite(n) ? n : null;
};
const limite = (v: unknown, defecto: number) =>
  Math.min(MAX_LISTA, Math.max(1, Math.round(numero(v) ?? defecto)));

/** GB de disco; acepta también "1 TB". */
export function discoGb(v: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(TB)?/i.exec(v);
  if (!m) return null;
  const n = parseFloat(m[1]!.replace(",", "."));
  return n > 0 ? n * (m[2] ? 1000 : 1) : null;
}

export function filtrar(list: Activo[], a: Args): Activo[] {
  const pruebas: ((x: Activo) => boolean)[] = [];
  for (const k of FILTROS_TEXTO) {
    const v = clave(texto(a[k]));
    if (!v) continue;
    if (k === "tipo") {
      if (/^COMPUTADOR(ES)?$/.test(v)) {
        pruebas.push((x) => TIPOS_COMPUTADOR.includes(clave(x.tipo)));
        continue;
      }
      // "PC" no debe traer también "MINI PC"; "NOTEBOOKS" vale como "NOTEBOOK".
      const tipos = new Set(list.map((x) => clave(x.tipo)));
      const exacto = [v, v.replace(/S$/, ""), v.replace(/ES$/, "")].find((t) => tipos.has(t));
      pruebas.push((x) => (exacto ? clave(x.tipo) === exacto : clave(x.tipo).includes(v)));
    } else if (k === "serie") {
      const s = v.replace(/[^A-Z0-9]/g, "");
      if (s)
        pruebas.push((x) =>
          clave(x.serie)
            .replace(/[^A-Z0-9]/g, "")
            .includes(s),
        );
    } else {
      // Todas las palabras, en cualquier orden: "SOTO JUAN" encuentra "JUAN PEDRO SOTO".
      const palabras = v.split(" ");
      pruebas.push((x) => palabras.every((p) => clave(x[k]).includes(p)));
    }
  }
  const rango = (min: unknown, max: unknown, leer: (x: Activo) => number | null) => {
    const lo = numero(min);
    const hi = numero(max);
    if (lo !== null) pruebas.push((x) => (leer(x) ?? -Infinity) >= lo);
    if (hi !== null) pruebas.push((x) => (leer(x) ?? Infinity) <= hi);
  };
  rango(a["ram_min"], a["ram_max"], (x) => ramGb(x.ram));
  rango(a["disco_min"], a["disco_max"], (x) => discoGb(x.disco));
  return list.filter((x) => pruebas.every((p) => p(x)));
}

const ficha = (x: Activo) => ({
  id: x.id,
  tipo: x.tipo,
  equipo: `${x.marca} ${x.modelo}`.trim(),
  serie: x.serie,
  usuario: x.usuario,
  area: x.area,
  ubicacion: x.ubicacion,
  estado: x.estado,
});

function recortar<T>(filas: T[], max = MAX_LISTA) {
  const mostrados = filas.slice(0, max);
  return {
    total: filas.length,
    mostrados: mostrados.length,
    ...(filas.length > max ? { nota: `Se listan ${max} de ${filas.length}.` } : {}),
    activos: mostrados,
  };
}

export function buscar(list: Activo[], a: Args) {
  return recortar(
    filtrar(list, a).map((x) => ({
      ...ficha(x),
      responsable: x.responsable,
      empresa: x.empresa,
      so: x.so,
      ram: x.ram,
      disco: x.disco,
      ip: x.ip,
      garantia: x.garantia,
    })),
  );
}

export function contar(list: Activo[], a: Args) {
  const esGrupo = (v: unknown): v is Grupo => GRUPOS.includes(v as Grupo);
  const g1 = a["agrupar_por"];
  const g2 = a["y_por"];
  if (!esGrupo(g1)) return { error: "agrupar_por no es válido" };
  // Se agrupa sin tildes ni mayúsculas, pero se muestra como está escrito ("DAÑADO").
  const nombres = new Map<string, string>();
  const valor = (x: Activo, g: Grupo) => {
    if (sinDato(x[g])) return "(sin dato)";
    const k = clave(x[g]);
    if (!nombres.has(k)) nombres.set(k, x[g].toUpperCase().replace(/\s+/g, " ").trim());
    return nombres.get(k)!;
  };
  const filas = filtrar(list, a);
  const m = new Map<string, number>();
  for (const x of filas) {
    const k = esGrupo(g2) && g2 !== g1 ? `${valor(x, g1)} | ${valor(x, g2)}` : valor(x, g1);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  const orden = [...m.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  return {
    total: filas.length,
    conteo: Object.fromEntries(orden.slice(0, 80)),
    ...(orden.length > 80 ? { nota: `Se listan los 80 grupos mayores de ${orden.length}.` } : {}),
  };
}

export function garantias(list: Activo[], a: Args, hoy: string) {
  const vencidas = a["situacion"] === "vencidas";
  const dias = numero(a["dias"]) ?? (vencidas ? null : 60);
  // Un equipo dado de baja no necesita garantía.
  const universo = filtrar(list, a).filter((x) => clave(x.estado) !== "BAJA");
  const conFecha = universo.flatMap((x) => {
    const f = terminoGarantia(x.garantia);
    return f ? [{ x, f, d: diasHasta(f, hoy) }] : [];
  });
  const filas = conFecha
    .filter(({ d }) =>
      vencidas ? d < 0 && (dias === null || d >= -dias) : d >= 0 && d <= (dias ?? 60),
    )
    .sort((p, q) => (vencidas ? q.d - p.d : p.d - q.d))
    .map(({ x, f, d }) => ({ ...ficha(x), termino: f, dias_restantes: d }));
  return {
    ...recortar(filas),
    sin_fecha_de_garantia: universo.length - conFecha.length,
    excluye: "equipos en BAJA",
  };
}

export function renovacion(list: Activo[], a: Args, hoy: string) {
  const plan = planRenovacion(filtrar(list, a), hoy);
  const n = (p: string) => plan.filter((e) => e.prioridad === p).length;
  return {
    computadores_evaluados: plan.length,
    urgentes: n("urgente"),
    planificar: n("planificar"),
    al_dia: n("al-dia"),
    primeros: plan
      .filter((e) => e.prioridad !== "al-dia")
      .slice(0, limite(a["limite"], 10))
      .map((e) => ({
        ...ficha(e.activo),
        prioridad: e.prioridad,
        puntos: e.puntos,
        motivos: e.motivos.map((m) => m.texto),
        reemplazo_en_curso: e.enProceso,
      })),
  };
}

/** Datos que faltan o se repiten. RAM, disco y sistema solo se exigen a los computadores. */
export function revisarDatos(list: Activo[], a: Args) {
  const base = filtrar(list, a);
  const elegidos = new Set(base.map((x) => x.id));
  // Las repeticiones se buscan en todo el inventario: el par puede estar fuera del filtro.
  const series = new Map<string, Activo[]>();
  for (const x of list) {
    const k = sinDato(x.serie) ? "" : claveSerie(x.serie);
    if (k) series.set(k, [...(series.get(k) ?? []), x]);
  }
  const repetidas = [...series.values()].filter(
    (g) => g.length > 1 && g.some((x) => elegidos.has(x.id)),
  );
  const pc = base.filter((x) => TIPOS_COMPUTADOR.includes(clave(x.tipo)));
  const faltan = {
    sin_usuario: base.filter((x) => sinDato(x.usuario)),
    sin_serie: base.filter((x) => sinDato(x.serie)),
    sin_ram: pc.filter((x) => sinDato(x.ram)),
    sin_disco: pc.filter((x) => sinDato(x.disco)),
    sin_sistema_operativo: pc.filter((x) => sinDato(x.so)),
  };
  const p = texto(a["problema"]);
  const resumen = {
    series_repetidas: repetidas.length,
    ...Object.fromEntries(Object.entries(faltan).map(([k, v]) => [k, v.length])),
  };
  if (p === "series_repetidas")
    return {
      resumen,
      series: repetidas.slice(0, 20).map((g) => ({ serie: g[0]!.serie, activos: g.map(ficha) })),
      ...(repetidas.length > 20 ? { nota: `Se listan 20 de ${repetidas.length} series.` } : {}),
    };
  if (p in faltan) return { resumen, ...recortar(faltan[p as keyof typeof faltan].map(ficha)) };
  return { resumen };
}

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", {
    timeZone: "America/Santiago",
    dateStyle: "short",
    timeStyle: "short",
  });

/** `eventos` del período, del más nuevo al más antiguo. */
export function movimientos(eventos: Evento[], a: Args, dias: number) {
  const persona = clave(texto(a["persona"]));
  // La carga masiva se detecta antes de filtrar, con todos los eventos del período.
  const masivos = idsMasivos(eventos);
  const r = resumir(eventos);
  const detalle = eventos.filter(
    (e) => !masivos.has(e.id) && (!persona || clave(e.usuario_email).includes(persona)),
  );
  return {
    periodo: `últimos ${dias} días`,
    total: detalle.length,
    por_tipo: detalle.reduce<Record<string, number>>((m, e) => {
      const t = TEXTO_CATEGORIA[clasificar(e)];
      m[t] = (m[t] ?? 0) + 1;
      return m;
    }, {}),
    ...(r.masivas.altas || r.masivas.bajas ? { carga_masiva_aparte: r.masivas } : {}),
    no_registra:
      "Los cambios de RAM, disco, garantía, IP u observaciones no quedan en el historial.",
    ...(detalle.length > MAX_LISTA
      ? { nota: `Se detallan los ${MAX_LISTA} más recientes de ${detalle.length}.` }
      : {}),
    detalle: detalle.slice(0, MAX_LISTA).map((e) => ({
      fecha: fechaHora(e.creado_at),
      activo: e.activo_id,
      cambio:
        e.tipo_evento === "cambio"
          ? `${CAMPOS_EVENTO[e.campo] ?? e.campo}: ${e.valor_anterior || "—"} → ${e.valor_nuevo || "—"}`
          : e.tipo_evento === "alta"
            ? "Alta"
            : "Eliminado",
      por: e.usuario_email || "sistema",
    })),
  };
}
