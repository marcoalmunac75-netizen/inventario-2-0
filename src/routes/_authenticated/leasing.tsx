import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Download, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { contratoVacio, LeasingDialog } from "@/components/LeasingDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsAdmin } from "@/lib/auth";
import { diasHasta, hoyISO } from "@/lib/garantia";
import { formatFecha } from "@/lib/inventory";
import {
  buscarContratos,
  calendarioCuotas,
  costoMensual,
  cuotaPesos,
  descargarArchivo,
  DIAS_AVISO_LEASING,
  enCurso,
  estadoCuotas,
  estadoLeasing,
  exportarLeasing,
  faltanTablas,
  formatMonto,
  formatPeso,
  formatValorUf,
  TEXTO_ESTADO,
  textoCuotas,
  useEliminarLeasing,
  useLeasing,
  type Contrato,
  type EstadoLeasing,
} from "@/lib/leasing";

export const Route = createFileRoute("/_authenticated/leasing")({
  head: () => ({
    meta: [
      { title: "Leasing Activos · Inventario TI" },
      {
        name: "description",
        content: "Contratos de leasing, equipos asociados, vencimientos y costo mensual.",
      },
    ],
  }),
  component: Leasing,
});

type Filtro = "todos" | EstadoLeasing;

const TONO: Record<EstadoLeasing, string> = {
  "por-iniciar": "text-muted-foreground",
  vigente: "text-success",
  "por-vencer": "text-warning",
  vencido: "text-destructive",
};

function Leasing() {
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const { data, error, isPending } = useLeasing();
  const eliminar = useEliminarLeasing();
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [q, setQ] = useState("");
  const [abiertos, setAbiertos] = useState<Set<number>>(new Set());
  const [editar, setEditar] = useState<Contrato | null>(null);
  const [borrar, setBorrar] = useState<Contrato | null>(null);
  const hoy = hoyISO();

  const list = useMemo(() => data ?? [], [data]);
  const cuenta = (e: EstadoLeasing) => list.filter((c) => estadoLeasing(c, hoy) === e).length;
  const curso = list.filter((c) => enCurso(c, hoy));
  const costos = costoMensual(list, hoy);
  const porVencer = cuenta("por-vencer");
  const filas = useMemo(
    () =>
      buscarContratos(list, q).filter(
        (c) => filtro === "todos" || estadoLeasing(c, hoy) === filtro,
      ),
    [list, q, filtro, hoy],
  );
  const proveedores = useMemo(() => [...new Set(list.map((c) => c.proveedor))].sort(), [list]);

  const alternar = (id: number) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  if (error)
    return (
      <>
        <PageTitle title="Leasing Activos" subtitle="Contratos y equipos en leasing" />
        <div className="panel" role="alert">
          <p className="font-medium">
            {faltanTablas(error)
              ? "Falta crear las tablas de leasing en la base de datos."
              : "No se pudieron cargar los contratos."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {faltanTablas(error)
              ? "Ejecuta el archivo Leasing-tablas-v3.sql en el editor SQL de Lovable y recarga esta página."
              : "Revisa tu conexión y recarga la página."}
          </p>
        </div>
      </>
    );

  return (
    <>
      <PageTitle
        title="Leasing Activos"
        subtitle={
          isPending
            ? "Cargando…"
            : `${list.length} contratos · aviso desde ${DIAS_AVISO_LEASING} días antes del término`
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!filas.length}
              onClick={() =>
                exportarLeasing(filas).catch(() => toast.error("No se pudo crear el Excel"))
              }
            >
              <Download className="h-4 w-4" /> Exportar a Excel
            </Button>
            {isAdmin && (
              <Button onClick={() => setEditar(contratoVacio())}>
                <Plus className="h-4 w-4" /> Nuevo contrato
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Contratos en curso"
          value={curso.length}
          hint={`Vencidos: ${cuenta("vencido")} · Por iniciar: ${cuenta("por-iniciar")}`}
        />
        <StatCard
          label="Equipos en leasing"
          value={curso.reduce((n, c) => n + c.equipos.length, 0)}
          hint="De los contratos en curso"
        />
        <StatCard
          label="Por vencer"
          value={porVencer}
          hint={`En los próximos ${DIAS_AVISO_LEASING} días`}
          tone={porVencer ? "warning" : "default"}
        />
        <div className="panel">
          <div className="text-sm text-muted-foreground">Costo mensual</div>
          <div className="mt-1 space-y-0.5 text-xl font-bold tabular-nums">
            {costos.length ? (
              costos.map((c) => <div key={c.moneda}>{formatMonto(c.total, c.moneda)}</div>)
            ) : (
              <div>$0</div>
            )}
          </div>
          <div className="mt-2 text-xs">
            {curso.some((c) => c.moneda === "UF" && !c.valor_uf)
              ? "Hay contratos en UF sin valor fijo"
              : costos.length > 1
                ? "Contratos en curso, por moneda"
                : "Contratos en curso"}
          </div>
        </div>
      </div>

      <div className="panel mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="todos">Todos ({list.length})</TabsTrigger>
              <TabsTrigger value="por-vencer">Por vencer ({porVencer})</TabsTrigger>
              <TabsTrigger value="vigente">Vigentes ({cuenta("vigente")})</TabsTrigger>
              <TabsTrigger value="vencido">Vencidos ({cuenta("vencido")})</TabsTrigger>
              {cuenta("por-iniciar") > 0 && (
                <TabsTrigger value="por-iniciar">Por iniciar ({cuenta("por-iniciar")})</TabsTrigger>
              )}
            </TabsList>
          </Tabs>
          <Input
            className="max-w-xs"
            aria-label="Buscar en leasing"
            placeholder="Buscar proveedor, serie, usuario…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-medium">Contrato</th>
                <th className="px-2 py-2 font-medium">Vigencia</th>
                <th className="px-2 py-2 font-medium">Estado</th>
                <th className="px-2 py-2 font-medium">Al término</th>
                <th className="px-2 py-2 text-right font-medium">Cuota mensual</th>
                {isAdmin && (
                  <th className="px-2 py-2">
                    <span className="sr-only">Acciones</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {filas.map((c) => {
                const id = c.id!;
                const e = estadoLeasing(c, hoy);
                const d = diasHasta(c.termino, hoy);
                const plan = estadoCuotas(c, hoy);
                const abierto = abiertos.has(id);
                return (
                  <Fragment key={id}>
                    <tr>
                      <td className="px-2 py-2.5">
                        <div className="font-medium">
                          {c.proveedor}
                          {c.numero && (
                            <span className="font-normal text-muted-foreground"> · {c.numero}</span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">{c.empresa}</div>
                        <button
                          type="button"
                          aria-expanded={abierto}
                          onClick={() => alternar(id)}
                          className="mt-1 flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          {abierto ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          {c.equipos.length === 1 ? "1 equipo" : `${c.equipos.length} equipos`}
                          {c.archivos.length > 0 && (
                            <span
                              className="ml-1.5 flex items-center gap-0.5"
                              title="Archivos adjuntos"
                            >
                              <Paperclip className="h-3 w-3" /> {c.archivos.length}
                              <span className="sr-only"> archivos adjuntos</span>
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 tabular-nums">
                        {formatFecha(c.inicio)}
                        <div>{formatFecha(c.termino)}</div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5">
                        <div className={`font-medium ${TONO[e]}`}>{TEXTO_ESTADO[e]}</div>
                        <div className="text-xs text-muted-foreground">
                          {d < 0
                            ? `venció hace ${-d} días`
                            : d === 0
                              ? "vence hoy"
                              : `quedan ${d} días`}
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className={
                            e === "por-vencer" && c.opcion === "POR DEFINIR"
                              ? "font-medium text-warning"
                              : ""
                          }
                        >
                          {c.opcion.charAt(0) + c.opcion.slice(1).toLowerCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right font-medium tabular-nums">
                        {c.moneda === "UF" && c.valor_uf ? (
                          <>
                            {formatMonto(cuotaPesos(c)!, "CLP")}
                            <div className="text-xs font-normal text-muted-foreground">
                              {formatMonto(c.cuota, "UF")} · UF fija {formatValorUf(c.valor_uf)}
                            </div>
                          </>
                        ) : (
                          formatMonto(c.cuota, c.moneda)
                        )}
                        {plan && (
                          <div className="text-xs font-medium text-primary">
                            {textoCuotas(plan)}
                          </div>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="whitespace-nowrap px-2 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Editar contrato"
                            aria-label={`Editar contrato ${c.proveedor} ${c.numero}`}
                            onClick={() => setEditar(c)}
                          >
                            <Pencil className="h-4 w-4 text-primary" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Eliminar contrato"
                            aria-label={`Eliminar contrato ${c.proveedor} ${c.numero}`}
                            onClick={() => setBorrar(c)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </td>
                      )}
                    </tr>
                    {abierto && (
                      <tr>
                        <td colSpan={isAdmin ? 6 : 5} className="bg-muted/40 px-4 py-3">
                          {c.observaciones && <p className="mb-2 text-xs">{c.observaciones}</p>}
                          {plan && (
                            <div className="mb-3">
                              <p className="mb-1.5 text-xs font-medium">
                                Cuotas · del {formatFecha(plan.primera)} al{" "}
                                {formatFecha(plan.ultima)}
                                {plan.terminado
                                  ? ""
                                  : ` · ${plan.actual ? "por venir" : "total"}: ${plan.total - plan.actual}`}
                              </p>
                              <ol className="grid grid-cols-2 gap-1 text-xs sm:grid-cols-4 lg:grid-cols-6">
                                {calendarioCuotas(plan).map((q) => {
                                  const esActual = !plan.terminado && q.n === plan.actual;
                                  return (
                                    <li
                                      key={q.n}
                                      aria-current={esActual ? "step" : undefined}
                                      className={`flex justify-between gap-2 rounded border px-2 py-1 tabular-nums ${
                                        esActual
                                          ? "border-primary bg-primary font-medium text-primary-foreground"
                                          : q.n <= plan.actual
                                            ? "bg-muted text-muted-foreground"
                                            : "bg-card"
                                      }`}
                                    >
                                      <span>Cuota {q.n}</span>
                                      <span>{formatFecha(q.fecha)}</span>
                                    </li>
                                  );
                                })}
                              </ol>
                            </div>
                          )}
                          {c.archivos.length > 0 && (
                            <ul className="mb-3 flex flex-wrap gap-2">
                              {c.archivos.map((a) => (
                                <li key={a.id}>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-auto max-w-full whitespace-normal py-1.5 text-left text-xs"
                                    onClick={() =>
                                      descargarArchivo(a).catch(() =>
                                        toast.error(`No se pudo descargar "${a.nombre}"`),
                                      )
                                    }
                                  >
                                    <Download className="h-3.5 w-3.5 shrink-0" />{" "}
                                    <span className="break-all">{a.nombre}</span>
                                    <span className="shrink-0 text-muted-foreground">
                                      {formatPeso(a.tamano)}
                                    </span>
                                  </Button>
                                </li>
                              ))}
                            </ul>
                          )}
                          {c.equipos.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              Este contrato no tiene equipos registrados.
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {c.equipos.map((eq, i) => (
                                <li key={i} className="flex flex-wrap gap-x-3 text-xs">
                                  <span className="font-medium">
                                    {eq.tipo} {eq.marca} {eq.modelo}
                                  </span>
                                  <span className="font-mono text-muted-foreground">
                                    {eq.serie || "sin serie"}
                                  </span>
                                  <span>
                                    {[eq.usuario || "Sin usuario", eq.area, eq.ubicacion]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!isPending && filas.length === 0 && (
                <tr>
                  <td
                    colSpan={isAdmin ? 6 : 5}
                    className="px-2 py-8 text-center text-muted-foreground"
                  >
                    {list.length
                      ? "Ningún contrato coincide con la búsqueda."
                      : isAdmin
                        ? 'Aún no hay contratos. Usa "Nuevo contrato" para registrar el primero.'
                        : "Aún no hay contratos de leasing."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LeasingDialog contrato={editar} proveedores={proveedores} onClose={() => setEditar(null)} />
      <AlertDialog open={!!borrar} onOpenChange={(o) => !o && setBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este contrato?</AlertDialogTitle>
            <AlertDialogDescription>
              {borrar &&
                `Se eliminará ${borrar.proveedor} ${borrar.numero} con sus equipos (${borrar.equipos.length}) y archivos (${borrar.archivos.length}). No se puede deshacer. El inventario no cambia.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                borrar &&
                eliminar.mutate(borrar, {
                  onSuccess: () => toast.success("Contrato eliminado"),
                  onError: (e) => toast.error(`No se pudo eliminar: ${e.message}`),
                })
              }
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
