import { createFileRoute, Link } from "@tanstack/react-router";
import { History, ShieldAlert } from "lucide-react";
import { PageTitle, StatCard, pretty } from "@/components/AppHeader";
import { EstadoBadge } from "@/components/EstadoBadge";
import { Button } from "@/components/ui/button";
import { DIAS_AVISO, diasHasta, estadoGarantia, hoyISO, terminoGarantia } from "@/lib/garantia";
import { countBy, distinct, formatFecha, useInventory } from "@/lib/inventory";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "Dashboard · Inventario TI" },
      { name: "description", content: "Resumen del inventario de activos de la Gerencia de Informática." },
      { property: "og:title", content: "Dashboard · Inventario TI" },
      { property: "og:description", content: "Resumen del inventario de activos de la Gerencia de Informática." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const list = useInventory();
  const estados = countBy(list, "estado");
  const tipos = countBy(list, "tipo");
  const tipoKeys = distinct(list, "tipo");
  const max = Math.max(...tipoKeys.map((t) => tipos[t] ?? 0), 1);
  const hoy = hoyISO();
  const porVencer = list
    .filter((a) => estadoGarantia(a.garantia, hoy) === "por-vencer")
    .sort((x, y) => (terminoGarantia(x.garantia) ?? "").localeCompare(terminoGarantia(y.garantia) ?? ""));
  const vencenEsteMes = porVencer.filter((a) => terminoGarantia(a.garantia)!.slice(0, 7) === hoy.slice(0, 7)).length;
  const conFecha = list.some((a) => terminoGarantia(a.garantia));
  const atencion = list.filter((a) => ["DAÑADO", "GESTION CAMBIO DE EQUIPO", "PENDIENTE DE VALIDAR"].includes(a.estado)).slice(0, 8);

  return (
    <>
      <PageTitle
        title="Dashboard"
        subtitle="Inventario de activos tecnológicos 2026"
        action={
          <Button variant="outline" asChild>
            <Link to="/historial">
              <History className="h-4 w-4" />
              Historial de Activos
            </Link>
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total activos" value={list.length} hint="Registrados" />
        <StatCard label="Operativos" value={estados["OPERATIVO"] ?? 0} hint="Estado del activo" tone="success" />
        <StatCard label="Con cambio de equipo" value={estados["GESTION CAMBIO DE EQUIPO"] ?? 0} hint="Estado del activo" tone="warning" />
        <StatCard label="Dañados" value={estados["DAÑADO"] ?? 0} hint="Estado del activo" tone="destructive" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <h2 className="mb-4 font-semibold">Activos por tipo</h2>
          <div className="space-y-3">
            {tipoKeys.map((t) => (
              <div key={t}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{pretty(t)}</span>
                  <span className="font-semibold tabular-nums">{tipos[t] ?? 0}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${((tipos[t] ?? 0) / max) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Requieren atención</h2>
            <Link to="/inventario" className="text-sm text-primary hover:underline">Ver inventario</Link>
          </div>
          <ul className="divide-y">
            {atencion.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{a.tipo} · {a.marca} {a.modelo}</div>
                  <div className="truncate text-xs text-muted-foreground">{a.id} · {a.usuario || "Sin usuario"} · {a.area}</div>
                </div>
                <EstadoBadge estado={a.estado} />
              </li>
            ))}
            {atencion.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nada pendiente</li>}
          </ul>
        </div>
      </div>

      <div className="panel mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 text-warning" /> Garantías por vencer
          </h2>
          <Link to="/garantias" className="text-sm text-primary hover:underline">
            Ver garantías
          </Link>
        </div>
        {!conFecha ? (
          <p className="text-sm text-muted-foreground">
            Aún no hay fechas de término de garantía.{" "}
            <Link to="/garantias" className="text-primary hover:underline">
              Cárgalas desde Excel
            </Link>
            .
          </p>
        ) : porVencer.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ninguna garantía vence en los próximos {DIAS_AVISO} días.</p>
        ) : (
          <>
            <p className="mb-2 text-sm">
              <strong>{porVencer.length}</strong> {porVencer.length === 1 ? "equipo pierde" : "equipos pierden"} la garantía en los próximos{" "}
              {DIAS_AVISO} días{vencenEsteMes > 0 && <>, <strong>{vencenEsteMes}</strong> este mes</>}.
            </p>
            <ul className="divide-y">
              {porVencer.slice(0, 6).map((a) => {
                const f = terminoGarantia(a.garantia)!;
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium">
                        {a.tipo} · {a.marca} {a.modelo}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {a.id} · {a.usuario || "Sin usuario"}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="tabular-nums">{formatFecha(f)}</div>
                      <div className="text-xs text-warning">en {diasHasta(f, hoy)} días</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
