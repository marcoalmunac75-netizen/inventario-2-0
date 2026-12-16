/**
 * Lectura del panel de impresoras de Tecnosop (https://tecnosop.cl/mvp/proyecto.php).
 * El portal no tiene exportación ni API: el usuario copia la tabla (Ctrl+A, Ctrl+C) y la pega en
 * el inventario. Este módulo convierte ese texto en filas y las cruza con el inventario por serie.
 */
import type { Activo } from "@/lib/inventory";

export const URL_TECNOSOP = "https://tecnosop.cl/mvp/proyecto.php";

export interface ImpresoraTecnosop {
  numero: number;
  nombre: string;
  sede: string;
  modelo: string;
  ip: string;
  codigo: string;
  serie: string;
  /** "Online", "Offline"… tal como lo muestra el portal; vacío si no se encontró. */
  conexion: string;
  revisado: string;
  /** Fecha y hora del último contador leído (ISO local, sin zona) o "" si no hay. */
  ultimoContador: string;
  diasConLectura: number | null;
  diasPeriodo: number;
}

export interface LecturaTecnosop {
  /** Momento en que se pegó (ISO). */
  pegadoEn: string;
  impresoras: ImpresoraTecnosop[];
}

const IP = String.raw`\d{1,3}(?:\.\d{1,3}){3}`;
const DETALLE = new RegExp(
  String.raw`([^\n\t·#]*?)\s*·\s*([^\n\t·]+?)\s*·\s*(${IP})\s*·\s*c[oó]d\.?\s*([^\s·]+)\s*·\s*S\s*/\s*N\s*([A-Za-z0-9-]+)`,
  "i",
);
const FECHA = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?,?\s+(\d{1,2}):(\d{2})\s*(?:([ap])\.?\s*m\.?)?/i;

export const normSerie = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Convierte el texto copiado del panel en filas. `ahora` fija el año de "15/12, 12:53 p. m.". */
export function parsearTecnosop(texto: string, ahora = new Date()): ImpresoraTecnosop[] {
  const limpio = texto.replace(/\r/g, "").replace(/ /g, " ");
  const marcas = [...limpio.matchAll(/(?:^|[\s\t])#(\d{1,4})\s+/g)];
  const res: ImpresoraTecnosop[] = [];
  const vistos = new Set<string>();
  marcas.forEach((m, i) => {
    const ini = (m.index ?? 0) + m[0].length;
    const fin = marcas[i + 1]?.index ?? limpio.length;
    const bloque = limpio.slice(ini, fin);
    const d = DETALLE.exec(bloque);
    if (!d) return;
    const serie = (d[5] ?? "").toUpperCase();
    if (vistos.has(normSerie(serie))) return;
    vistos.add(normSerie(serie));

    // Nombre: lo que hay antes del detalle. Si la sede quedó en la misma línea, se separa.
    const antes = bloque.slice(0, d.index);
    let nombre = (antes.split("\n")[0] ?? "").trim();
    let sede = (d[1] ?? "").trim();
    if (!nombre) {
      nombre = sede;
      sede = "";
    }

    const resto = bloque.slice(d.index + (d[0] ?? "").length);
    const conexion =
      /\b(online|offline|en l[ií]nea|sin conexi[oó]n|desconectad[ao]|apagad[ao])\b/i.exec(
        resto,
      )?.[1] ?? "";
    const revisado = /revisad[oa]\s+(hace\s+\d+\s*\w+|reci[eé]n|ahora)/i.exec(resto)?.[1] ?? "";
    const dias = /(\d{1,2})\s*\/\s*(\d{1,2})\s*d[ií]as?\s+con\s+lectura/i.exec(resto);
    const f = FECHA.exec(resto);
    res.push({
      numero: Number(m[1] ?? ""),
      nombre: nombre || `Impresora #${m[1] ?? ""}`,
      sede,
      modelo: (d[2] ?? "").trim(),
      ip: d[3] ?? "",
      codigo: d[4] ?? "",
      serie,
      conexion: conexion ? conexion.charAt(0).toUpperCase() + conexion.slice(1).toLowerCase() : "",
      revisado,
      ultimoContador: f ? fechaDe(f, ahora) : "",
      diasConLectura: dias ? Number(dias[1] ?? 0) : null,
      diasPeriodo: dias ? Number(dias[2] ?? 14) : 14,
    });
  });
  return res;
}

function fechaDe(f: RegExpExecArray, ahora: Date): string {
  const dia = Number(f[1] ?? "");
  const mes = Number(f[2] ?? "");
  let hora = Number(f[4] ?? "");
  const min = Number(f[5] ?? "");
  const ampm = (f[6] ?? "").toLowerCase();
  if (ampm === "p" && hora < 12) hora += 12;
  if (ampm === "a" && hora === 12) hora = 0;
  let anio =
    (f[3] ?? "")
      ? Number((f[3] ?? "").length === 2 ? `20${f[3] ?? ""}` : (f[3] ?? ""))
      : ahora.getFullYear();
  // Sin año: si la fecha quedaría en el futuro, es del año anterior (lecturas de diciembre vistas en enero).
  if (
    !(f[3] ?? "") &&
    new Date(anio, mes - 1, dia, hora, min).getTime() > ahora.getTime() + 86_400_000
  )
    anio -= 1;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${anio}-${p(mes)}-${p(dia)}T${p(hora)}:${p(min)}`;
}

export type Alerta =
  "sin-conexion" | "sin-lectura" | "irregular" | "ip-distinta" | "no-en-inventario";

export const TEXTO_ALERTA: Record<Alerta, string> = {
  "sin-conexion": "Sin conexión",
  "sin-lectura": "Sin lectura reciente",
  irregular: "Lecturas irregulares",
  "ip-distinta": "IP distinta al inventario",
  "no-en-inventario": "No está en el inventario",
};

export interface FilaMonitor {
  t: ImpresoraTecnosop;
  activo: Activo | null;
  alertas: Alerta[];
  /** Horas desde el último contador hasta el momento en que se pegó la lectura. */
  horasSinLectura: number | null;
}

/** Umbrales: sin lectura más de 48 h, o lectura en menos de la mitad de los días del período. */
export const HORAS_SIN_LECTURA = 48;

export const esImpresoraRicoh = (a: Activo) =>
  /IMPRESORA/i.test(a.tipo) && !/CHEQUE/i.test(a.tipo) && /RICOH/i.test(a.marca);

export function cruzar(lectura: LecturaTecnosop, inventario: Activo[]) {
  const porSerie = new Map(inventario.filter((a) => a.serie).map((a) => [normSerie(a.serie), a]));
  const pegado = new Date(lectura.pegadoEn).getTime();
  const usados = new Set<string>();
  const filas: FilaMonitor[] = lectura.impresoras.map((t) => {
    const activo = porSerie.get(normSerie(t.serie)) ?? null;
    if (activo) usados.add(activo.id);
    const alertas: Alerta[] = [];
    if (t.conexion && !/^(online|en l[ií]nea)$/i.test(t.conexion)) alertas.push("sin-conexion");
    const horas = t.ultimoContador
      ? Math.max(0, (pegado - new Date(t.ultimoContador).getTime()) / 3_600_000)
      : null;
    if (horas === null || horas > HORAS_SIN_LECTURA) alertas.push("sin-lectura");
    if (t.diasConLectura !== null && t.diasConLectura < t.diasPeriodo / 2)
      alertas.push("irregular");
    if (!activo) alertas.push("no-en-inventario");
    else if (activo.ip.trim() && /\d+\.\d+\.\d+\.\d+/.test(activo.ip) && activo.ip.trim() !== t.ip)
      alertas.push("ip-distinta");
    return { t, activo, alertas, horasSinLectura: horas };
  });
  const faltanEnTecnosop = inventario.filter(
    (a) => esImpresoraRicoh(a) && !usados.has(a.id) && !/BAJA|DAÑAD/i.test(a.estado),
  );
  return { filas, faltanEnTecnosop };
}

/** IP del inventario a corregir con la de Tecnosop (solo cuando difieren). */
export const correccionesIp = (filas: FilaMonitor[]) =>
  filas
    .filter((f) => f.activo && f.alertas.includes("ip-distinta"))
    .map((f) => ({ id: f.activo!.id, cambios: { ip: f.t.ip } }));
