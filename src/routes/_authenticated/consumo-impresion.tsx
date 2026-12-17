import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Download, FileDown, Printer } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  consumoMes,
  diasDesde,
  paginasHastaDia,
  porDia,
  usePaginasPeriodo,
  variacion,
  type ConsumoMes,
} from "@/lib/consumo";
import { descargarCsv } from "@/lib/exportar";
import {
  activoDe,
  faltaActivar,
  useUltimasLecturas,
  type LecturaImpresora,
} from "@/lib/impresoras-vivo";
import { useInventory, type Activo } from "@/lib/inventory";
import { mesActual, mesAnterior, mesSiguiente, nombreMes } from "@/lib/movimientos";

export const Route = createFileRoute("/_authenticated/consumo-impresion")({
  head: () => ({
    meta: [
      { title: "Consumo de impresión · Inventario TI" },
      { name: "description", content: "Páginas impresas por impresora y ubicación, mes a mes." },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { mes?: string } =>
    typeof s["mes"] === "string" && /^\d{4}-\d{2}$/.test(s["mes"]) ? { mes: s["mes"] } : {},
  component: ConsumoImpresion,
});

interface Fila {
  ip: string;
  nombre: string;
  modelo: string;
  activo: Activo | null;
  ubicacion: string;
  actual: ConsumoMes;
  anterior: ConsumoMes | null;
  /** Páginas del mes anterior comparables con este mes (null si no se puede comparar). */
  base: number | null;
}

const fmt = (n: number) => n.toLocaleString("es-CL");

function ConsumoImpresion() {
  const list = useInventory();
  const navigate = useNavigate();
  const { mes: mesUrl } = Route.useSearch();
  const mes = mesUrl ?? mesActual();
  const previo = mesAnterior(mes);
  // Mes en curso: se compara con el mes anterior hasta el mismo día.
  const enCurso = mes === mesActual();
  const hoyDia = new Date().getDate();
  const etiquetaPrevio = `${nombreMes(previo, false)}${enCurso ? ` al ${hoyDia}` : ""}`;
  // Se pide desde dos meses antes: el último contador antes del mes anterior sirve de base.
  const q = usePaginasPeriodo(diasDesde(mesAnterior(previo)));
  const lecturas = useUltimasLecturas();

  const filas = useMemo<Fila[]>(() => {
    const diarias = q.data ?? [];
    const porIp = new Map<string, LecturaImpresora>((lecturas.data ?? []).map((l) => [l.ip, l]));
    const ips = [...new Set(diarias.map((d) => d.ip))];
    return ips
      .flatMap((ip) => {
        const actual = consumoMes(diarias, ip, mes);
        const anterior = consumoMes(diarias, ip, previo);
        if (!actual) return [];
        const l = porIp.get(ip);
        const activo = l
          ? activoDe(l, list)
          : (list.find((a) => a.ip.trim() === ip && /IMPRESORA/i.test(a.tipo)) ?? null);
        return [
          {
            ip,
            nombre: l?.nombre || activo?.area || ip,
            modelo: l?.modelo || [activo?.marca, activo?.modelo].filter(Boolean).join(" "),
            activo,
            ubicacion: activo?.ubicacion || "Sin asociar al inventario",
            actual,
            anterior,
            base:
              actual.parcial || !anterior || anterior.parcial
                ? null
                : enCurso
                  ? paginasHastaDia(diarias, ip, previo, hoyDia)
                  : anterior.paginas,
          },
        ];
      })
      .sort((a, b) => b.actual.paginas - a.actual.paginas);
  }, [q.data, lecturas.data, list, mes, previo, enCurso, hoyDia]);

  const total = filas.reduce((s, f) => s + f.actual.paginas, 0);
  // Solo se comparan impresoras con los dos meses completos: un mes parcial daría una variación engañosa.
  const comparables = filas.filter((f) => f.base !== null);
  const compActual = comparables.reduce((s, f) => s + f.actual.paginas, 0);
  const totalPrevio = comparables.reduce((s, f) => s + (f.base ?? 0), 0);
  const hayPrevio = comparables.length > 0;
  const dias = porDia(q.data ?? [], mes);
  const maxDia = Math.max(1, ...dias.map((d) => d.paginas));
  const promedio = dias.length ? Math.round(total / dias.length) : 0;
  const ubicaciones = useMemo(() => {
    const m = new Map<
      string,
      { paginas: number; anterior: number; impresoras: number; compA: number; compB: number }
    >();
    for (const f of filas) {
      const u = m.get(f.ubicacion) ?? {
        paginas: 0,
        anterior: 0,
        impresoras: 0,
        compA: 0,
        compB: 0,
      };
      u.paginas += f.actual.paginas;
      u.anterior += f.anterior?.paginas ?? 0;
      if (f.base !== null) {
        u.compA += f.actual.paginas;
        u.compB += f.base;
      }
      u.impresoras++;
      m.set(f.ubicacion, u);
    }
    return [...m.entries()].sort((a, b) => b[1].paginas - a[1].paginas);
  }, [filas]);
  const hayParciales = filas.some((f) => f.actual.parcial || (f.anterior?.parcial ?? false));

  const irA = (m: string) => navigate({ to: "/consumo-impresion", search: { mes: m } });
  const pdf = () => {
    const anterior = document.title;
    document.title = `Consumo de impresion ${nombreMes(mes)}`;
    window.print();
    document.title = anterior;
  };
  const csv = () =>
    descargarCsv(
      `consumo-impresion-${mes}.csv`,
      [
        "Impresora",
        "IP",
        "Modelo",
        "ID inventario",
        "Ubicación",
        `Páginas ${nombreMes(mes)}`,
        `Páginas ${nombreMes(previo)}${enCurso ? ` hasta el día ${hoyDia}` : ""}`,
        "Variación %",
        "Dato parcial",
      ],
      filas.map((f) => [
        f.nombre,
        f.ip,
        f.modelo,
        f.activo?.id ?? "",
        f.ubicacion,
        f.actual.paginas,
        (enCurso ? f.base : f.anterior?.paginas) ?? "",
        variacion(f.actual.paginas, f.base) ?? "",
        f.actual.parcial ? "Sí" : "No",
      ]),
    );

  return (
    <>
      <PageTitle
        title="Consumo de impresión"
        subtitle={`Páginas impresas en ${nombreMes(mes)}, según el agente de impresoras`}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button onClick={pdf} disabled={filas.length === 0}>
              <FileDown className="h-4 w-4" /> Exportar a PDF
            </Button>
            <Button variant="outline" onClick={csv} disabled={filas.length === 0}>
              <Download className="h-4 w-4" /> Exportar a Excel (CSV)
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="outline" size="icon" onClick={() => irA(previo)} aria-label="Mes anterior">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Input
          type="month"
          value={mes}
          max={mesActual()}
          onChange={(e) => e.target.value && irA(e.target.value)}
          className="w-44"
          aria-label="Mes"
        />
        <Button
          variant="outline"
          size="icon"
          onClick={() => irA(mesSiguiente(mes))}
          disabled={mes >= mesActual()}
          aria-label="Mes siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {q.isLoading ? (
        <div className="panel text-center text-muted-foreground">Cargando contadores…</div>
      ) : q.isError ? (
        <div className="panel mx-auto max-w-2xl text-center">
          {faltaActivar(q.error)
            ? "Falta activar el monitoreo de impresoras en la base de datos (Gestión > Impresoras > En vivo)."
            : "No se pudieron leer los contadores de las impresoras."}
        </div>
      ) : filas.length === 0 ? (
        <div className="panel mx-auto max-w-2xl text-center">
          <Printer className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">
            Sin lecturas de impresoras en {nombreMes(mes)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Este reporte usa los contadores que envía el agente de impresoras. Revisa en{" "}
            <Link to="/impresoras" className="text-primary underline">
              Gestión &gt; Impresoras &gt; En vivo
            </Link>{" "}
            que el agente esté enviando datos.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
            <StatCard
              label="Páginas del mes"
              value={fmt(total)}
              hint={`${filas.length} impresoras con datos`}
            />
            <StatCard
              label={`Vs ${nombreMes(previo, false)}`}
              value={(() => {
                const v = hayPrevio ? variacion(compActual, totalPrevio) : null;
                return v === null ? "—" : `${v > 0 ? "+" : ""}${v}%`;
              })()}
              hint={
                hayPrevio
                  ? `${fmt(totalPrevio)} páginas${enCurso ? ` hasta el día ${hoyDia}` : ""}${comparables.length < filas.length ? ` · ${comparables.length} de ${filas.length} impresoras comparables` : ""}`
                  : "Sin un mes anterior completo para comparar"
              }
            />
            <StatCard
              label="Promedio por día"
              value={fmt(promedio)}
              hint={`${dias.length} días con lecturas`}
            />
            <StatCard
              label="La que más imprime"
              value={total ? `${Math.round((filas[0]!.actual.paginas / total) * 100)}%` : "—"}
              hint={filas[0]?.nombre ?? ""}
            />
          </div>

          <div className="panel mb-4 break-inside-avoid">
            <h2 className="mb-3 font-semibold">Páginas por día</h2>
            <div
              className="flex h-36 items-end gap-0.5"
              role="img"
              aria-label={`Páginas por día en ${nombreMes(mes)}`}
            >
              {dias.map((d) => (
                <div
                  key={d.dia}
                  className="group flex flex-1 flex-col items-center justify-end"
                  title={`${d.dia.slice(8)}/${d.dia.slice(5, 7)}: ${fmt(d.paginas)} páginas`}
                >
                  <div
                    className="w-full rounded-t bg-primary print:[print-color-adjust:exact]"
                    style={{ height: `${Math.max(2, (d.paginas / maxDia) * 128)}px` }}
                  />
                  <span className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                    {Number(d.dia.slice(8))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel mb-4 overflow-x-auto">
            <h2 className="mb-3 font-semibold">Por impresora</h2>
            <table className="w-full min-w-[760px] text-sm print:min-w-0 print:text-xs">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2">Impresora</th>
                  <th className="px-2 py-2">Ubicación</th>
                  <th className="px-2 py-2 text-right">{nombreMes(mes, false)}</th>
                  <th className="px-2 py-2 text-right">{etiquetaPrevio}</th>
                  <th className="px-2 py-2 text-right">Variación</th>
                  <th className="w-[22%] py-2 pl-2">% del total</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  const v = variacion(f.actual.paginas, f.base);
                  const pct = total ? (f.actual.paginas / total) * 100 : 0;
                  return (
                    <tr key={f.ip} className="break-inside-avoid border-b align-top last:border-0">
                      <td className="py-2 pr-2">
                        <div className="font-medium">{f.nombre}</div>
                        <div className="text-xs text-muted-foreground">
                          {f.ip}
                          {f.modelo && ` · ${f.modelo}`}
                          {f.activo && (
                            <>
                              {" · "}
                              <Link
                                to="/equipo/$id"
                                params={{ id: f.activo.id }}
                                className="font-mono text-primary hover:underline"
                              >
                                {f.activo.id}
                              </Link>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2">{f.ubicacion}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">
                        {fmt(f.actual.paginas)}
                        {f.actual.parcial && (
                          <span className="text-warning" title="Monitoreo iniciado dentro del mes">
                            *
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                        {enCurso
                          ? f.base !== null
                            ? fmt(f.base)
                            : "—"
                          : f.anterior
                            ? fmt(f.anterior.paginas)
                            : "—"}
                        {f.anterior?.parcial && <span className="text-warning">*</span>}
                      </td>
                      <td
                        className={`px-2 py-2 text-right tabular-nums ${v !== null && v >= 25 ? "font-semibold text-destructive" : v !== null && v <= -25 ? "text-success" : ""}`}
                      >
                        {v === null ? "—" : `${v > 0 ? "+" : ""}${v}%`}
                      </td>
                      <td className="py-2 pl-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full bg-primary print:[print-color-adjust:exact]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-10 text-right text-xs tabular-nums">
                            {Math.round(pct)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="panel mb-4 overflow-x-auto break-inside-avoid">
            <h2 className="mb-3 font-semibold">Por ubicación</h2>
            <table className="w-full text-sm print:text-xs">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2">Ubicación</th>
                  <th className="px-2 py-2 text-right">Impresoras</th>
                  <th className="px-2 py-2 text-right">{nombreMes(mes, false)}</th>
                  <th className="px-2 py-2 text-right">{etiquetaPrevio}</th>
                  <th className="py-2 pl-2 text-right">Variación</th>
                </tr>
              </thead>
              <tbody>
                {ubicaciones.map(([u, x]) => {
                  const v = x.compB ? variacion(x.compA, x.compB) : null;
                  return (
                    <tr key={u} className="border-b last:border-0">
                      <td className="py-2 pr-2 font-medium">{u}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{x.impresoras}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">
                        {fmt(x.paginas)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                        {enCurso
                          ? x.compB
                            ? fmt(x.compB)
                            : "—"
                          : x.anterior
                            ? fmt(x.anterior)
                            : "—"}
                      </td>
                      <td className="py-2 pl-2 text-right tabular-nums">
                        {v === null ? "—" : `${v > 0 ? "+" : ""}${v}%`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-muted-foreground">
            Páginas = contador total de la impresora al final del mes menos el del cierre del mes
            anterior.
            {enCurso &&
              ` Como el mes está en curso, la variación lo compara con ${nombreMes(previo, false)} hasta el día ${hoyDia}.`}
            {hayParciales &&
              " * Dato parcial: el monitoreo de esa impresora empezó dentro del mes, así que solo cuenta lo registrado desde entonces y no se compara."}{" "}
            Las variaciones de 25% o más se marcan en rojo.
          </p>
        </>
      )}
    </>
  );
}
