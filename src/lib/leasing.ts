import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { avisar } from "@/lib/alertas";
import { quitarAcentos } from "@/lib/importar";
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
  usuario: string;
  area: string;
  ubicacion: string;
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
            moneda: c.moneda as Moneda,
            equipos: leasing_equipos.map(({ id: _i, contrato_id: _k, ...e }) => e),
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
        `Al término: ${c.opcion}`,
        `Equipos: ${c.equipos.length}`,
        ...(subidos ? [`Archivos adjuntados: ${subidos}`] : []),
        ...(quitados ? [`Archivos quitados: ${quitados}`] : []),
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

/** Hojas del Excel: contratos y equipos. */
export function hojasLeasing(list: Contrato[], hoy = hoyISO()) {
  // Número de serie de Excel: así la fecha llega como fecha y no como texto.
  const fecha = (iso: string) => ({ fecha: Date.parse(`${iso}T00:00:00Z`) / 86_400_000 + 25_569 });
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
        "USUARIO",
        "ÁREA",
        "UBICACIÓN",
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
          e.usuario,
          e.area,
          e.ubicacion,
        ]),
      ),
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
