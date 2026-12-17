import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileDown } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatFechaHora, tituloEvento, type Evento } from "@/lib/eventos";
import { descargarCsv } from "@/lib/exportar";
import { useInventory } from "@/lib/inventory";
import {
  CATEGORIAS,
  clasificar,
  idsMasivos,
  mesActual,
  mesAnterior,
  mesSiguiente,
  nombreMes,
  rangoMes,
  resumir,
  TEXTO_CATEGORIA,
  useEventosEntre,
  type Categoria,
} from "@/lib/movimientos";

export const Route = createFileRoute("/_authenticated/movimientos")({
  head: () => ({
    meta: [
      { title: "Movimientos del mes · Inventario TI" },
      {
        name: "description",
        content: "Altas, bajas, cambios de usuario, préstamos y traslados del mes.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { mes?: string } =>
    typeof s["mes"] === "string" && /^\d{4}-\d{2}$/.test(s["mes"]) ? { mes: s["mes"] } : {},
  component: Movimientos,
});

/** Tarjetas del resumen (las demás categorías quedan en el detalle). */
const TARJETAS: { c: Categoria; hint: string; tone?: "success" | "warning" | "destructive" }[] = [
  { c: "alta", hint: "Equipos nuevos en el inventario", tone: "success" },
  { c: "baja", hint: "Eliminados o pasados a BAJA", tone: "destructive" },
  { c: "usuario", hint: "Entregas y reasignaciones" },
  { c: "prestamo", hint: "Equipos prestados", tone: "warning" },
  { c: "traslado", hint: "Cambios de ubicación" },
  { c: "danado", hint: "Pasaron a DAÑADO", tone: "destructive" },
];

function Movimientos() {
  const list = useInventory();
  const navigate = useNavigate();
  const { mes: mesUrl } = Route.useSearch();
  const mes = mesUrl ?? mesActual();
  const previo = mesAnterior(mes);
  const q = useEventosEntre(rangoMes(previo).desde, rangoMes(mes).hasta);
  const [filtro, setFiltro] = useState<Categoria | "todas">("todas");

  const inicio = rangoMes(mes).desde;
  const { actuales, anteriores } = useMemo(() => {
    const todos = q.data ?? [];
    return {
      actuales: todos.filter((e) => e.creado_at >= inicio),
      anteriores: todos.filter((e) => e.creado_at < inicio),
    };
  }, [q.data, inicio]);
  const r = resumir(actuales);
  const rPrevio = resumir(anteriores);
  const masivos = useMemo(() => idsMasivos(actuales), [actuales]);
  const detalle = actuales.filter(
    (e) => !masivos.has(e.id) && (filtro === "todas" || clasificar(e) === filtro),
  );
  const porId = useMemo(() => new Map(list.map((a) => [a.id, a])), [list]);
  const esFuturo = mes >= mesSiguiente(mesActual());

  const irA = (m: string) => {
    setFiltro("todas");
    navigate({ to: "/movimientos", search: { mes: m } });
  };
  const equipo = (e: Evento) => {
    const a = porId.get(e.activo_id);
    return a
      ? [a.tipo, a.marca, a.modelo].filter(Boolean).join(" ")
      : "Ya no está en el inventario";
  };
  const pdf = () => {
    const anterior = document.title;
    document.title = `Movimientos ${nombreMes(mes)}`;
    window.print();
    document.title = anterior;
  };
  const csv = () =>
    descargarCsv(
      `movimientos-${mes}.csv`,
      [
        "Fecha",
        "ID",
        "Equipo",
        "Usuario actual",
        "Tipo de movimiento",
        "Detalle",
        "Registrado por",
      ],
      actuales
        .filter((e) => !masivos.has(e.id))
        .map((e) => [
          formatFechaHora(e.creado_at),
          e.activo_id,
          equipo(e),
          porId.get(e.activo_id)?.usuario ?? "",
          TEXTO_CATEGORIA[clasificar(e)],
          tituloEvento(e),
          e.usuario_email,
        ]),
    );

  return (
    <>
      <PageTitle
        title="Movimientos del mes"
        subtitle={`Altas, bajas, entregas, préstamos y traslados de ${nombreMes(mes)}`}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button onClick={pdf} disabled={!q.isSuccess}>
              <FileDown className="h-4 w-4" /> Exportar a PDF
            </Button>
            <Button variant="outline" onClick={csv} disabled={!q.isSuccess}>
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
          disabled={esFuturo || mes === mesActual()}
          aria-label="Mes siguiente"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        {mes !== mesActual() && (
          <Button variant="link" onClick={() => irA(mesActual())}>
            Ir al mes actual
          </Button>
        )}
      </div>

      {q.isLoading ? (
        <div className="panel text-center text-muted-foreground">Cargando movimientos…</div>
      ) : q.isError ? (
        <div className="panel text-center text-destructive">
          No se pudo leer el historial.{" "}
          <Button variant="link" onClick={() => q.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6">
            {TARJETAS.map(({ c, hint, tone }) => (
              <StatCard
                key={c}
                label={TEXTO_CATEGORIA[c]}
                value={r.porCategoria[c]}
                hint={`${hint} · ${comparar(r.porCategoria[c], rPrevio.porCategoria[c], previo)}`}
                tone={tone ?? "default"}
              />
            ))}
          </div>

          <div className="panel mb-4 grid gap-3 text-sm sm:grid-cols-2 print:grid-cols-2">
            <div>
              <h2 className="mb-1 font-semibold">Resumen</h2>
              <p>
                <b>{r.total}</b> movimientos en <b>{r.equipos}</b> equipos distintos
                {r.porCategoria["fin-prestamo"] > 0 && (
                  <>
                    {" "}
                    · <b>{r.porCategoria["fin-prestamo"]}</b> préstamos devueltos
                  </>
                )}
                {r.porCategoria.otro > 0 && (
                  <>
                    {" "}
                    · <b>{r.porCategoria.otro}</b> otros cambios (estado, área, responsable o
                    empresa)
                  </>
                )}
                .
              </p>
              {(r.masivas.altas > 0 || r.masivas.bajas > 0) && (
                <p className="mt-1 text-xs text-muted-foreground">
                  No se cuentan {r.masivas.altas > 0 && `${r.masivas.altas} altas`}
                  {r.masivas.altas > 0 && r.masivas.bajas > 0 && " y "}
                  {r.masivas.bajas > 0 && `${r.masivas.bajas} bajas`} hechas de una vez por una
                  carga o reemplazo de la planilla.
                </p>
              )}
            </div>
            <div>
              <h2 className="mb-1 font-semibold">Registrado por</h2>
              {r.porPersona.length === 0 ? (
                <p className="text-muted-foreground">—</p>
              ) : (
                <ul className="space-y-0.5">
                  {r.porPersona.map(([p, n]) => (
                    <li key={p} className="flex justify-between gap-2">
                      <span className="truncate">{p}</span>
                      <span className="tabular-nums">{n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="panel overflow-x-auto">
            <Tabs
              value={filtro}
              onValueChange={(v) => setFiltro(v as Categoria | "todas")}
              className="mb-3 print:hidden"
            >
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="todas">Todos ({r.total})</TabsTrigger>
                {CATEGORIAS.filter((c) => r.porCategoria[c] > 0).map((c) => (
                  <TabsTrigger key={c} value={c}>
                    {TEXTO_CATEGORIA[c]} ({r.porCategoria[c]})
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <h2 className="mb-2 hidden font-semibold print:block">
              Detalle{filtro !== "todas" && `: ${TEXTO_CATEGORIA[filtro]}`}
            </h2>
            <table className="w-full min-w-[760px] text-sm print:min-w-0 print:text-xs">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="w-36 py-2 pr-2">Fecha</th>
                  <th className="px-2 py-2">Equipo</th>
                  <th className="px-2 py-2">Movimiento</th>
                  <th className="py-2 pl-2">Registrado por</th>
                </tr>
              </thead>
              <tbody>
                {detalle.map((e) => (
                  <tr key={e.id} className="break-inside-avoid border-b align-top last:border-0">
                    <td className="py-2 pr-2 tabular-nums">{formatFechaHora(e.creado_at)}</td>
                    <td className="px-2 py-2">
                      <Link
                        to="/equipo/$id"
                        params={{ id: e.activo_id }}
                        className="font-mono text-xs text-primary hover:underline"
                      >
                        {e.activo_id}
                      </Link>{" "}
                      <span className="text-muted-foreground">{equipo(e)}</span>
                    </td>
                    <td className="px-2 py-2">
                      <span className="mr-1 rounded bg-muted px-1.5 py-0.5 text-xs">
                        {TEXTO_CATEGORIA[clasificar(e)]}
                      </span>
                      {tituloEvento(e)}
                    </td>
                    <td className="py-2 pl-2 text-xs text-muted-foreground">
                      {e.usuario_email || "—"}
                    </td>
                  </tr>
                ))}
                {detalle.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground">
                      Sin movimientos en {nombreMes(mes)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Fuente: historial del inventario. Solo se registran cambios de estado, usuario, área,
            responsable, ubicación y empresa, además de altas y bajas.
          </p>
        </>
      )}
    </>
  );
}

function comparar(ahora: number, antes: number, previo: string) {
  const d = ahora - antes;
  const mes = nombreMes(previo, false);
  if (d === 0) return `igual que ${mes}`;
  return `${d > 0 ? "+" : ""}${d} vs ${mes}`;
}
