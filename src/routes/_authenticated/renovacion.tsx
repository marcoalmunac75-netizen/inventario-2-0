import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { terminoGarantia } from "@/lib/garantia";
import { formatFecha, useInventory } from "@/lib/inventory";
import {
  UMBRAL_PLANIFICAR,
  UMBRAL_URGENTE,
  planRenovacion,
  ramGb,
  versionWindows,
  type Evaluacion,
  type Prioridad,
} from "@/lib/renovacion";

export const Route = createFileRoute("/_authenticated/renovacion")({
  head: () => ({
    meta: [
      { title: "Plan de renovación · Inventario TI" },
      {
        name: "description",
        content:
          "Computadores priorizados para renovar según sistema operativo sin soporte, garantía vencida, RAM y estado.",
      },
    ],
  }),
  component: Renovacion,
});

type Filtro = Prioridad | "todos";
const PRECIO_KEY = "renovacion.precioUnitario";

const ETIQUETA: Record<Prioridad, string> = {
  urgente: "Urgente",
  planificar: "Planificar",
  "al-dia": "Al día",
};
const TONO: Record<Prioridad, string> = {
  urgente: "bg-destructive/10 text-destructive",
  planificar: "bg-warning/15 text-warning",
  "al-dia": "bg-success/10 text-success",
};

const clp = (n: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(n);

function Renovacion() {
  const list = useInventory();
  const plan = useMemo(() => planRenovacion(list), [list]);
  const [filtro, setFiltro] = useState<Filtro>("urgente");
  const [ocultarEnCambio, setOcultarEnCambio] = useState(false);
  const [precio, setPrecio] = useState("");

  // El precio se recuerda en este navegador; si el almacenamiento no está disponible, solo dura la visita.
  useEffect(() => {
    try {
      setPrecio(localStorage.getItem(PRECIO_KEY) ?? "");
    } catch {
      /* sin almacenamiento */
    }
  }, []);
  const cambiarPrecio = (v: string) => {
    const limpio = v.replace(/\D/g, "");
    setPrecio(limpio);
    try {
      localStorage.setItem(PRECIO_KEY, limpio);
    } catch {
      /* sin almacenamiento */
    }
  };

  const cuenta = (p: Prioridad) => plan.filter((e) => e.prioridad === p).length;
  const enCambio = plan.filter((e) => e.enProceso).length;
  const win10 = plan.filter((e) => {
    const w = versionWindows(e.activo.so);
    return w && !w.server && ["7", "8", "8.1", "10"].includes(w.version);
  }).length;
  const poca = plan.filter((e) => (ramGb(e.activo.ram) ?? 99) < 8).length;

  const filas = plan.filter(
    (e) => (filtro === "todos" || e.prioridad === filtro) && !(ocultarEnCambio && e.enProceso),
  );
  const unit = Number(precio) || 0;
  const pendientes = (p: Prioridad) => plan.filter((e) => e.prioridad === p && !e.enProceso).length;

  return (
    <>
      <PageTitle
        title="Plan de renovación"
        subtitle={`${plan.length} computadores evaluados (notebooks, PC y servidores; sin los dados de baja)`}
        action={
          <Button variant="outline" onClick={() => exportar(filas)}>
            <Download className="h-4 w-4" />
            Exportar lista (CSV)
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Urgente"
          value={cuenta("urgente")}
          hint={`${UMBRAL_URGENTE} puntos o más`}
          tone="destructive"
        />
        <StatCard
          label="Planificar"
          value={cuenta("planificar")}
          hint={`${UMBRAL_PLANIFICAR} a ${UMBRAL_URGENTE - 1} puntos`}
          tone="warning"
        />
        <StatCard
          label="Al día"
          value={cuenta("al-dia")}
          hint={`Menos de ${UMBRAL_PLANIFICAR} puntos`}
          tone="success"
        />
        <StatCard
          label="Ya en cambio de equipo"
          value={enCambio}
          hint="Estado GESTION CAMBIO DE EQUIPO"
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,340px)]">
        <div className="panel text-sm">
          <h2 className="mb-2 font-semibold">Riesgos principales</h2>
          <ul className="space-y-1.5">
            <li>
              <b className="tabular-nums">{win10}</b> con Windows 10 o anterior: sin actualizaciones
              de seguridad desde octubre de 2025.
            </li>
            <li>
              <b className="tabular-nums">
                {
                  plan.filter((e) =>
                    e.motivos.some(
                      (m) => m.texto.startsWith("Garantía vencida hace") && m.puntos >= 30,
                    ),
                  ).length
                }
              </b>{" "}
              con la garantía vencida hace 4 años o más.
            </li>
            <li>
              <b className="tabular-nums">{poca}</b> con menos de 8 GB de RAM.
            </li>
            <li>
              <b className="tabular-nums">
                {plan.filter((e) => e.motivos.some((m) => m.texto === "Equipo dañado")).length}
              </b>{" "}
              dañados.
            </li>
          </ul>
          <details className="mt-3 text-xs text-muted-foreground">
            <summary className="cursor-pointer">¿Cómo se calcula la prioridad?</summary>
            <ul className="mt-2 list-disc space-y-0.5 pl-5">
              <li>Windows 10 o anterior (o Windows Server anterior a 2016): 40 puntos.</li>
              <li>Estado DAÑADO: 40 puntos.</li>
              <li>Garantía vencida hace 4 años o más: 30; entre 2 y 4 años: 20; menos de 2: 5.</li>
              <li>Menos de 8 GB de RAM: 25; justo 8 GB: 5.</li>
              <li>
                Urgente desde {UMBRAL_URGENTE} puntos; Planificar desde {UMBRAL_PLANIFICAR}. Si
                falta un dato (SO, RAM, garantía) ese criterio no suma: completa los datos en{" "}
                <Link to="/calidad" className="text-primary underline">
                  Calidad de datos
                </Link>{" "}
                para que la lista sea más exacta.
              </li>
            </ul>
          </details>
        </div>

        <div className="panel text-sm">
          <h2 className="mb-2 font-semibold">Costo estimado</h2>
          <Label htmlFor="precio">Precio por equipo (CLP)</Label>
          <Input
            id="precio"
            inputMode="numeric"
            className="mt-1.5"
            placeholder="Ej. 750000"
            value={precio ? Number(precio).toLocaleString("es-CL") : ""}
            onChange={(e) => cambiarPrecio(e.target.value)}
          />
          {unit > 0 ? (
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1">
              <dt>Urgentes ({pendientes("urgente")})</dt>
              <dd className="text-right font-semibold tabular-nums">
                {clp(pendientes("urgente") * unit)}
              </dd>
              <dt>+ Planificar ({pendientes("planificar")})</dt>
              <dd className="text-right font-semibold tabular-nums">
                {clp((pendientes("urgente") + pendientes("planificar")) * unit)}
              </dd>
            </dl>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              Ingresa un precio promedio para estimar el presupuesto.
            </p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            No incluye los que ya están en cambio de equipo.
          </p>
        </div>
      </div>

      <div className="panel mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
            <TabsList>
              <TabsTrigger value="urgente">Urgente ({cuenta("urgente")})</TabsTrigger>
              <TabsTrigger value="planificar">Planificar ({cuenta("planificar")})</TabsTrigger>
              <TabsTrigger value="al-dia">Al día ({cuenta("al-dia")})</TabsTrigger>
              <TabsTrigger value="todos">Todos</TabsTrigger>
            </TabsList>
          </Tabs>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={ocultarEnCambio}
              onCheckedChange={(v) => setOcultarEnCambio(v === true)}
            />
            Ocultar los que ya están en cambio
          </label>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-medium">Equipo</th>
                <th className="px-2 py-2 font-medium">Usuario</th>
                <th className="px-2 py-2 font-medium">SO · RAM · Garantía</th>
                <th className="px-2 py-2 font-medium">Motivos</th>
                <th className="px-2 py-2 text-right font-medium">Prioridad</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filas.map((e) => {
                const a = e.activo;
                const t = terminoGarantia(a.garantia);
                return (
                  <tr key={a.id} className="align-top">
                    <td className="px-2 py-2.5">
                      <Link
                        to="/historial"
                        search={{ id: a.id }}
                        className="font-mono text-xs text-primary hover:underline"
                      >
                        {a.id}
                      </Link>
                      <div>
                        {a.tipo} · {a.marca} {a.modelo}
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <div>{a.usuario || "—"}</div>
                      <div className="text-xs text-muted-foreground">{a.area}</div>
                    </td>
                    <td className="px-2 py-2.5 text-xs">
                      <div>{a.so || "—"}</div>
                      <div className="text-muted-foreground">
                        {ramGb(a.ram) ? `${ramGb(a.ram)} GB RAM` : "RAM sin dato"} ·{" "}
                        {t ? `garantía ${formatFecha(t)}` : "garantía sin fecha"}
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {e.motivos.map((m) => (
                          <span key={m.texto} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                            {m.texto}
                          </span>
                        ))}
                        {e.enProceso && (
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                            Ya en cambio
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONO[e.prioridad]}`}
                      >
                        {ETIQUETA[e.prioridad]}
                      </span>
                      <div className="mt-1 text-xs tabular-nums text-muted-foreground">
                        {e.puntos} pts
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filas.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-2 py-8 text-center text-muted-foreground">
                    No hay equipos en este grupo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function exportar(filas: Evaluacion[]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const cab = [
    "ID",
    "TIPO",
    "MARCA",
    "MODELO",
    "USUARIO",
    "ÁREA",
    "SISTEMA OPERATIVO",
    "RAM",
    "TÉRMINO GARANTÍA",
    "ESTADO",
    "PRIORIDAD",
    "PUNTOS",
    "MOTIVOS",
  ];
  const lineas = [
    cab.map(esc).join(";"),
    ...filas.map(({ activo: a, prioridad, puntos, motivos }) =>
      [
        a.id,
        a.tipo,
        a.marca,
        a.modelo,
        a.usuario,
        a.area,
        a.so,
        a.ram,
        terminoGarantia(a.garantia) ? formatFecha(a.garantia) : a.garantia,
        a.estado,
        ETIQUETA[prioridad],
        puntos,
        motivos.map((m) => m.texto).join(" | "),
      ]
        .map(esc)
        .join(";"),
    ),
  ];
  const url = URL.createObjectURL(
    new Blob(["﻿" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  const el = document.createElement("a");
  el.href = url;
  el.download = `plan-renovacion-${new Date().toISOString().slice(0, 10)}.csv`;
  el.click();
  URL.revokeObjectURL(url);
}
