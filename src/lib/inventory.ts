import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { avisar } from "@/lib/alertas";
import type { Database } from "@/integrations/supabase/types";

/** Valores estandarizados tomados de la planilla "Inventario TI" de la Gerencia de Informática. */
export const TIPOS = [
  "NOTEBOOK",
  "MONITOR",
  "IMPRESORA",
  "PC",
  "UPS",
  "SWITCH",
  "IMPRESORA DE CHEQUES",
  "NVR",
  "MINI PC",
  "SERVIDOR",
  "FIREWALL / SEGURIDAD DE RED",
  "ACCESS POINT",
  "CELULAR",
] as const;

export const ESTADOS = [
  "OPERATIVO",
  "EQUIPO NUEVO",
  "REACONDICIONADO",
  "GESTION CAMBIO DE EQUIPO",
  "EN BODEGA",
  "PRÉSTAMO",
  "PENDIENTE DE VALIDAR",
  "DAÑADO",
  "BAJA",
] as const;

export const UBICACIONES = [
  "SANTIAGO",
  "BODEGA SANTIAGO",
  "ANTOFAGASTA",
  "CONCEPCION",
  "CALAMA",
] as const;

export const EMPRESAS = [
  "CABAL SERVICIOS SPA",
  "COMERCIAL BRASIL BUSES LTDA",
  "COMPAÑÍA DE COMBUSTIBLE CABAL S.A.",
  "VIS SPA",
  "JETZ AGENCIA SPA",
] as const;

export type Estado = (typeof ESTADOS)[number];

export interface Activo {
  id: string;
  tipo: string;
  marca: string;
  modelo: string;
  serie: string;
  nInventario: string;
  usuario: string;
  area: string;
  ubicacion: string;
  estado: string;
  fechaEntrega: string;
  garantia: string;
  so: string;
  ram: string;
  disco: string;
  ip: string;
  mac: string;
  responsable: string;
  observaciones: string;
  empresa: string;
}

export type NuevoActivo = Omit<Activo, "id" | "nInventario">;

type Row = Database["public"]["Tables"]["activos"]["Row"];
type Insert = Database["public"]["Tables"]["activos"]["Insert"];

export function fromRow(r: Row): Activo {
  return {
    id: r.id,
    tipo: r.tipo,
    marca: r.marca,
    modelo: r.modelo,
    serie: r.serie,
    nInventario: r.n_inventario,
    usuario: r.usuario,
    area: r.area,
    ubicacion: r.ubicacion,
    estado: r.estado,
    fechaEntrega: r.fecha_entrega,
    garantia: r.garantia,
    so: r.so,
    ram: r.ram,
    disco: r.disco,
    ip: r.ip,
    mac: r.mac,
    responsable: r.responsable,
    observaciones: r.observaciones,
    empresa: r.empresa,
  };
}

export function toInsert(a: NuevoActivo): Insert {
  const { fechaEntrega, ...rest } = a;
  // id vacío: la base de datos asigna el siguiente ID ACTIVO y N° de inventario.
  return { ...rest, fecha_entrega: fechaEntrega, id: "", n_inventario: "" };
}

export const ACTIVOS_KEY = ["activos"] as const;

async function fetchActivos(): Promise<Activo[]> {
  const out: Activo[] = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase
      .from("activos")
      .select("*")
      .order("id")
      .range(from, from + size - 1);
    if (error) throw error;
    out.push(...data.map(fromRow));
    if (data.length < size) return out;
  }
}

const EMPTY: Activo[] = [];

export function useInventory(): Activo[] {
  const { data } = useQuery({ queryKey: ACTIVOS_KEY, queryFn: fetchActivos });
  return data ?? EMPTY;
}

export function useInventoryStatus() {
  return useQuery({ queryKey: ACTIVOS_KEY, queryFn: fetchActivos });
}

/** "ACT-0001 · NOTEBOOK HP 240 G7" para los correos de alerta. */
const describir = (a: Pick<Activo, "id" | "tipo" | "marca" | "modelo">) =>
  `${a.id} · ${a.tipo} ${a.marca} ${a.modelo}`.trim();
const enCache = (qc: ReturnType<typeof useQueryClient>, id: string) =>
  qc.getQueryData<Activo[]>(ACTIVOS_KEY)?.find((a) => a.id === id);

export function useAddActivo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: NuevoActivo) => {
      const { data, error } = await supabase.from("activos").insert(toInsert(a)).select().single();
      if (error) throw error;
      return fromRow(data);
    },
    onSuccess: (a) => {
      avisar(`Nuevo activo ${a.id}`, [
        describir(a),
        `Serie: ${a.serie || "—"}`,
        `Usuario: ${a.usuario || "—"} · ${a.area || "—"}`,
        `Estado: ${a.estado}`,
      ]);
      return qc.invalidateQueries({ queryKey: ACTIVOS_KEY });
    },
  });
}

export function useUpdateEstado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, estado }: { id: string; estado: string }) => {
      const { error } = await supabase.from("activos").update({ estado }).eq("id", id);
      if (error) throw error;
    },
    onMutate: ({ id, estado }) => {
      const antes = enCache(qc, id);
      qc.setQueryData<Activo[]>(ACTIVOS_KEY, (l) =>
        l?.map((a) => (a.id === id ? { ...a, estado } : a)),
      );
      return { antes };
    },
    onSuccess: (_d, { id, estado }, ctx) => {
      avisar(`Cambio de estado en ${id}`, [
        `${ctx?.antes?.estado || "—"} → ${estado}`,
        ...(ctx?.antes ? [describir(ctx.antes), `Usuario: ${ctx.antes.usuario || "—"}`] : []),
      ]);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

/** Edita quién tiene el equipo y, si se envían, su RAM, su disco (en GB) y su IP. */
export function useUpdateUsuario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...campos
    }: {
      id: string;
      usuario: string;
      area: string;
      responsable: string;
      ram?: string;
      disco?: string;
      ip?: string;
    }) => {
      const { error } = await supabase.from("activos").update(campos).eq("id", id);
      if (error) throw error;
    },
    onMutate: ({ id }) => ({ antes: enCache(qc, id) }),
    onSuccess: (_d, { id, ...nuevo }, ctx) => {
      const a = ctx?.antes;
      const campos = [
        ["Usuario", "usuario"],
        ["Área", "area"],
        ["Responsable", "responsable"],
        ["RAM (GB)", "ram"],
        ["Disco (GB)", "disco"],
        ["IP", "ip"],
      ] as const;
      const cambios = campos.filter(([, k]) => nuevo[k] !== undefined && a?.[k] !== nuevo[k]);
      const cambia = (...ks: string[]) => cambios.some(([, k]) => ks.includes(k));
      const que =
        !cambios.length || cambia("usuario", "area", "responsable")
          ? "usuario"
          : !cambia("ip")
            ? "RAM o disco"
            : cambia("ram", "disco")
              ? "RAM, disco o IP"
              : "IP";
      avisar(`Cambio de ${que} en ${id}`, [
        ...(a ? [describir(a)] : []),
        ...cambios.map(([t, k]) => `${t}: ${a?.[k] || "—"} → ${nuevo[k] || "—"}`),
      ]);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

/** Aplica al inventario los datos de un acta de entrega, en un solo guardado. */
export function useActualizarDesdeActa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      cambios,
    }: {
      id: string;
      cambios: {
        campo: keyof Activo;
        label: string;
        antes: string;
        despues: string;
        texto: string;
      }[];
    }) => {
      const fila = Object.fromEntries(
        cambios.map((c) => [c.campo === "fechaEntrega" ? "fecha_entrega" : c.campo, c.despues]),
      ) as Database["public"]["Tables"]["activos"]["Update"];
      // select().single(): sin permiso de administrador no se modifica ninguna fila y debe avisar error.
      const { error } = await supabase
        .from("activos")
        .update(fila)
        .eq("id", id)
        .select("id")
        .single();
      if (error) throw error;
    },
    onMutate: ({ id }) => ({ antes: enCache(qc, id) }),
    onSuccess: (_d, { id, cambios }, ctx) => {
      avisar(`Acta de entrega aplicada en ${id}`, [
        ...(ctx?.antes ? [describir(ctx.antes)] : []),
        ...cambios.map((c) => `${c.label}: ${c.antes || "—"} → ${c.texto}`),
      ]);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

/**
 * Guarda la fecha de término de garantía (AAAA-MM-DD) de varios activos. Solo toca el campo
 * `garantia`; las políticas de la base de datos dejan escribir únicamente a administradores.
 */
export function useActualizarGarantias() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      cambios,
      onProgreso,
    }: {
      cambios: { id: string; garantia: string }[];
      onProgreso?: (hechos: number) => void;
    }) => {
      const fallidos: string[] = [];
      let hechos = 0;
      // De a 5 en paralelo para no saturar la base de datos.
      for (let i = 0; i < cambios.length; i += 5) {
        await Promise.all(
          cambios.slice(i, i + 5).map(async ({ id, garantia }) => {
            const { error } = await supabase.from("activos").update({ garantia }).eq("id", id);
            if (error) fallidos.push(id);
            onProgreso?.(++hechos);
          }),
        );
      }
      const ok = cambios.filter((c) => !fallidos.includes(c.id));
      if (ok.length)
        avisar(
          `Garantías actualizadas en ${ok.length} equipos`,
          ok.map((c) => `${c.id}: término ${formatFecha(c.garantia)}`),
        );
      return { actualizados: ok.length, fallidos };
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

/**
 * Agrega activos conservando el ID y N° de inventario que traen (la base solo asigna uno
 * nuevo cuando el ID viene vacío). Cada alta queda anotada en el historial.
 */
export function useAgregarActivos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (filas: (Insert & { id: string })[]) => {
      const fallidos: string[] = [];
      let agregados = 0;
      for (let i = 0; i < filas.length; i += 50) {
        const lote = filas.slice(i, i + 50);
        const { error } = await supabase.from("activos").insert(lote);
        if (!error) {
          agregados += lote.length;
          continue;
        }
        // Si el lote falla, se reintenta de a uno para no perder los que sí se pueden agregar.
        for (const f of lote) {
          const r = await supabase.from("activos").insert(f);
          if (r.error) fallidos.push(f.id);
          else agregados++;
        }
      }
      const ok = filas.filter((f) => !fallidos.includes(f.id));
      if (ok.length)
        avisar(
          `${ok.length} equipos agregados al inventario`,
          ok.map(
            (f) =>
              `${describir({ id: f.id, tipo: f.tipo ?? "", marca: f.marca ?? "", modelo: f.modelo ?? "" })} · ${f.usuario || "sin usuario"}`,
          ),
        );
      return { agregados, fallidos };
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

/** Aplica correcciones de datos: un update por activo, solo con los campos que cambian. */
export function useCorregirActivos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      grupos,
      onProgreso,
      titulo = "Calidad de datos",
    }: {
      /** Encabezado del correo de aviso. */
      titulo?: string;
      grupos: { id: string; cambios: Record<string, string> }[];
      onProgreso?: (hechos: number) => void;
    }) => {
      const fallidos: string[] = [];
      let hechos = 0;
      for (let i = 0; i < grupos.length; i += 5) {
        await Promise.all(
          grupos.slice(i, i + 5).map(async ({ id, cambios }) => {
            const { error } = await supabase
              .from("activos")
              .update(cambios as Database["public"]["Tables"]["activos"]["Update"])
              .eq("id", id);
            if (error) fallidos.push(id);
            onProgreso?.(++hechos);
          }),
        );
      }
      const ok = grupos.filter((g) => !fallidos.includes(g.id));
      if (ok.length)
        avisar(
          `${titulo}: ${ok.length} equipos corregidos`,
          ok.map(
            (g) =>
              `${g.id}: ${Object.entries(g.cambios)
                .map(([k, v]) => `${k} → ${v}`)
                .join(", ")}`,
          ),
        );
      return { corregidos: ok.length, fallidos };
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

/**
 * Registra una devolución: cada equipo devuelto pasa al usuario y área de destino con el estado
 * en que se recibió. Un update por equipo (queda en el historial) y un solo correo de resumen.
 */
export function useRegistrarDevolucion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      persona,
      cambios,
    }: {
      persona: string;
      cambios: { id: string; usuario: string; area: string; estado: string }[];
    }) => {
      const fallidos: string[] = [];
      for (const { id, ...campos } of cambios) {
        const { error } = await supabase.from("activos").update(campos).eq("id", id);
        if (error) fallidos.push(id);
      }
      const ok = cambios.filter((c) => !fallidos.includes(c.id));
      if (ok.length) {
        const cache = qc.getQueryData<Activo[]>(ACTIVOS_KEY) ?? [];
        avisar(
          `Devolución de ${persona}: ${ok.length} ${ok.length === 1 ? "equipo" : "equipos"}`,
          ok.map((c) => {
            const a = cache.find((x) => x.id === c.id);
            return `${a ? describir(a) : c.id} → ${c.usuario} · ${c.estado}`;
          }),
        );
      }
      return { registrados: ok.length, fallidos };
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

export function useRemoveActivo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("activos").delete().eq("id", id);
      if (error) throw error;
    },
    onMutate: (id) => ({ antes: enCache(qc, id) }),
    onSuccess: (_d, id, ctx) => {
      const a = ctx?.antes;
      avisar(
        `Activo eliminado: ${id}`,
        a
          ? [
              describir(a),
              `Serie: ${a.serie || "—"}`,
              `Usuario: ${a.usuario || "—"} · ${a.area || "—"}`,
            ]
          : [],
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ACTIVOS_KEY }),
  });
}

export function countBy<K extends keyof Activo>(list: Activo[], key: K): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of list) {
    const v = a[key] || "SIN INFORMACIÓN";
    out[v] = (out[v] ?? 0) + 1;
  }
  return out;
}

/** Valores presentes en los datos, ordenados por frecuencia. */
export function distinct(list: Activo[], key: keyof Activo): string[] {
  const c = countBy(list, key);
  return Object.keys(c)
    .filter((k) => k !== "SIN INFORMACIÓN")
    .sort((a, b) => (c[b] ?? 0) - (c[a] ?? 0));
}

export function formatFecha(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : v || "—";
}

/**
 * Fecha normalizada AAAA-MM-DD desde los formatos que trae la planilla
 * (AAAA-MM-DD, DD/MM/AAAA, MM-DD-AAAA). Devuelve null si no se puede interpretar
 * un día real, como "31/06/2025" o "02--07-025".
 */
export function parseFecha(v: string): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  const [, ia, ib, ic] = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s) ?? [];
  if (ia && ib && ic) return fechaReal(+ia, +ib, +ic);
  const [, x, y, z] = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s) ?? [];
  if (x && y && z) {
    const a = +z;
    // "02-20-2025" es mes-día; "31/06/2025" no existe en ningún orden.
    return fechaReal(a, +y, +x) ?? fechaReal(a, +x, +y);
  }
  return null;
}

function fechaReal(a: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(a).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Descarga la lista como CSV (Excel) desde el navegador. */
export function descargarCsv(list: Activo[], filename: string) {
  const blob = new Blob(["\uFEFF" + toCsv(list)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const COLUMNAS: { key: keyof Activo; label: string }[] = [
  { key: "id", label: "ID ACTIVO" },
  { key: "tipo", label: "TIPO DE ACTIVO" },
  { key: "marca", label: "MARCA" },
  { key: "modelo", label: "MODELO" },
  { key: "serie", label: "N° DE SERIE" },
  { key: "nInventario", label: "N° DE INVENTARIO" },
  { key: "usuario", label: "USUARIO" },
  { key: "area", label: "ÁREA" },
  { key: "ubicacion", label: "UBICACIÓN" },
  { key: "estado", label: "ESTADO" },
  { key: "fechaEntrega", label: "FECHA DE ENTREGA" },
  { key: "garantia", label: "GARANTÍA" },
  { key: "so", label: "SISTEMA OPERATIVO" },
  { key: "ram", label: "RAM (GB)" },
  { key: "disco", label: "DISCO (GB)" },
  { key: "ip", label: "IP" },
  { key: "mac", label: "MAC" },
  { key: "responsable", label: "RESPONSABLE" },
  { key: "observaciones", label: "OBSERVACIONES" },
  { key: "empresa", label: "EMPRESA" },
];

export function toCsv(list: Activo[]): string {
  const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [
    COLUMNAS.map((c) => esc(c.label)).join(";"),
    ...list.map((a) => COLUMNAS.map((c) => esc(a[c.key])).join(";")),
  ].join("\n");
}

/** Reemplaza todo el inventario (solo admin). La base guarda antes un respaldo completo. */
export function useReemplazarInventario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (filas: Record<string, string>[]) => {
      const { data, error } = await supabase.rpc("reemplazar_inventario", { nuevos: filas });
      if (error) throw error;
      return data as { respaldo_id: number; anteriores: number; nuevos: number };
    },
    onSuccess: (r) => {
      avisar("Inventario reemplazado completo", [
        `Antes: ${r.anteriores} activos`,
        `Ahora: ${r.nuevos} activos`,
        `Respaldo guardado N° ${r.respaldo_id}`,
      ]);
    },
    onSettled: () => qc.invalidateQueries(),
  });
}
