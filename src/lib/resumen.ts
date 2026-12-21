/**
 * Resumen semanal del inventario por correo: garantías por vencer, préstamos largos,
 * impresoras con problemas y movimientos de la semana. Funciones puras: las usa el servidor
 * para enviar el correo y la pantalla "Resumen semanal" para mostrar la vista previa.
 */
import type { Evento } from "@/lib/eventos";
import { diasHasta, hoyISO, leerTerminoGarantia } from "@/lib/garantia";
import { alertasDe, estadoVivo, TEXTO_ESTADO, type LecturaImpresora } from "@/lib/impresoras-vivo";
import type { Activo } from "@/lib/inventory";
import {
  clasificar,
  idsMasivos,
  resumir,
  TEXTO_CATEGORIA,
  type Categoria,
} from "@/lib/movimientos";

export const DIAS_GARANTIA = 60;
export const DIAS_PRESTAMO = 30;
const MAX_FILAS = 15;

export interface DatosResumen {
  activos: Activo[];
  /** Movimientos de los últimos 7 días. */
  eventosSemana: Evento[];
  /** Cambios de estado de los equipos que hoy están en préstamo (para saber desde cuándo). */
  eventosPrestamo: Evento[];
  lecturas: LecturaImpresora[];
  ahora: Date;
  /** Dirección del inventario, para los enlaces del correo. */
  url: string;
}

export interface Resumen {
  asunto: string;
  html: string;
  texto: string;
  conteo: { garantias: number; prestamos: number; impresoras: number; movimientos: number };
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fechaCorta = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const equipo = (a: Activo) => [a.tipo, a.marca, a.modelo].filter(Boolean).join(" ");
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const diaMes = (d: Date) => `${d.getDate()} de ${MESES[d.getMonth()]}`;
const sinBaja = (a: Activo) => a.estado.toUpperCase() !== "BAJA";
const esPrestamo = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim() === "PRESTAMO";

export function garantiasPorVencer(activos: Activo[], hoy: string) {
  return activos
    .filter(sinBaja)
    .flatMap((a) => {
      const t = leerTerminoGarantia(a.garantia);
      if (!t) return [];
      const dias = diasHasta(t, hoy);
      return dias >= -7 && dias <= DIAS_GARANTIA ? [{ activo: a, termino: t, dias }] : [];
    })
    .sort((x, y) => x.dias - y.dias);
}

export function prestamos(activos: Activo[], eventos: Evento[], hoy: string) {
  return activos
    .filter((a) => esPrestamo(a.estado))
    .map((a) => {
      const inicio = eventos
        .filter((e) => e.activo_id === a.id && e.campo === "estado" && esPrestamo(e.valor_nuevo))
        .map((e) => e.creado_at)
        .sort()
        .at(-1);
      const dias = inicio ? -diasHasta(inicio.slice(0, 10), hoy) : null;
      return { activo: a, desde: inicio?.slice(0, 10) ?? null, dias };
    })
    .sort((x, y) => (y.dias ?? -1) - (x.dias ?? -1));
}

export function impresorasConProblemas(lecturas: LecturaImpresora[], ahora: Date) {
  return lecturas
    .map((l) => ({ l, estado: estadoVivo(l, ahora), alertas: alertasDe(l) }))
    .filter((x) => x.estado !== "ok")
    .sort((a, b) => a.l.nombre.localeCompare(b.l.nombre, "es"));
}

function seccion(titulo: string, cuerpo: string) {
  return `<h3 style="margin:20px 0 6px;font-size:15px;color:#0f172a">${titulo}</h3>${cuerpo}`;
}
function tabla(enc: string[], filas: string[][]) {
  const th = enc
    .map(
      (h) =>
        `<th style="text-align:left;padding:4px 8px;border-bottom:1px solid #cbd5e1;color:#64748b;font-size:12px;font-weight:600">${h}</th>`,
    )
    .join("");
  const tr = filas
    .map(
      (f) =>
        `<tr>${f.map((c) => `<td style="padding:4px 8px;border-bottom:1px solid #e2e8f0;font-size:13px;vertical-align:top">${c}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<table style="border-collapse:collapse;width:100%">${th ? `<tr>${th}</tr>` : ""}${tr}</table>`;
}
const vacio = (t: string) => `<p style="margin:0;color:#16a34a;font-size:13px">${t}</p>`;
const mas = (n: number) =>
  n > MAX_FILAS
    ? `<p style="margin:4px 0 0;color:#64748b;font-size:12px">… y ${n - MAX_FILAS} más.</p>`
    : "";

export function armarResumen(d: DatosResumen): Resumen {
  const hoy = hoyISO(d.ahora);
  const inicioSemana = new Date(d.ahora.getTime() - 7 * 86_400_000);
  const link = (id: string) =>
    `<a href="${esc(d.url)}/equipo/${encodeURIComponent(id)}" style="color:#1d4ed8;font-family:monospace">${esc(id)}</a>`;

  const gar = garantiasPorVencer(d.activos, hoy);
  const pre = prestamos(d.activos, d.eventosPrestamo, hoy);
  const largos = pre.filter((p) => p.dias === null || p.dias >= DIAS_PRESTAMO);
  const imp = impresorasConProblemas(d.lecturas, d.ahora);
  const r = resumir(d.eventosSemana);
  const masivos = idsMasivos(d.eventosSemana);
  const movs = d.eventosSemana.filter((e) => !masivos.has(e.id));
  const porId = new Map(d.activos.map((a) => [a.id, a]));

  const sGar = gar.length
    ? tabla(
        ["Equipo", "Usuario", "Término", ""],
        gar
          .slice(0, MAX_FILAS)
          .map((g) => [
            `${link(g.activo.id)} ${esc(equipo(g.activo))}`,
            esc(g.activo.usuario || "—"),
            fechaCorta(g.termino),
            g.dias < 0
              ? `<b style="color:#dc2626">venció hace ${-g.dias} d</b>`
              : g.dias === 0
                ? "<b>vence hoy</b>"
                : `en ${g.dias} días`,
          ]),
      ) + mas(gar.length)
    : vacio(`Ninguna garantía vence en los próximos ${DIAS_GARANTIA} días.`);

  const sPre = pre.length
    ? tabla(
        ["Equipo", "Usuario", "Prestado desde", ""],
        pre
          .slice(0, MAX_FILAS)
          .map((p) => [
            `${link(p.activo.id)} ${esc(equipo(p.activo))}`,
            esc(p.activo.usuario || "—"),
            p.desde ? fechaCorta(p.desde) : "sin registro",
            p.dias === null
              ? ""
              : p.dias >= DIAS_PRESTAMO
                ? `<b style="color:#dc2626">${p.dias} días</b>`
                : `${p.dias} días`,
          ]),
      ) + mas(pre.length)
    : vacio("No hay equipos en préstamo.");

  const sImp =
    d.lecturas.length === 0
      ? `<p style="margin:0;color:#64748b;font-size:13px">Sin datos del agente de impresoras en la última semana.</p>`
      : imp.length
        ? tabla(
            ["Impresora", "Estado", "Detalle"],
            imp
              .slice(0, MAX_FILAS)
              .map((x) => [
                `${esc(x.l.nombre || x.l.ip)} <span style="color:#64748b">${esc(x.l.ip)}</span>`,
                esc(TEXTO_ESTADO[x.estado]),
                esc(
                  x.estado === "alerta"
                    ? x.alertas.join(", ")
                    : x.estado === "sin-datos"
                      ? "El agente no envía lecturas"
                      : "No responde",
                ),
              ]),
          ) + mas(imp.length)
        : vacio(`Las ${d.lecturas.length} impresoras están en línea y sin alertas.`);

  const conteos = (Object.keys(TEXTO_CATEGORIA) as Categoria[])
    .filter((c) => r.porCategoria[c] > 0)
    .map((c) => `${TEXTO_CATEGORIA[c]}: <b>${r.porCategoria[c]}</b>`)
    .join(" · ");
  const sMov = r.total
    ? `<p style="margin:0 0 6px;font-size:13px">${r.total} movimientos en ${r.equipos} equipos. ${conteos}</p>` +
      tabla(
        [],
        movs.slice(0, MAX_FILAS).map((e) => {
          const a = porId.get(e.activo_id);
          return [
            fechaCorta(e.creado_at.slice(0, 10)),
            `${link(e.activo_id)} ${esc(a ? equipo(a) : "")}`,
            `${esc(TEXTO_CATEGORIA[clasificar(e)])}: ${esc(e.tipo_evento === "cambio" ? `${e.valor_anterior || "sin dato"} → ${e.valor_nuevo || "sin dato"}` : e.tipo_evento === "alta" ? "alta en el inventario" : "baja del inventario")}`,
          ];
        }),
      ) +
      mas(movs.length)
    : `<p style="margin:0;color:#64748b;font-size:13px">Sin movimientos esta semana.</p>`;

  const periodo = `${diaMes(inicioSemana)} al ${diaMes(d.ahora)}`;
  const destacados = [
    gar.filter((g) => g.dias <= 30).length &&
      `${gar.filter((g) => g.dias <= 30).length} garantías vencen en 30 días o menos`,
    largos.length && `${largos.length} préstamos con ${DIAS_PRESTAMO} días o más`,
    imp.length && `${imp.length} impresoras con problemas`,
  ].filter(Boolean) as string[];

  const html = `<div style="font-family:Arial,sans-serif;color:#0f172a;max-width:720px">
<p style="margin:0 0 4px;color:#64748b;font-size:12px">Inventario TI · Gerencia de Informática</p>
<h2 style="margin:0 0 4px;font-size:20px">Resumen semanal</h2>
<p style="margin:0 0 12px;color:#475569;font-size:13px">Del ${esc(periodo)} · ${d.activos.filter(sinBaja).length} equipos en el inventario</p>
${destacados.length ? `<div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:8px 12px;font-size:13px">Atención: ${esc(destacados.join(" · "))}.</div>` : `<div style="background:#dcfce7;border:1px solid #22c55e;border-radius:6px;padding:8px 12px;font-size:13px">Todo en orden esta semana.</div>`}
${seccion(`Garantías por vencer (${gar.length})`, sGar)}
${seccion(`Equipos en préstamo (${pre.length})`, sPre)}
${seccion(`Impresoras con problemas (${imp.length})`, sImp)}
${seccion("Movimientos de la semana", sMov)}
<p style="margin-top:20px;font-size:13px"><a href="${esc(d.url)}" style="color:#1d4ed8">Abrir el Inventario TI</a></p>
<p style="margin-top:8px;color:#94a3b8;font-size:11px">Correo automático de cada lunes. Garantías: vencidas en la última semana o por vencer en ${DIAS_GARANTIA} días. Préstamos marcados en rojo: ${DIAS_PRESTAMO} días o más.</p>
</div>`;

  const texto = [
    `Inventario TI · Resumen semanal (${periodo})`,
    destacados.length ? `Atención: ${destacados.join(" · ")}.` : "Todo en orden esta semana.",
    "",
    `GARANTÍAS POR VENCER (${gar.length})`,
    ...gar
      .slice(0, MAX_FILAS)
      .map(
        (g) =>
          `- ${g.activo.id} ${equipo(g.activo)} · ${g.activo.usuario || "—"} · ${fechaCorta(g.termino)} (${g.dias < 0 ? `venció hace ${-g.dias} d` : `en ${g.dias} días`})`,
      ),
    "",
    `EQUIPOS EN PRÉSTAMO (${pre.length})`,
    ...pre
      .slice(0, MAX_FILAS)
      .map(
        (p) =>
          `- ${p.activo.id} ${equipo(p.activo)} · ${p.activo.usuario || "—"} · ${p.dias === null ? "sin fecha" : `${p.dias} días`}`,
      ),
    "",
    `IMPRESORAS CON PROBLEMAS (${imp.length})`,
    ...imp
      .slice(0, MAX_FILAS)
      .map(
        (x) =>
          `- ${x.l.nombre || x.l.ip} (${x.l.ip}): ${TEXTO_ESTADO[x.estado]}${x.alertas.length && x.estado === "alerta" ? ` · ${x.alertas.join(", ")}` : ""}`,
      ),
    "",
    `MOVIMIENTOS DE LA SEMANA: ${r.total}`,
    "",
    d.url,
  ].join("\n");

  return {
    asunto: `Inventario TI · Resumen semanal ${periodo}${destacados.length ? ` · ${destacados.length} ${destacados.length === 1 ? "tema" : "temas"} por revisar` : ""}`,
    html,
    texto,
    conteo: {
      garantias: gar.length,
      prestamos: largos.length,
      impresoras: imp.length,
      movimientos: r.total,
    },
  };
}
