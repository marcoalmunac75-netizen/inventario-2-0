/**
 * Garantías: el campo `garantia` del activo guarda la fecha de término como AAAA-MM-DD.
 * Valores antiguos ("SI", "NO", "SI TIENE GARANTIA") siguen siendo válidos, pero sin fecha
 * no hay alerta posible.
 */

const MESES: Record<string, number> = {
  ENERO: 1,
  FEBRERO: 2,
  MARZO: 3,
  ABRIL: 4,
  MAYO: 5,
  JUNIO: 6,
  JULIO: 7,
  AGOSTO: 8,
  SEPTIEMBRE: 9,
  SETIEMBRE: 9,
  OCTUBRE: 10,
  NOVIEMBRE: 11,
  DICIEMBRE: 12,
};

/** Días antes del término en que una garantía pasa a "por vencer". */
export const DIAS_AVISO = 90;

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/** Distancia de edición, para tolerar errores de tipeo como "FENRERO" o "DIEMBRE". */
function distancia(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length]!;
}

function mes(palabra: string): number | null {
  if (palabra.length < 4) return null;
  if (MESES[palabra]) return MESES[palabra]!;
  let mejor: number | null = null;
  let min = 3;
  for (const [nombre, n] of Object.entries(MESES)) {
    const dist = distancia(palabra, nombre);
    if (dist < min) {
      min = dist;
      mejor = n;
    }
  }
  return mejor;
}

const p2 = (n: number) => String(n).padStart(2, "0");

function iso(anio: number, m: number, dia: number): string | null {
  const d = new Date(Date.UTC(anio, m - 1, dia));
  if (d.getUTCFullYear() !== anio || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== dia)
    return null;
  return `${anio}-${p2(m)}-${p2(dia)}`;
}

/**
 * Lee el término de garantía tal como viene en la planilla:
 * "VIGENTE ENERO 29, 2027", "EXPIRÓ JULIO 23 . 2026", "VIGENTE 29 ENERO, 2027",
 * "EXPIRO NOVIEMBRE, 2024" (sin día: se usa el último día del mes) o una fecha AAAA-MM-DD.
 * Devuelve AAAA-MM-DD o null si no trae una fecha reconocible.
 */
export function leerTerminoGarantia(texto: unknown): string | null {
  if (texto == null) return null;
  const s = sinTildes(String(texto)).trim();
  if (!s) return null;

  const isoDirecto = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (isoDirecto) return iso(+isoDirecto[1]!, +isoDirecto[2]!, +isoDirecto[3]!);
  const dma = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dma) return iso(+dma[3]!, +dma[2]!, +dma[1]!);

  const anio = /\b(19|20)\d{2}\b/.exec(s);
  if (!anio) return null;
  const a = +anio[0];
  const antes = s.slice(0, anio.index);

  let m: number | null = null;
  for (const w of antes.match(/[A-Z]+/g) ?? []) {
    m = mes(w);
    if (m) break;
  }
  if (!m) return null;

  const dias = (antes.match(/\b\d{1,2}\b/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 31);
  if (dias.length) return iso(a, m, dias[0]!);
  // Sin día: se toma el último día del mes, para no avisar antes de tiempo.
  return iso(a, m, new Date(Date.UTC(a, m, 0)).getUTCDate());
}

/** Fecha de término guardada en el activo, o null si el campo no trae una fecha. */
export function terminoGarantia(garantia: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(garantia.trim()) ? garantia.trim() : null;
}

export type EstadoGarantia = "vencida" | "por-vencer" | "vigente" | "sin-fecha";

export function hoyISO(d = new Date()): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

export function diasHasta(fecha: string, hoy = hoyISO()): number {
  return Math.round(
    (Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000,
  );
}

export function estadoGarantia(garantia: string, hoy = hoyISO()): EstadoGarantia {
  const f = terminoGarantia(garantia);
  if (!f) return "sin-fecha";
  const d = diasHasta(f, hoy);
  if (d < 0) return "vencida";
  return d <= DIAS_AVISO ? "por-vencer" : "vigente";
}

/** Para comparar números de serie: sin espacios, guiones ni diferencias de mayúsculas. */
export const serieNormal = (s: string) => s.replace(/[\s\-_.]/g, "").toUpperCase();

// ---------- Carga desde Excel ----------

export interface PropuestaGarantia {
  id: string;
  fecha: string | null;
  texto: string;
  serieExcel: string;
  serieSistema: string;
  actual: string;
  /** Tipo, marca, modelo y usuario según la planilla, para reconocer el equipo. */
  descripcion: string;
  motivo: "actualizar" | "igual" | "serie-distinta" | "no-existe" | "sin-fecha";
}

type Celda = string | number | boolean | null | undefined;
type ActivoMin = { id: string; serie: string; garantia: string };

const encabezado = (v: Celda) =>
  sinTildes(String(v ?? ""))
    .replace(/\s+/g, " ")
    .trim();

/**
 * Busca en las hojas del Excel la que tiene "ID ACTIVO" y "TERMINO DE GARANTIA", y propone
 * qué fecha guardar en cada activo. Solo propone actualizar si el ID existe y el N° de serie
 * coincide (o falta en alguno de los dos lados).
 */
export function proponerGarantias(
  hojas: { nombre: string; grid: Celda[][] }[],
  activos: ActivoMin[],
): { hoja: string; propuestas: PropuestaGarantia[] } | null {
  for (const h of hojas) {
    for (let fila = 0; fila < Math.min(10, h.grid.length); fila++) {
      const cab = (h.grid[fila] ?? []).map(encabezado);
      const cId = cab.findIndex((c) => c === "ID ACTIVO" || c === "ID");
      const cTerm = cab.findIndex(
        (c) => c.includes("TERMINO DE GARANTIA") || c.includes("VENCIMIENTO GARANTIA"),
      );
      if (cId < 0 || cTerm < 0) continue;
      const cSerie = cab.findIndex((c) => c.includes("SERIE"));
      const cols = ["TIPO DE ACTIVO", "MARCA", "MODELO", "USUARIO"]
        .map((n) => cab.indexOf(n))
        .filter((i) => i >= 0);
      const porId = new Map(activos.map((a) => [a.id.toUpperCase(), a]));
      const vistos = new Set<string>();
      const propuestas: PropuestaGarantia[] = [];
      for (const r of h.grid.slice(fila + 1)) {
        const id = String(r[cId] ?? "")
          .trim()
          .toUpperCase();
        if (!/^ACT-\d+$/.test(id) || vistos.has(id)) continue;
        vistos.add(id);
        const texto = String(r[cTerm] ?? "").trim();
        const fecha = leerTerminoGarantia(texto);
        const serieExcel = cSerie >= 0 ? String(r[cSerie] ?? "").trim() : "";
        const a = porId.get(id);
        const descripcion = cols
          .map((i) => String(r[i] ?? "").trim())
          .filter((v) => v && !/^SIN INFORMACI/.test(sinTildes(v)))
          .join(" · ");
        const base = {
          descripcion,
          id,
          fecha,
          texto,
          serieExcel,
          serieSistema: a?.serie ?? "",
          actual: a?.garantia ?? "",
        };
        let motivo: PropuestaGarantia["motivo"];
        if (!a) motivo = "no-existe";
        else if (!fecha) motivo = "sin-fecha";
        else if (
          serieNormal(serieExcel) &&
          serieNormal(a.serie) &&
          serieNormal(serieExcel) !== serieNormal(a.serie)
        )
          motivo = "serie-distinta";
        else motivo = a.garantia.trim() === fecha ? "igual" : "actualizar";
        propuestas.push({ ...base, motivo });
      }
      return { hoja: h.nombre, propuestas };
    }
  }
  return null;
}
