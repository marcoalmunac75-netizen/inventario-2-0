import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Download,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { EstadoBadge } from "@/components/EstadoBadge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIsAdmin } from "@/lib/auth";
import {
  DIAS_AVISO,
  diasHasta,
  estadoGarantia,
  hoyISO,
  proponerGarantias,
  terminoGarantia,
  type EstadoGarantia,
  type PropuestaGarantia,
} from "@/lib/garantia";
import { formatFecha, useActualizarGarantias, useInventory, type Activo } from "@/lib/inventory";
import { leerArchivo } from "@/lib/leer-excel";

export const Route = createFileRoute("/_authenticated/garantias")({
  head: () => ({
    meta: [
      { title: "Garantías · Inventario TI" },
      {
        name: "description",
        content:
          "Equipos con garantía vencida o por vencer, y carga de fechas de término desde Excel.",
      },
    ],
  }),
  component: Garantias,
});

type Filtro = "por-vencer" | "vencida" | "vigente";

function Garantias() {
  const list = useInventory();
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const [filtro, setFiltro] = useState<Filtro>("por-vencer");
  const hoy = hoyISO();

  const grupos = useMemo(() => {
    const g: Record<EstadoGarantia, Activo[]> = {
      "por-vencer": [],
      vencida: [],
      vigente: [],
      "sin-fecha": [],
    };
    for (const a of list) g[estadoGarantia(a.garantia, hoy)].push(a);
    const porFecha = (x: Activo, y: Activo) =>
      (terminoGarantia(x.garantia) ?? "").localeCompare(terminoGarantia(y.garantia) ?? "");
    g["por-vencer"].sort(porFecha);
    g.vigente.sort(porFecha);
    g.vencida.sort((x, y) => porFecha(y, x));
    return g;
  }, [list, hoy]);

  const filas = grupos[filtro];

  return (
    <>
      <PageTitle title="Garantías" subtitle={`Aviso desde ${DIAS_AVISO} días antes del término`} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Por vencer"
          value={grupos["por-vencer"].length}
          hint={`En los próximos ${DIAS_AVISO} días`}
          tone="warning"
        />
        <StatCard
          label="Vencidas"
          value={grupos.vencida.length}
          hint="Término ya pasó"
          tone="destructive"
        />
        <StatCard
          label="Vigentes"
          value={grupos.vigente.length}
          hint={`Más de ${DIAS_AVISO} días`}
          tone="success"
        />
        <StatCard
          label="Sin fecha"
          value={grupos["sin-fecha"].length}
          hint="Falta el término de garantía"
        />
      </div>

      <div className="panel mt-4">
        <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
          <TabsList>
            <TabsTrigger value="por-vencer">Por vencer ({grupos["por-vencer"].length})</TabsTrigger>
            <TabsTrigger value="vencida">Vencidas ({grupos.vencida.length})</TabsTrigger>
            <TabsTrigger value="vigente">Vigentes ({grupos.vigente.length})</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-medium">Equipo</th>
                <th className="px-2 py-2 font-medium">Usuario</th>
                <th className="px-2 py-2 font-medium">Estado</th>
                <th className="px-2 py-2 text-right font-medium">Término garantía</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filas.map((a) => {
                const f = terminoGarantia(a.garantia)!;
                const d = diasHasta(f, hoy);
                return (
                  <tr key={a.id}>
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
                      <div>{a.usuario || "Sin usuario"}</div>
                      <div className="text-xs text-muted-foreground">{a.area}</div>
                    </td>
                    <td className="px-2 py-2.5">
                      <EstadoBadge estado={a.estado} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right">
                      <div className="font-medium tabular-nums">{formatFecha(f)}</div>
                      <div
                        className={`text-xs ${d < 0 ? "text-destructive" : d <= DIAS_AVISO ? "text-warning" : "text-muted-foreground"}`}
                      >
                        {d < 0 ? `venció hace ${-d} días` : d === 0 ? "vence hoy" : `en ${d} días`}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filas.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-2 py-8 text-center text-muted-foreground">
                    {list.length > 0 && grupos["sin-fecha"].length === list.length
                      ? "Ningún equipo tiene fecha de término todavía. Cárgalas desde Excel."
                      : "No hay equipos en este grupo."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isAdmin && <CargarDesdeExcel activos={list} />}
    </>
  );
}

const MOTIVOS: Record<PropuestaGarantia["motivo"], string> = {
  actualizar: "Se actualizarán",
  igual: "Ya estaban al día",
  "serie-distinta": "N° de serie no coincide (no se tocan)",
  "no-existe": "ID no existe en el sistema",
  "sin-fecha": "Sin fecha en la planilla (no se tocan)",
};

function CargarDesdeExcel({ activos }: { activos: Activo[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [resultado, setResultado] = useState<{
    archivo: string;
    hoja: string;
    propuestas: PropuestaGarantia[];
  } | null>(null);
  const [progreso, setProgreso] = useState(0);
  const guardar = useActualizarGarantias();

  const elegir = async (file: File | undefined) => {
    if (!file) return;
    setLeyendo(true);
    setResultado(null);
    try {
      const r = proponerGarantias(await leerArchivo(file), activos);
      if (!r)
        toast.error('No encontré una hoja con las columnas "ID ACTIVO" y "TÉRMINO DE GARANTÍA".');
      else setResultado({ archivo: file.name, ...r });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo leer el archivo");
    } finally {
      setLeyendo(false);
      if (input.current) input.current.value = "";
    }
  };

  const porMotivo = useMemo(() => {
    const g = {
      actualizar: [],
      igual: [],
      "serie-distinta": [],
      "no-existe": [],
      "sin-fecha": [],
    } as Record<PropuestaGarantia["motivo"], PropuestaGarantia[]>;
    for (const p of resultado?.propuestas ?? []) g[p.motivo].push(p);
    return g;
  }, [resultado]);

  const aplicar = () => {
    const cambios = porMotivo.actualizar.map((p) => ({ id: p.id, garantia: p.fecha! }));
    setProgreso(0);
    guardar.mutate(
      { cambios, onProgreso: setProgreso },
      {
        onSuccess: ({ actualizados, fallidos }) => {
          if (fallidos.length)
            toast.error(
              `${actualizados} actualizados; fallaron ${fallidos.length}: ${fallidos.slice(0, 5).join(", ")}`,
            );
          else toast.success(`${actualizados} fechas de garantía guardadas`);
          setResultado(null);
        },
        onError: () => toast.error("No se pudieron guardar las fechas"),
      },
    );
  };

  return (
    <div className="panel mt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Cargar fechas desde Excel</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Usa la planilla del inventario con la columna <strong>TÉRMINO DE GARANTÍA</strong>. Solo
            se actualiza la garantía de cada equipo, buscándolo por ID y comprobando que el N° de
            serie coincida. El resto de los datos no se toca.
          </p>
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => elegir(e.target.files?.[0])}
        />
        <Button
          variant="outline"
          onClick={() => input.current?.click()}
          disabled={leyendo || guardar.isPending}
        >
          {leyendo ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileSpreadsheet className="h-4 w-4" />
          )}{" "}
          Elegir archivo
        </Button>
      </div>

      {resultado && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            <strong>{resultado.archivo}</strong> · hoja "{resultado.hoja}" ·{" "}
            {resultado.propuestas.length} equipos
          </p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(MOTIVOS) as PropuestaGarantia["motivo"][]).map((m) => (
              <li
                key={m}
                className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
              >
                <span className="flex items-center gap-2">
                  {m === "actualizar" ? (
                    <ShieldCheck className="h-4 w-4 text-success" />
                  ) : m === "serie-distinta" ? (
                    <ShieldAlert className="h-4 w-4 text-warning" />
                  ) : (
                    <ShieldOff className="h-4 w-4 text-muted-foreground" />
                  )}
                  {MOTIVOS[m]}
                </span>
                <span className="font-semibold tabular-nums">{porMotivo[m].length}</span>
              </li>
            ))}
          </ul>

          {porMotivo["serie-distinta"].length > 0 && (
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer font-medium">
                Revisar {porMotivo["serie-distinta"].length} con serie distinta
              </summary>
              <ul className="mt-2 space-y-1">
                {porMotivo["serie-distinta"].map((p) => (
                  <li key={p.id} className="text-xs">
                    <span className="font-mono">{p.id}</span>{" "}
                    {p.descripcion && `· ${p.descripcion}`}
                    <div className="font-mono text-muted-foreground">
                      planilla "{p.serieExcel}" · sistema "{p.serieSistema}"
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {porMotivo["no-existe"].length > 0 && (
            <details className="rounded-lg border p-3 text-sm">
              <summary className="cursor-pointer font-medium">
                Revisar {porMotivo["no-existe"].length} que no existen en el sistema
              </summary>
              <p className="mt-2 text-xs text-muted-foreground">
                Están en la planilla pero no en el inventario. Para agregarlos con su mismo ID y su
                fecha de garantía, usa el botón <b>"Agregar faltantes"</b> en Inventario con esta
                misma planilla.
              </p>
              <div className="mt-2 flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => descargarCsv(porMotivo["no-existe"], "ids-que-no-existen.csv")}
                >
                  <Download className="h-3.5 w-3.5" /> Descargar lista
                </Button>
              </div>
              <ul className="mt-2 max-h-72 divide-y overflow-y-auto">
                {porMotivo["no-existe"].map((p) => (
                  <li key={p.id} className="py-1.5">
                    <span className="font-mono text-xs">{p.id}</span> ·{" "}
                    {p.descripcion || "sin datos"}
                    <div className="text-xs text-muted-foreground">
                      Serie {p.serieExcel || "—"} · garantía{" "}
                      {p.fecha ? formatFecha(p.fecha) : "sin fecha"}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {porMotivo.actualizar.length > 0 && (
            <details
              className="rounded-lg border p-3 text-sm"
              open={porMotivo.actualizar.length <= 15}
            >
              <summary className="cursor-pointer font-medium">
                Ver los {porMotivo.actualizar.length} cambios
              </summary>
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
                {porMotivo.actualizar.map((p) => (
                  <li key={p.id} className="font-mono text-xs">
                    {p.id}: {p.actual || "vacío"} → {formatFecha(p.fecha!)}{" "}
                    <span className="text-muted-foreground">({p.texto})</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={aplicar} disabled={!porMotivo.actualizar.length || guardar.isPending}>
              {guardar.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Guardando {progreso}/
                  {porMotivo.actualizar.length}
                </>
              ) : (
                `Guardar ${porMotivo.actualizar.length} fechas`
              )}
            </Button>
            <Button variant="ghost" onClick={() => setResultado(null)} disabled={guardar.isPending}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Descarga la lista como CSV (separado por ; para que Excel en español lo abra en columnas). */
function descargarCsv(filas: PropuestaGarantia[], nombre: string) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lineas = [
    ["ID ACTIVO", "EQUIPO", "N° DE SERIE", "TÉRMINO DE GARANTÍA (planilla)"].map(esc).join(";"),
    ...filas.map((p) => [p.id, p.descripcion, p.serieExcel, p.texto].map(esc).join(";")),
  ];
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + lineas.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
