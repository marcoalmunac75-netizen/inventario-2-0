import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { avisar } from "@/lib/alertas";
import { claveSerie, quitarAcentos } from "@/lib/importar";
import { diasHasta, hoyISO } from "@/lib/garantia";
import { formatFecha } from "@/lib/inventory";

/** Leasing Activos: contratos y sus equipos. Van aparte del inventario. */

/** Desde cuántos días antes del término se avisa: da tiempo para decidir compra o devolución. */
export const DIAS_AVISO_LEASING = 90;
export const MONEDAS = ["CLP", "UF", "USD"] as const;
export const OPCIONES = ["POR DEFINIR", "COMPRA", "DEVOLUCIÓN"] as const;
export type Moneda = (typeof MONEDAS)[number];

export interface EquipoLeasing {
  tipo: string;
  marca: string;
  modelo: string;
  serie: string;
  empresa: string;
  usuario: string;
  area: string;
  ubicacion: string;
  /** Término de la garantía, AAAA-MM-DD; "" si no se conoce. */
  garantia: string;
}

export interface ArchivoLeasing {
  id: number;
  ruta: string;
  nombre: string;
  tamano: number;
}

const BUCKET = "leasing-contratos";
/** 20 MB, igual que el límite del espacio de archivos en la base. */
export const MAX_ARCHIVO = 20 * 1024 * 1024;

export interface Contrato {
  /** null mientras es nuevo. */
  id: number | null;
  proveedor: string;
  numero: string;
  empresa: string;
  inicio: string;
  termino: string;
  cuota: number;
  moneda: Moneda;
  /** Valor fijo de la UF en pesos; null si el contrato no es en UF o no se fijó. */
  valor_uf: number | null;
  /** Total de cuotas mensuales; null si no se indicó. */
  cuotas: number | null;
  /** Fecha de la primera cuota; null = la fecha de inicio. */
  primera_cuota: string | null;
  opcion: string;
  observaciones: string;
  equipos: EquipoLeasing[];
  archivos: ArchivoLeasing[];
}

export type EstadoLeasing = "por-iniciar" | "vigente" | "por-vencer" | "vencido";

export function estadoLeasing(
  c: Pick<Contrato, "inicio" | "termino">,
  hoy = hoyISO(),
): EstadoLeasing {
  const d = diasHasta(c.termino, hoy);
  if (d < 0) return "vencido";
  if (c.inicio > hoy) return "por-iniciar";
  return d <= DIAS_AVISO_LEASING ? "por-vencer" : "vigente";
}

/** En curso hoy: vigentes, incluidos los que están por vencer. */
export const enCurso = (c: Contrato, hoy = hoyISO()) =>
  ["vigente", "por-vencer"].includes(estadoLeasing(c, hoy));

export const MAX_CUOTAS = 240;

/** Suma meses conservando el día; si el mes es más corto, usa su último día (31-01 → 28-02). */
export function sumarMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number) as [number, number, number];
  const ultimo = new Date(Date.UTC(a, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

export interface EstadoCuotas {
  total: number;
  /** Cuota del mes en curso: 0 si aún no llega la primera, y el total si ya pasaron todas. */
  actual: number;
  terminado: boolean;
  primera: string;
  ultima: string;
}

/** En qué cuota va el contrato según el mes calendario. No indica si está pagada. */
export function estadoCuotas(
  c: Pick<Contrato, "inicio" | "cuotas" | "primera_cuota">,
  hoy = hoyISO(),
): EstadoCuotas | null {
  const primera = c.primera_cuota || c.inicio;
  if (!c.cuotas || !primera) return null;
  const mes = (f: string) => Number(f.slice(0, 4)) * 12 + Number(f.slice(5, 7));
  const n = mes(hoy) - mes(primera) + 1;
  return {
    total: c.cuotas,
    actual: Math.min(c.cuotas, Math.max(0, n)),
    terminado: n > c.cuotas,
    primera,
    ultima: sumarMeses(primera, c.cuotas - 1),
  };
}

export function textoCuotas(e: EstadoCuotas): string {
  if (e.terminado) return `${e.total} cuotas completas`;
  return e.actual === 0
    ? `${e.total} cuotas, desde ${formatFecha(e.primera)}`
    : `Cuota ${e.actual} de ${e.total}`;
}

/** Calendario completo: número y fecha de cada cuota. */
export const calendarioCuotas = (e: EstadoCuotas) =>
  Array.from({ length: e.total }, (_, i) => ({ n: i + 1, fecha: sumarMeses(e.primera, i) }));

export interface CuotasAnio {
  anio: string;
  desde: number;
  hasta: number;
}

/** Resumen por año: 48 cuotas caben en 4 o 5 filas. */
export function cuotasPorAnio(e: EstadoCuotas): CuotasAnio[] {
  const out: CuotasAnio[] = [];
  for (const q of calendarioCuotas(e)) {
    const anio = q.fecha.slice(0, 4);
    const u = out.at(-1);
    if (u?.anio === anio) u.hasta = q.n;
    else out.push({ anio, desde: q.n, hasta: q.n });
  }
  return out;
}

/** n cuotas en dinero: en pesos si se puede saber, si no en la moneda del contrato. */
export function montoCuotas(c: Pick<Contrato, "cuota" | "moneda" | "valor_uf">, n: number): string {
  const pesos = cuotaPesos(c);
  return pesos === null ? formatMonto(c.cuota * n, c.moneda) : formatMonto(pesos * n, "CLP");
}

/** Cuota en pesos: directa, o en UF al valor fijo del contrato. null si no se puede saber. */
export function cuotaPesos(c: Pick<Contrato, "cuota" | "moneda" | "valor_uf">): number | null {
  if (c.moneda === "CLP") return c.cuota;
  return c.moneda === "UF" && c.valor_uf ? Math.round(c.cuota * c.valor_uf) : null;
}

/**
 * Suma de cuotas de los contratos en curso, separada por moneda. Los contratos en UF con valor
 * fijo suman en pesos; los que no lo tienen siguen aparte, en UF.
 */
export function costoMensual(
  list: Contrato[],
  hoy = hoyISO(),
): { moneda: Moneda; total: number }[] {
  return MONEDAS.map((moneda) => ({
    moneda,
    // Se suma en centésimas para no arrastrar decimales imprecisos.
    total:
      list
        .filter((c) => enCurso(c, hoy) && (cuotaPesos(c) === null ? c.moneda : "CLP") === moneda)
        .reduce((n, c) => n + Math.round((cuotaPesos(c) ?? c.cuota) * 100), 0) / 100,
  })).filter((x) => x.total > 0);
}

export function formatMonto(n: number, moneda: Moneda): string {
  const dec = moneda === "CLP" ? 0 : 2;
  // Formato chileno a mano: no depende del idioma instalado en el equipo.
  const [ent, frac] = n.toFixed(dec).split(".");
  const texto = ent!.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (frac ? `,${frac}` : "");
  return moneda === "CLP" ? `$${texto}` : moneda === "UF" ? `UF ${texto}` : `US$ ${texto}`;
}

export const formatValorUf = (n: number) => `$${formatMonto(n, "UF").slice(3)}`;

/** "1.250.000", "12,5" o "1250000". Devuelve null si no es un monto válido. */
export function leerMonto(v: string): number | null {
  const t = v.replace(/[\s$]/g, "");
  const n = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)
    ? Number(t.replace(/\./g, "").replace(",", "."))
    : /^\d+([.,]\d{1,2})?$/.test(t)
      ? Number(t.replace(",", "."))
      : NaN;
  return Number.isFinite(n) && n < 1e12 ? n : null;
}

export function buscarContratos(list: Contrato[], q: string): Contrato[] {
  const norm = (s: string) => quitarAcentos(s).toLowerCase();
  const s = norm(q).trim();
  if (!s) return list;
  return list.filter((c) =>
    [
      c.proveedor,
      c.numero,
      c.empresa,
      c.observaciones,
      ...c.equipos.flatMap((e) => Object.values(e)),
      ...c.archivos.map((a) => a.nombre),
    ].some((v) => norm(String(v)).includes(s)),
  );
}

export const LEASING_KEY = ["leasing"] as const;

export function useLeasing() {
  return useQuery({
    queryKey: LEASING_KEY,
    retry: false,
    queryFn: async (): Promise<Contrato[]> => {
      const out: Contrato[] = [];
      for (let desde = 0; ; desde += 500) {
        const { data, error } = await supabase
          .from("leasing_contratos")
          .select("*, leasing_equipos(*), leasing_archivos(*)")
          .order("termino")
          .order("id")
          .order("id", { referencedTable: "leasing_equipos" })
          .order("id", { referencedTable: "leasing_archivos" })
          .range(desde, desde + 499);
        if (error) throw error;
        out.push(
          ...data.map(({ leasing_equipos, leasing_archivos, creado_at: _c, ...c }) => ({
            ...c,
            cuota: Number(c.cuota),
            valor_uf: c.valor_uf ? Number(c.valor_uf) : null,
            // Sin el SQL de cuotas estas columnas no vienen.
            cuotas: c.cuotas ?? null,
            primera_cuota: c.primera_cuota ?? null,
            moneda: c.moneda as Moneda,
            equipos: leasing_equipos.map(({ id: _i, contrato_id: _k, ...e }) => ({
              ...e,
              // Sin el SQL de empresa por equipo la columna no viene: vale la del contrato.
              empresa: e.empresa || c.empresa,
              garantia: e.garantia ?? "",
            })),
            archivos: leasing_archivos.map(({ id, ruta, nombre, tamano }) => ({
              id,
              ruta,
              nombre,
              tamano: Number(tamano),
            })),
          })),
        );
        if (data.length < 500) return out;
      }
    },
  });
}

/** true si el error indica que aún no se ejecuta el SQL que crea las tablas. */
export const faltanTablas = (e: unknown) =>
  ["42P01", "PGRST205", "PGRST200"].includes((e as { code?: string } | null)?.code ?? "");

/** "UF 45,50 = $1.797.250 (UF fija a $39.500,00)" para los correos. */
const textoCuota = (c: Contrato) => {
  const pesos = c.moneda === "UF" ? cuotaPesos(c) : null;
  return `Cuota mensual: ${formatMonto(c.cuota, c.moneda)}${
    pesos === null
      ? ""
      : ` = ${formatMonto(pesos, "CLP")} (UF fija a ${formatValorUf(c.valor_uf!)})`
  }`;
};

const lineaCuotas = (c: Contrato) => {
  const e = estadoCuotas(c);
  return e ? [`Cuotas: ${e.total}, del ${formatFecha(e.primera)} al ${formatFecha(e.ultima)}`] : [];
};

const nombre = (c: Pick<Contrato, "proveedor" | "numero">) =>
  [c.proveedor, c.numero].filter(Boolean).join(" · ");

/** Lugar del archivo en el almacenamiento: sin el nombre original, que puede traer tildes o espacios. */
export function rutaArchivo(
  contratoId: number,
  nombreArchivo: string,
  uid: string = crypto.randomUUID(),
) {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(nombreArchivo)?.[1]?.toLowerCase();
  return `${contratoId}/${uid}${ext ? `.${ext}` : ""}`;
}

/** Motivo por el que no se puede adjuntar, o null si está bien. */
export function errorArchivo(f: Pick<File, "name" | "size">): string | null {
  if (f.size === 0) return `"${f.name}" está vacío`;
  if (f.size > MAX_ARCHIVO)
    return `"${f.name}" pesa ${formatPeso(f.size)}; el máximo es ${formatPeso(MAX_ARCHIVO)}`;
  return null;
}

export const formatPeso = (n: number) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",").replace(",0", "")} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

async function subirArchivo(contratoId: number, f: File) {
  const ruta = rutaArchivo(contratoId, f.name);
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(ruta, f, { contentType: f.type || "application/octet-stream" });
  if (error) throw error;
  const { error: e2 } = await supabase
    .from("leasing_archivos")
    .insert({ contrato_id: contratoId, ruta, nombre: f.name, tamano: f.size });
  if (e2) {
    await supabase.storage.from(BUCKET).remove([ruta]);
    throw e2;
  }
}

/** Borra del almacenamiento. Si falla no se interrumpe nada: el archivo ya no se ve en la app. */
async function borrarDelAlmacen(rutas: string[]) {
  if (!rutas.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(rutas);
  if (error) console.warn("[leasing] quedaron archivos sin borrar", rutas, error);
}

/** Descarga un adjunto con un enlace temporal; el espacio de archivos es privado. */
export async function descargarArchivo(a: ArchivoLeasing) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(a.ruta, 60, { download: a.nombre });
  if (error) throw error;
  const link = document.createElement("a");
  link.href = data.signedUrl;
  link.download = a.nombre;
  link.click();
}

export interface GuardarLeasing {
  contrato: Contrato;
  /** Archivos por subir y adjuntos existentes por quitar. */
  nuevos: File[];
  quitar: ArchivoLeasing[];
}

export function useGuardarLeasing() {
  const qc = useQueryClient();
  return useMutation({
    /** El contrato se guarda primero; si un archivo falla, se informa y el contrato queda guardado. */
    mutationFn: async ({ contrato: c, nuevos, quitar }: GuardarLeasing) => {
      const { equipos, archivos: _a, ...contrato } = c;
      const { data: id, error } = await supabase.rpc("guardar_leasing", {
        contrato: contrato as unknown as Json,
        equipos: equipos as unknown as Json,
      });
      if (error) throw error;
      const fallidos: string[] = [];
      for (const f of nuevos) {
        try {
          await subirArchivo(id, f);
        } catch (e) {
          console.error("[leasing] no se pudo subir", f.name, e);
          fallidos.push(f.name);
        }
      }
      for (const a of quitar) {
        const { data, error: e } = await supabase
          .from("leasing_archivos")
          .delete()
          .eq("id", a.id)
          .select("id");
        if (e || !data.length) fallidos.push(a.nombre);
        else await borrarDelAlmacen([a.ruta]);
      }
      return { fallidos };
    },
    onSuccess: ({ fallidos }, { contrato: c, nuevos, quitar }) => {
      const bien = (l: string[]) => l.filter((n) => !fallidos.includes(n)).join(", ");
      const subidos = bien(nuevos.map((f) => f.name));
      const quitados = bien(quitar.map((a) => a.nombre));
      avisar(`${c.id === null ? "Nuevo leasing" : "Leasing modificado"}: ${nombre(c)}`, [
        `Vigencia: ${formatFecha(c.inicio)} a ${formatFecha(c.termino)}`,
        textoCuota(c),
        ...lineaCuotas(c),
        `Al término: ${c.opcion}`,
        `Equipos: ${c.equipos.length}`,
        ...(subidos ? [`Archivos adjuntados: ${subidos}`] : []),
        ...(quitados ? [`Archivos quitados: ${quitados}`] : []),
      ]);
      return qc.invalidateQueries({ queryKey: LEASING_KEY });
    },
  });
}

/** true si aún no se ejecuta el SQL que agrega la empresa y la garantía a los equipos. */
export const faltanColumnasEquipo = (e: unknown) =>
  ["PGRST204", "42703"].includes((e as { code?: string } | null)?.code ?? "");

/** Agrega un equipo a un contrato existente sin tocar lo demás. */
export function useAgregarEquipoLeasing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ contrato, equipo }: { contrato: Contrato; equipo: EquipoLeasing }) => {
      const { error } = await supabase
        .from("leasing_equipos")
        .insert({ ...equipo, garantia: equipo.garantia || null, contrato_id: contrato.id! });
      if (error) throw error;
    },
    onSuccess: (_d, { contrato, equipo: e }) => {
      avisar(`Equipo agregado al leasing: ${nombre(contrato)}`, [
        `${e.tipo} ${e.marca} ${e.modelo} · serie ${e.serie}`,
        `Empresa: ${e.empresa || "—"}`,
        `Usuario asignado: ${e.usuario || "Sin asignar"}`,
        `Garantía hasta: ${e.garantia ? formatFecha(e.garantia) : "—"}`,
      ]);
      return qc.invalidateQueries({ queryKey: LEASING_KEY });
    },
  });
}

/** ID con que el acta identifica a un equipo de leasing que no está en el inventario. */
export const PREFIJO_LEASING = "LEA-";
export const idLeasing = (serie: string) =>
  `${PREFIJO_LEASING}${claveSerie(serie) || serie.trim().toUpperCase()}`.slice(0, 40);

/** Busca el equipo por ese ID; si estuviera en más de un contrato, prefiere el que está en curso. */
export function equipoPorId(list: Contrato[], id: string) {
  const todos = list.flatMap((contrato) =>
    contrato.equipos.map((equipo) => ({ contrato, equipo })),
  );
  const iguales = todos.filter((x) => x.equipo.serie && idLeasing(x.equipo.serie) === id);
  return iguales.find((x) => enCurso(x.contrato)) ?? iguales[0] ?? null;
}

/** Deja en el leasing a quien recibió el equipo según el acta. */
export function useAsignarEquipoLeasing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { contrato: Contrato; serie: string; usuario: string; area: string }) => {
      const { data, error } = await supabase
        .from("leasing_equipos")
        .update({ usuario: a.usuario, ...(a.area ? { area: a.area } : {}) })
        .eq("contrato_id", a.contrato.id!)
        .eq("serie", a.serie)
        .select("id");
      if (error) throw error;
      if (!data.length) throw new Error("No se modificó ningún equipo");
    },
    onSuccess: (_d, a) => {
      avisar(`Equipo de leasing asignado: ${nombre(a.contrato)}`, [
        `Serie: ${a.serie}`,
        `Usuario asignado: ${a.usuario}`,
      ]);
      return qc.invalidateQueries({ queryKey: LEASING_KEY });
    },
  });
}

export function useEliminarLeasing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: Contrato) => {
      // select(): sin permiso la base no falla, solo no borra ninguna fila.
      const { data, error } = await supabase
        .from("leasing_contratos")
        .delete()
        .eq("id", c.id!)
        .select("id");
      if (error) throw error;
      if (!data.length) throw new Error("No se eliminó ningún contrato");
      await borrarDelAlmacen(c.archivos.map((a) => a.ruta));
    },
    onSuccess: (_d, c) => {
      avisar(`Leasing eliminado: ${nombre(c)}`, [
        `Vigencia: ${formatFecha(c.inicio)} a ${formatFecha(c.termino)}`,
        textoCuota(c),
        ...lineaCuotas(c),
        ...c.equipos.map((e) => `${e.tipo} ${e.marca} ${e.modelo} · serie ${e.serie || "—"}`),
        ...c.archivos.map((a) => `Archivo eliminado: ${a.nombre}`),
      ]);
      return qc.invalidateQueries({ queryKey: LEASING_KEY });
    },
  });
}

export const TEXTO_ESTADO: Record<EstadoLeasing, string> = {
  "por-iniciar": "Por iniciar",
  vigente: "Vigente",
  "por-vencer": "Por vencer",
  vencido: "Vencido",
};

/** Hojas del Excel: contratos, equipos y calendario de cuotas. */
export function hojasLeasing(list: Contrato[], hoy = hoyISO()) {
  // Número de serie de Excel: así la fecha llega como fecha y no como texto.
  const fecha = (iso: string) => ({ fecha: Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569 });
  const ultima = (c: Contrato) => {
    const e = estadoCuotas(c, hoy);
    return e ? fecha(e.ultima) : "";
  };
  return {
    Contratos: [
      [
        "PROVEEDOR",
        "N° DE CONTRATO",
        "EMPRESA",
        "INICIO",
        "TÉRMINO",
        "ESTADO",
        "DÍAS RESTANTES",
        "CUOTA MENSUAL",
        "MONEDA",
        "VALOR UF FIJO",
        "CUOTA EN PESOS",
        "N° DE CUOTAS",
        "CUOTA ACTUAL",
        "ÚLTIMA CUOTA",
        "AL TÉRMINO",
        "EQUIPOS",
        "ARCHIVOS",
        "OBSERVACIONES",
      ],
      ...list.map((c) => [
        c.proveedor,
        c.numero,
        c.empresa,
        fecha(c.inicio),
        fecha(c.termino),
        TEXTO_ESTADO[estadoLeasing(c, hoy)],
        diasHasta(c.termino, hoy),
        c.cuota,
        c.moneda,
        c.valor_uf ?? "",
        cuotaPesos(c) ?? "",
        c.cuotas ?? "",
        estadoCuotas(c, hoy)?.actual ?? "",
        ultima(c),
        c.opcion,
        c.equipos.length,
        c.archivos.map((a) => a.nombre).join(", "),
        c.observaciones,
      ]),
    ],
    Equipos: [
      [
        "PROVEEDOR",
        "N° DE CONTRATO",
        "TÉRMINO",
        "TIPO",
        "MARCA",
        "MODELO",
        "N° DE SERIE",
        "EMPRESA",
        "USUARIO ASIGNADO",
        "ÁREA",
        "UBICACIÓN",
        "GARANTÍA HASTA",
      ],
      ...list.flatMap((c) =>
        c.equipos.map((e) => [
          c.proveedor,
          c.numero,
          fecha(c.termino),
          e.tipo,
          e.marca,
          e.modelo,
          e.serie,
          e.empresa,
          e.usuario,
          e.area,
          e.ubicacion,
          e.garantia ? fecha(e.garantia) : "",
        ]),
      ),
    ],
    Cuotas: [
      ["PROVEEDOR", "N° DE CONTRATO", "CUOTA", "DE", "FECHA", "MONTO", "MONEDA", "EN PESOS"],
      ...list.flatMap((c) => {
        const e = estadoCuotas(c, hoy);
        return e
          ? calendarioCuotas(e).map((q) => [
              c.proveedor,
              c.numero,
              q.n,
              e.total,
              fecha(q.fecha),
              c.cuota,
              c.moneda,
              cuotaPesos(c) ?? "",
            ])
          : [];
      }),
    ],
  };
}

export async function exportarLeasing(list: Contrato[]) {
  const XLSX = await import("xlsx");
  const libro = XLSX.utils.book_new();
  for (const [hoja, filas] of Object.entries(hojasLeasing(list))) {
    const ws = XLSX.utils.aoa_to_sheet(
      filas.map((f) =>
        f.map((v) => (typeof v === "object" ? { t: "n", v: v.fecha, z: "dd-mm-yyyy" } : v)),
      ),
    );
    ws["!cols"] = filas[0]!.map((_, i) => ({
      wch: Math.min(
        45,
        Math.max(
          12,
          ...filas.map((f) => (typeof f[i] === "object" ? 12 : String(f[i]).length + 2)),
        ),
      ),
    }));
    if (ws["!ref"]) ws["!autofilter"] = { ref: ws["!ref"] };
    XLSX.utils.book_append_sheet(libro, ws, hoja);
  }
  XLSX.writeFile(libro, `leasing-activos-${hoyISO()}.xlsx`);
}
