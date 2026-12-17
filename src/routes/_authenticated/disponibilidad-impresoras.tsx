import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Download, FileDown, Printer } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  calcular,
  motivos,
  TEXTO_ALERTA,
  UMBRAL,
  useConteos,
  useProblemas,
  type Disponibilidad,
} from "@/lib/disponibilidad";
import { formatFechaHora } from "@/lib/eventos";
import { descargarCsv } from "@/lib/exportar";
import { activoDe, faltaActivar, useUltimasLecturas } from "@/lib/impresoras-vivo";
import { useInventory, type Activo } from "@/lib/inventory";
import { mesActual, mesAnterior, mesSiguiente, nombreMes, rangoMes } from "@/lib/movimientos";

export const Route = createFileRoute("/_authenticated/disponibilidad-impresoras")({
  head: () => ({
    meta: [
      { title: "Disponibilidad de impresoras · Inventario TI" },
      {
        name: "description",
        content: "Horas caídas, atascos y alertas de cada impresora en el mes.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { mes?: string } =>
    typeof s["mes"] === "string" && /^\d{4}-\d{2}$/.test(s["mes"]) ? { mes: s["mes"] } : {},
  component: DisponibilidadImpresoras,
});

const coma = (n: number) => String(n).replace(".", ",");
const horas = (min: number) =>
  min < 60 ? `${min} min` : `${coma(Math.round((min / 60) * 10) / 10)} h`;

interface Fila extends Disponibilidad {
  activo: Activo | null;
  ubicacion: string;
}

function DisponibilidadImpresoras() {
  const list = useInventory();
  const navigate = useNavigate();
  const { mes: mesUrl } = Route.useSearch();
  const mes = mesUrl ?? mesActual();
  const { desde, hasta } = rangoMes(mes);
  const lecturas = useUltimasLecturas();
  const problemas = useProblemas(desde, hasta);

  // Impresoras: las que reportaron en la última semana y las que tuvieron problemas en el mes.
  const nombres = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of problemas.data ?? []) m.set(p.ip, p.nombre || p.ip);
    for (const l of lecturas.data ?? []) m.set(l.ip, l.nombre || l.ip);
    return m;
  }, [problemas.data, lecturas.data]);
  const ips = useMemo(() => [...nombres.keys()].sort(), [nombres]);
  const conteos = useConteos(ips, desde, hasta);

  const filas = useMemo<Fila[]>(() => {
    if (!conteos.data) return [];
    const ultima = new Map((lecturas.data ?? []).map((l) => [l.ip, l]));
    return ips
      .map((ip) => {
        const d = calcular(
          ip,
          nombres.get(ip) ?? ip,
          conteos.data.get(ip) ?? 0,
          problemas.data ?? [],
        );
        const l = ultima.get(ip);
        const activo = l
          ? activoDe(l, list)
          : (list.find((a) => a.ip.trim() === ip && /IMPRESORA/i.test(a.tipo)) ?? null);
        return { ...d, activo, ubicacion: activo?.ubicacion || "Sin asociar al inventario" };
      })
      .filter((f) => f.lecturas > 0)
      .sort(
        (a, b) =>
          Number(b.revisar) - Number(a.revisar) ||
          (a.disponibilidad ?? 100) - (b.disponibilidad ?? 100),
      );
  }, [conteos.data, ips, nombres, problemas.data, lecturas.data, list]);

  const conDatos = filas.filter((f) => f.disponibilidad !== null);
  const promedio = conDatos.length
    ? Math.round((conDatos.reduce((s, f) => s + f.disponibilidad!, 0) / conDatos.length) * 10) / 10
    : null;
  const totalHoras = Math.round(filas.reduce((s, f) => s + f.horasCaida, 0) * 10) / 10;
  const totalAtascos = filas.reduce((s, f) => s + f.incidentes.atasco, 0);
  const aRevisar = filas.filter((f) => f.revisar);
  const caidasLargas = filas
    .flatMap((f) => f.caidas.filter((c) => c.minutos >= 60).map((c) => ({ f, c })))
    .sort((a, b) => b.c.minutos - a.c.minutos)
    .slice(0, 20);
  const cargando =
    problemas.isLoading || lecturas.isLoading || (ips.length > 0 && conteos.isLoading);
  const error = problemas.error ?? conteos.error ?? lecturas.error;

  const irA = (m: string) => navigate({ to: "/disponibilidad-impresoras", search: { mes: m } });
  const pdf = () => {
    const anterior = document.title;
    document.title = `Disponibilidad impresoras ${nombreMes(mes)}`;
    window.print();
    document.title = anterior;
  };
  const csv = () =>
    descargarCsv(
      `disponibilidad-impresoras-${mes}.csv`,
      [
        "Impresora",
        "IP",
        "ID inventario",
        "Ubicación",
        "Disponibilidad %",
        "Horas caída",
        "Caídas",
        "Atascos",
        "Sin papel",
        "Tóner",
        "Puerta abierta",
        "Servicio técnico",
        "Otras alertas",
        "Pedir revisión",
        "Motivo",
      ],
      filas.map((f) => [
        f.nombre,
        f.ip,
        f.activo?.id ?? "",
        f.ubicacion,
        f.disponibilidad === null ? "" : coma(f.disponibilidad),
        coma(f.horasCaida),
        f.caidas.length,
        f.incidentes.atasco,
        f.incidentes.papel,
        f.incidentes.toner,
        f.incidentes.puerta,
        f.incidentes.servicio,
        f.incidentes.otro,
        f.revisar ? "Sí" : "No",
        motivos(f).join(", "),
      ]),
    );

  return (
    <>
      <PageTitle
        title="Disponibilidad de impresoras"
        subtitle={`Caídas, atascos y alertas de ${nombreMes(mes)}, según el agente de impresoras`}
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
        <Button
          variant="outline"
          size="icon"
          onClick={() => irA(mesAnterior(mes))}
          aria-label="Mes anterior"
        >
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

      {cargando ? (
        <div className="panel text-center text-muted-foreground">Calculando disponibilidad…</div>
      ) : error ? (
        <div className="panel mx-auto max-w-2xl text-center">
          {faltaActivar(error)
            ? "Falta activar el monitoreo de impresoras en la base de datos (Gestión > Impresoras > En vivo)."
            : "No se pudieron leer las lecturas de las impresoras."}
        </div>
      ) : filas.length === 0 ? (
        <div className="panel mx-auto max-w-2xl text-center">
          <Printer className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">
            Sin lecturas de impresoras en {nombreMes(mes)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Este reporte usa las lecturas del agente. Revisa en{" "}
            <Link to="/impresoras" className="text-primary underline">
              Gestión &gt; Impresoras &gt; En vivo
            </Link>{" "}
            que esté enviando datos.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4">
            <StatCard
              label="Disponibilidad promedio"
              value={promedio === null ? "—" : `${coma(promedio)}%`}
              hint={`${filas.length} impresoras monitoreadas`}
              tone={promedio !== null && promedio < UMBRAL.disponibilidad ? "warning" : "success"}
            />
            <StatCard
              label="Horas caídas"
              value={coma(totalHoras)}
              hint="Suma de todas las impresoras"
              tone={totalHoras ? "destructive" : "default"}
            />
            <StatCard
              label="Atascos"
              value={totalAtascos}
              hint="Incidentes de atasco de papel"
              tone={totalAtascos ? "warning" : "default"}
            />
            <StatCard
              label="Pedir revisión"
              value={aRevisar.length}
              hint={
                aRevisar.length
                  ? "Impresoras con argumentos para Tecnosop"
                  : "Ninguna sobre los umbrales"
              }
              tone={aRevisar.length ? "destructive" : "success"}
            />
          </div>

          {aRevisar.length > 0 && (
            <div className="panel mb-4 break-inside-avoid border-destructive/40">
              <h2 className="mb-2 font-semibold">
                Para solicitar mantención o recambio a Tecnosop
              </h2>
              <ul className="space-y-1 text-sm">
                {aRevisar.map((f) => (
                  <li key={f.ip}>
                    <b>{f.nombre}</b> ({f.ip}
                    {f.activo && ` · ${f.activo.id}`}
                    {f.activo?.serie && ` · S/N ${f.activo.serie}`}): {motivos(f).join(", ")}.
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="panel mb-4 overflow-x-auto">
            <h2 className="mb-3 font-semibold">Por impresora</h2>
            <table className="w-full min-w-[900px] text-sm print:min-w-0 print:text-xs">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-2">Impresora</th>
                  <th className="w-40 px-2 py-2">Disponibilidad</th>
                  <th className="px-2 py-2 text-right">Horas caída</th>
                  <th className="px-2 py-2 text-right">Caídas</th>
                  <th className="px-2 py-2 text-right">{TEXTO_ALERTA.atasco}</th>
                  <th className="px-2 py-2 text-right">{TEXTO_ALERTA.papel}</th>
                  <th className="px-2 py-2 text-right">{TEXTO_ALERTA.toner}</th>
                  <th className="px-2 py-2 text-right">Puerta</th>
                  <th className="px-2 py-2 text-right">Servicio</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr
                    key={f.ip}
                    className={`break-inside-avoid border-b align-top last:border-0 ${f.revisar ? "bg-destructive/5" : ""}`}
                  >
                    <td className="py-2 pr-2">
                      <div className="font-medium">{f.nombre}</div>
                      <div className="text-xs text-muted-foreground">
                        {f.ip} · {f.ubicacion}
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
                    <td className="px-2 py-2">
                      {f.disponibilidad === null ? (
                        "—"
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full ${f.disponibilidad < UMBRAL.disponibilidad ? "bg-destructive" : "bg-success"} print:[print-color-adjust:exact]`}
                              style={{ width: `${f.disponibilidad}%` }}
                            />
                          </div>
                          <span className="w-12 text-right text-xs tabular-nums">
                            {coma(f.disponibilidad)}%
                          </span>
                        </div>
                      )}
                    </td>
                    <Num n={f.horasCaida} texto={coma(f.horasCaida)} />
                    <Num n={f.caidas.length} alerta={f.caidas.length >= UMBRAL.caidas} />
                    <Num n={f.incidentes.atasco} alerta={f.incidentes.atasco >= UMBRAL.atascos} />
                    <Num n={f.incidentes.papel} />
                    <Num n={f.incidentes.toner} />
                    <Num n={f.incidentes.puerta} />
                    <Num n={f.incidentes.servicio} alerta={f.incidentes.servicio > 0} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {caidasLargas.length > 0 && (
            <div className="panel mb-4 overflow-x-auto break-inside-avoid">
              <h2 className="mb-3 font-semibold">Caídas de 1 hora o más</h2>
              <table className="w-full text-sm print:text-xs">
                <thead className="text-left text-xs uppercase text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-2">Impresora</th>
                    <th className="px-2 py-2">Desde</th>
                    <th className="px-2 py-2">Hasta (última lectura sin respuesta)</th>
                    <th className="py-2 pl-2 text-right">Duración</th>
                  </tr>
                </thead>
                <tbody>
                  {caidasLargas.map(({ f, c }) => (
                    <tr key={`${f.ip}-${c.inicio}`} className="border-b last:border-0">
                      <td className="py-2 pr-2">{f.nombre}</td>
                      <td className="px-2 py-2 tabular-nums">{formatFechaHora(c.inicio)}</td>
                      <td className="px-2 py-2 tabular-nums">{formatFechaHora(c.fin)}</td>
                      <td className="py-2 pl-2 text-right font-semibold tabular-nums">
                        {horas(c.minutos)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            El agente lee cada impresora cada {5} minutos. Disponibilidad = tiempo en que respondió
            ÷ tiempo monitoreado (las horas en que el agente o su PC estuvieron apagados no cuentan
            contra la impresora). Una caída o un incidente son lecturas seguidas con el mismo
            problema: un atasco que dura 20 minutos cuenta una vez. Se sugiere pedir revisión con
            disponibilidad bajo {UMBRAL.disponibilidad}%, {UMBRAL.caidas} caídas o más,{" "}
            {UMBRAL.atascos} atascos o más, o cuando la impresora pide servicio técnico.
          </p>
        </>
      )}
    </>
  );
}

function Num({ n, texto, alerta }: { n: number; texto?: string; alerta?: boolean }) {
  return (
    <td
      className={`px-2 py-2 text-right tabular-nums ${n === 0 ? "text-muted-foreground" : ""} ${alerta ? "font-semibold text-destructive" : ""}`}
    >
      {n === 0 ? "0" : (texto ?? n)}
    </td>
  );
}
