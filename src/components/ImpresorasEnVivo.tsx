import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Copy, KeyRound, RefreshCw, Wifi } from "lucide-react";
import { StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatFechaHora } from "@/lib/eventos";
import {
  activoDe,
  alertasDe,
  controlSerie,
  esTonerUtil,
  estadoVivo,
  faltaActivar,
  haceTexto,
  MIN_SIN_DATOS,
  minutosDesde,
  ordenar,
  paginasDe,
  TEXTO_ESTADO,
  TONER_BAJO,
  toners,
  useAgentes,
  useCrearAgente,
  usePaginasDiarias,
  useUltimasLecturas,
  type EstadoVivo,
  type LecturaImpresora,
  type PaginasDia,
} from "@/lib/impresoras-vivo";
import type { Activo } from "@/lib/inventory";

const TONO: Record<EstadoVivo, string> = {
  caida: "bg-destructive/15 text-destructive",
  alerta: "bg-warning/15 text-warning",
  "sin-datos": "bg-muted text-muted-foreground",
  ok: "bg-success/15 text-success",
};

type Filtro = "todas" | "problemas";

/** Reloj que avanza cada 30 s, para que "hace X min" y "sin datos" se mantengan al día. */
function useAhora() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return ahora;
}

/** "Tóner negro" → "Negro", "Black Toner" → "Black"; si queda vacío, "Tóner". */
function colorToner(nombre: string) {
  const c = nombre
    .replace(/\uFFFD/g, "ó")
    .replace(/\s*(t[oó]ner|cartucho|cartridge)\s*/gi, " ")
    .trim();
  return c ? c.charAt(0).toUpperCase() + c.slice(1) : "Tóner";
}

export function ImpresorasEnVivo({
  inventario,
  isAdmin,
}: {
  inventario: Activo[];
  isAdmin: boolean;
}) {
  const ahora = useAhora();
  const q = useUltimasLecturas();
  const activa = q.isSuccess;
  const paginas = usePaginasDiarias(activa && (q.data?.length ?? 0) > 0);
  const [filtro, setFiltro] = useState<Filtro>("todas");

  const filas = useMemo(() => ordenar(q.data ?? [], ahora), [q.data, ahora]);

  if (q.isLoading)
    return <div className="panel text-center text-muted-foreground">Cargando lecturas…</div>;
  if (q.isError && faltaActivar(q.error)) return <FaltaActivar />;
  if (q.isError)
    return (
      <div className="panel text-center text-destructive">
        No se pudieron leer las lecturas de las impresoras.{" "}
        <Button variant="link" onClick={() => q.refetch()}>
          Reintentar
        </Button>
      </div>
    );

  const cuenta = (e: EstadoVivo) => filas.filter((l) => estadoVivo(l, ahora) === e).length;
  const problemas = filas.filter((l) => estadoVivo(l, ahora) !== "ok");
  const visibles = filtro === "problemas" ? problemas : filas;
  const ultima = filas.reduce<string>((m, l) => (l.leido_at > m ? l.leido_at : m), "");

  return (
    <div className="space-y-4">
      {filas.length === 0 ? (
        <SinLecturas />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>
              Última lectura recibida {ultima ? haceTexto(minutosDesde(ultima, ahora)) : "—"} · la
              pantalla se actualiza sola cada minuto
            </span>
            <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>
              <RefreshCw className={`h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} /> Actualizar
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="En línea"
              value={cuenta("ok") + cuenta("alerta")}
              hint={`de ${filas.length} impresoras`}
              tone="success"
            />
            <StatCard
              label="Sin respuesta"
              value={cuenta("caida")}
              hint="Apagada, sin red o detenida"
              tone="destructive"
            />
            <StatCard
              label="Con alerta"
              value={cuenta("alerta")}
              hint={`Atasco, papel, puerta o tóner ≤ ${TONER_BAJO}%`}
              tone="warning"
            />
            <StatCard
              label="Sin datos recientes"
              value={cuenta("sin-datos")}
              hint={`Más de ${MIN_SIN_DATOS} min sin lectura`}
            />
          </div>
          <div className="panel overflow-x-auto">
            <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)} className="mb-3">
              <TabsList>
                <TabsTrigger value="todas">Todas ({filas.length})</TabsTrigger>
                <TabsTrigger value="problemas">Con problemas ({problemas.length})</TabsTrigger>
              </TabsList>
            </Tabs>
            <table className="w-full min-w-[900px] text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="px-2 py-2">Impresora</th>
                  <th className="px-2 py-2">Estado</th>
                  <th className="px-2 py-2">Última lectura</th>
                  <th className="px-2 py-2 text-right">Páginas hoy</th>
                  <th className="px-2 py-2 text-right">Este mes</th>
                  <th className="px-2 py-2">Tóner</th>
                  <th className="px-2 py-2">Alertas</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((l) => (
                  <Fila
                    key={l.ip}
                    l={l}
                    ahora={ahora}
                    inventario={inventario}
                    diarias={paginas.data ?? []}
                  />
                ))}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      Ninguna impresora con problemas
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      {isAdmin && <PanelAgentes />}
    </div>
  );
}

function Fila({
  l,
  ahora,
  inventario,
  diarias,
}: {
  l: LecturaImpresora;
  ahora: Date;
  inventario: Activo[];
  diarias: PaginasDia[];
}) {
  const e = estadoVivo(l, ahora);
  const a = activoDe(l, inventario);
  const p = paginasDe(diarias, l.ip, ahora);
  const alertas = e === "caida" || e === "sin-datos" ? [] : alertasDe(l);
  const ts = toners(l).filter(esTonerUtil);
  const cs = controlSerie(l, inventario);
  return (
    <tr className="border-b align-top last:border-0">
      <td className="px-2 py-2.5">
        <div className="font-medium">{l.nombre || a?.area || l.ip}</div>
        <div className="text-xs text-muted-foreground">
          {[l.ip, l.modelo || a?.modelo, l.serie && `S/N ${l.serie}`, l.mac && `MAC ${l.mac}`]
            .filter(Boolean)
            .join(" · ")}
        </div>
        {a && (
          <Link
            to="/equipo/$id"
            params={{ id: a.id }}
            className="font-mono text-xs text-primary hover:underline"
          >
            {a.id}
          </Link>
        )}
      </td>
      <td className="px-2 py-2.5">
        <span
          className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONO[e]}`}
        >
          {TEXTO_ESTADO[e]}
        </span>
      </td>
      <td className="whitespace-nowrap px-2 py-2.5">
        <div>{haceTexto(minutosDesde(l.leido_at, ahora))}</div>
        <div className="text-xs text-muted-foreground tabular-nums">
          {formatFechaHora(l.leido_at)}
        </div>
      </td>
      <td className="px-2 py-2.5 text-right tabular-nums">{p.hoy.toLocaleString("es-CL")}</td>
      <td className="px-2 py-2.5 text-right tabular-nums">
        {p.mes.toLocaleString("es-CL")}
        {l.contador_total !== null && (
          <div className="text-xs text-muted-foreground">
            total {Number(l.contador_total).toLocaleString("es-CL")}
          </div>
        )}
      </td>
      <td className="px-2 py-2.5">
        <div className="space-y-1">
          {ts.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
          {ts.map((t) => (
            <div key={t.nombre} className="flex items-center gap-2 text-xs" title={t.nombre}>
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full ${t.pct !== null && t.pct <= TONER_BAJO ? "bg-destructive" : "bg-success"}`}
                  style={{ width: `${t.pct ?? 0}%` }}
                />
              </div>
              <span className="w-16 truncate text-muted-foreground">{colorToner(t.nombre)}</span>
              <span className="w-12 text-right tabular-nums">
                {t.pct !== null ? `${t.pct}%` : "con carga"}
              </span>
            </div>
          ))}
        </div>
      </td>
      <td className="px-2 py-2.5">
        <div className="flex flex-wrap gap-1">
          {e === "caida" && (
            <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-xs text-destructive">
              No responde
            </span>
          )}
          {e === "sin-datos" && (
            <span className="text-xs text-muted-foreground">Revisar el agente</span>
          )}
          {alertas.map((x) => (
            <span key={x} className="rounded bg-warning/15 px-1.5 py-0.5 text-xs text-warning">
              {x}
            </span>
          ))}
          {cs?.tipo === "distinta" && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
              Serie distinta: en esta IP el inventario tiene {cs.activo.id} (S/N{" "}
              {cs.activo.serie || "sin serie"})
            </span>
          )}
          {cs?.tipo === "no-registrada" && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
              Serie no registrada en el inventario
            </span>
          )}
          {cs?.tipo === "ip-distinta" && (
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs">
              {cs.activo.id} figura con IP {cs.activo.ip} en el inventario
            </span>
          )}
          {e === "ok" && (!cs || cs.tipo === "ok") && (
            <span className="text-xs text-success">OK</span>
          )}
        </div>
      </td>
    </tr>
  );
}

function FaltaActivar() {
  return (
    <div className="panel mx-auto max-w-2xl">
      <Wifi className="h-8 w-8 text-muted-foreground" />
      <h2 className="mt-2 text-lg font-semibold">Falta activar el monitoreo en vivo</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        La base de datos todavía no tiene las tablas donde el agente guarda las lecturas. Se crean
        una sola vez con el archivo <code>drizzle/migrations/0003_agente_impresoras.sql</code> del
        repositorio:
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
        <li>
          En Lovable, pídele:{" "}
          <i>"Aplica la migración drizzle/migrations/0003_agente_impresoras.sql"</i>.
        </li>
        <li>Recarga esta página: aparecerá el botón para crear la clave del agente.</li>
      </ol>
    </div>
  );
}

function SinLecturas() {
  return (
    <div className="panel mx-auto max-w-2xl">
      <Wifi className="h-8 w-8 text-muted-foreground" />
      <h2 className="mt-2 text-lg font-semibold">Aún no llegan lecturas del agente</h2>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
        <li>Crea la clave del agente (más abajo, solo administradores).</li>
        <li>
          Copia la carpeta <b>Agente impresoras</b> a un PC con Windows que esté siempre encendido
          en la red de la empresa y pega la clave en <code>config.json</code>.
        </li>
        <li>
          Prueba con <b>1 Probar lectura.bat</b> y <b>2 Probar envio.bat</b>, y deja instalado con{" "}
          <b>3 Instalar agente.bat</b> (como administrador).
        </li>
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">
        El detalle está en el archivo LEEME.txt del agente.
      </p>
    </div>
  );
}

function PanelAgentes() {
  const agentes = useAgentes(true);
  const crear = useCrearAgente();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("Central");
  const [clave, setClave] = useState("");
  const ahora = useAhora();
  const activos = (agentes.data ?? []).filter((a) => a.activo);

  const cerrar = (v: boolean) => {
    setAbierto(v);
    if (!v) setClave("");
  };

  return (
    <div className="panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Agentes</h3>
          <p className="text-xs text-muted-foreground">
            Programas instalados en la red que leen las impresoras y envían las lecturas.
          </p>
        </div>
        <Button size="sm" onClick={() => setAbierto(true)}>
          <KeyRound className="h-4 w-4" /> Crear clave del agente
        </Button>
      </div>
      <ul className="mt-3 divide-y text-sm">
        {activos.map((a) => {
          const min = a.ultimo_contacto ? minutosDesde(a.ultimo_contacto, ahora) : null;
          return (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="font-medium">{a.nombre}</span>
              <span
                className={
                  min !== null && min <= MIN_SIN_DATOS ? "text-success" : "text-muted-foreground"
                }
              >
                {min === null ? "Nunca se ha conectado" : `Último envío ${haceTexto(min)}`}
              </span>
            </li>
          );
        })}
        {agentes.isSuccess && activos.length === 0 && (
          <li className="py-2 text-muted-foreground">Todavía no hay agentes.</li>
        )}
      </ul>

      <Dialog open={abierto} onOpenChange={cerrar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clave del agente</DialogTitle>
            <DialogDescription>
              Si ya existe un agente con el mismo nombre, su clave anterior deja de funcionar.
            </DialogDescription>
          </DialogHeader>
          {!clave ? (
            <div className="grid gap-1.5">
              <Label htmlFor="ag-nombre">Nombre del agente (por ejemplo, la sede)</Label>
              <Input id="ag-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm">
                Copia esta clave y pégala en <code>config.json</code> del agente.{" "}
                <b>No se volverá a mostrar.</b>
              </p>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={clave}
                  className="font-mono text-xs"
                  aria-label="Clave del agente"
                />
                <Button
                  variant="outline"
                  onClick={() =>
                    navigator.clipboard.writeText(clave).then(
                      () => toast.success("Clave copiada"),
                      () => toast.error("No se pudo copiar: selecciónala y cópiala a mano"),
                    )
                  }
                >
                  <Copy className="h-4 w-4" /> Copiar
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            {!clave ? (
              <Button
                disabled={crear.isPending || !nombre.trim()}
                onClick={() =>
                  crear.mutate(nombre.trim(), {
                    onSuccess: (c) => setClave(c),
                    onError: (e) =>
                      toast.error(e instanceof Error ? e.message : "No se pudo crear la clave"),
                  })
                }
              >
                {crear.isPending ? "Creando…" : "Crear clave"}
              </Button>
            ) : (
              <Button onClick={() => cerrar(false)}>Listo, ya la copié</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
