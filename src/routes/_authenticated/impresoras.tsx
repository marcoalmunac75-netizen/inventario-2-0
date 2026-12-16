import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ClipboardPaste, ExternalLink, Printer } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useIsAdmin } from "@/lib/auth";
import { formatFechaHora } from "@/lib/eventos";
import { useCorregirActivos, useInventory, type Activo } from "@/lib/inventory";
import { ImpresorasEnVivo } from "@/components/ImpresorasEnVivo";
import {
  correccionesIp,
  cruzar,
  HORAS_SIN_LECTURA,
  parsearTecnosop,
  TEXTO_ALERTA,
  URL_TECNOSOP,
  type Alerta,
  type FilaMonitor,
  type LecturaTecnosop,
} from "@/lib/tecnosop";

export const Route = createFileRoute("/_authenticated/impresoras")({
  head: () => ({
    meta: [
      { title: "Impresoras · Inventario TI" },
      { name: "description", content: "Monitoreo de las impresoras Ricoh del panel de Tecnosop." },
    ],
  }),
  component: Impresoras,
});

// La lectura pegada se guarda solo en este navegador (no hay tabla en la base de datos para esto).
const CLAVE = "inventario-tecnosop-lectura";
function leerGuardada(): LecturaTecnosop | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as LecturaTecnosop | null;
    return v && Array.isArray(v.impresoras) ? v : null;
  } catch {
    return null;
  }
}
function guardar(l: LecturaTecnosop) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(l));
  } catch {
    /* sin almacenamiento: la lectura dura mientras la página esté abierta */
  }
}

type Filtro = "todas" | "alertas" | "ok";

const TONO: Record<Alerta, string> = {
  "sin-conexion": "bg-destructive/15 text-destructive",
  "sin-lectura": "bg-destructive/15 text-destructive",
  irregular: "bg-warning/15 text-warning",
  "ip-distinta": "bg-muted text-foreground",
  "no-en-inventario": "bg-muted text-foreground",
};

function Impresoras() {
  const list = useInventory();
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const [vista, setVista] = useState<"vivo" | "tecnosop">("vivo");
  return (
    <>
      <PageTitle
        title="Impresoras"
        subtitle="Estado de las impresoras Ricoh en vivo (agente en la red) o según el panel de Tecnosop"
      />
      <Tabs
        value={vista}
        onValueChange={(v) => setVista(v as "vivo" | "tecnosop")}
        className="mb-4"
      >
        <TabsList>
          <TabsTrigger value="vivo">En vivo</TabsTrigger>
          <TabsTrigger value="tecnosop">Tecnosop (pegar)</TabsTrigger>
        </TabsList>
      </Tabs>
      {vista === "vivo" ? (
        <ImpresorasEnVivo inventario={list} isAdmin={isAdmin} />
      ) : (
        <PanelTecnosop list={list} isAdmin={isAdmin} />
      )}
    </>
  );
}

function PanelTecnosop({ list, isAdmin }: { list: Activo[]; isAdmin: boolean }) {
  const corregir = useCorregirActivos();
  const [lectura, setLectura] = useState<LecturaTecnosop | null>(() =>
    typeof window === "undefined" ? null : leerGuardada(),
  );
  const [pegar, setPegar] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("todas");

  const cruce = useMemo(() => (lectura ? cruzar(lectura, list) : null), [lectura, list]);
  const filas = cruce?.filas ?? [];
  const conAlerta = filas.filter((f) =>
    f.alertas.some((a) => a !== "ip-distinta" && a !== "no-en-inventario"),
  );
  const visibles =
    filtro === "alertas"
      ? conAlerta
      : filtro === "ok"
        ? filas.filter((f) => !conAlerta.includes(f))
        : filas;
  const ips = correccionesIp(filas);

  const aplicarIps = () =>
    corregir.mutate(
      { grupos: ips },
      {
        onSuccess: ({ corregidos, fallidos }) =>
          fallidos.length
            ? toast.error(`IP corregida en ${corregidos}; fallaron: ${fallidos.join(", ")}`)
            : toast.success(`IP corregida en ${corregidos} impresoras`),
        onError: () => toast.error("No se pudieron corregir las IP"),
      },
    );

  return (
    <>
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button asChild variant="outline">
          <a href={URL_TECNOSOP} target="_blank" rel="noreferrer">
            <ExternalLink className="h-4 w-4" /> Abrir panel Tecnosop
          </a>
        </Button>
        <Button onClick={() => setPegar(true)}>
          <ClipboardPaste className="h-4 w-4" /> Actualizar desde Tecnosop
        </Button>
      </div>

      {!lectura ? (
        <div className="panel mx-auto max-w-2xl text-center">
          <Printer className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 text-lg font-semibold">Aún no hay una lectura de Tecnosop</h2>
          <Pasos />
          <Button className="mt-4" onClick={() => setPegar(true)}>
            <ClipboardPaste className="h-4 w-4" /> Pegar el panel
          </Button>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            Lectura del panel pegada el <b>{formatFechaHora(lectura.pegadoEn)}</b> · {filas.length}{" "}
            impresoras. Para ver el estado actual, vuelve a copiar el panel y pégalo.
          </p>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="En línea"
              value={filas.filter((f) => !f.alertas.includes("sin-conexion")).length}
              hint={`de ${filas.length} impresoras`}
              tone="success"
            />
            <StatCard
              label="Sin conexión"
              value={filas.filter((f) => f.alertas.includes("sin-conexion")).length}
              hint="Revisar red o encendido"
              tone="destructive"
            />
            <StatCard
              label="Sin lectura reciente"
              value={filas.filter((f) => f.alertas.includes("sin-lectura")).length}
              hint={`Más de ${HORAS_SIN_LECTURA} h sin contador`}
              tone="destructive"
            />
            <StatCard
              label="Lecturas irregulares"
              value={filas.filter((f) => f.alertas.includes("irregular")).length}
              hint="Leídas menos de la mitad de los días"
              tone="warning"
            />
          </div>

          <div className="panel overflow-x-auto">
            <Tabs value={filtro} onValueChange={(v) => setFiltro(v as Filtro)} className="mb-3">
              <TabsList>
                <TabsTrigger value="todas">Todas ({filas.length})</TabsTrigger>
                <TabsTrigger value="alertas">Con alerta ({conAlerta.length})</TabsTrigger>
                <TabsTrigger value="ok">
                  Sin problemas ({filas.length - conAlerta.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <table className="w-full min-w-[860px] text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr className="border-b">
                  <th className="px-2 py-2">Impresora</th>
                  <th className="px-2 py-2">Conexión</th>
                  <th className="px-2 py-2">Último contador</th>
                  <th className="px-2 py-2">Días con lectura</th>
                  <th className="px-2 py-2">Inventario</th>
                  <th className="px-2 py-2">Alertas</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((f) => (
                  <FilaImpresora key={f.t.serie} f={f} />
                ))}
                {visibles.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      Ninguna impresora en este filtro
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {(ips.length > 0 || (cruce?.faltanEnTecnosop.length ?? 0) > 0) && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {ips.length > 0 && (
                <div className="panel">
                  <h3 className="font-semibold">
                    IP distinta entre Tecnosop y el inventario ({ips.length})
                  </h3>
                  <ul className="mt-2 space-y-1 text-sm">
                    {filas
                      .filter((f) => f.alertas.includes("ip-distinta"))
                      .map((f) => (
                        <li key={f.t.serie}>
                          <span className="font-mono text-xs">{f.activo!.id}</span> {f.t.nombre}:
                          inventario <span className="font-mono">{f.activo!.ip}</span> → Tecnosop{" "}
                          <span className="font-mono">{f.t.ip}</span>
                        </li>
                      ))}
                  </ul>
                  {isAdmin && (
                    <Button
                      className="mt-3"
                      size="sm"
                      onClick={aplicarIps}
                      disabled={corregir.isPending}
                    >
                      {corregir.isPending
                        ? "Corrigiendo…"
                        : "Usar la IP de Tecnosop en el inventario"}
                    </Button>
                  )}
                </div>
              )}
              {(cruce?.faltanEnTecnosop.length ?? 0) > 0 && (
                <div className="panel">
                  <h3 className="font-semibold">
                    Ricoh del inventario que no aparecen en Tecnosop (
                    {cruce!.faltanEnTecnosop.length})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Puede ser una serie mal escrita o un equipo sin monitoreo.
                  </p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {cruce!.faltanEnTecnosop.map((a) => (
                      <li key={a.id}>
                        <Link
                          to="/equipo/$id"
                          params={{ id: a.id }}
                          className="font-mono text-xs text-primary hover:underline"
                        >
                          {a.id}
                        </Link>{" "}
                        {a.modelo} · S/N {a.serie || "sin serie"} · {a.area || a.ubicacion}
                        {a.ip && <span className="text-muted-foreground"> · {a.ip}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <PegarDialog
        open={pegar}
        onOpenChange={setPegar}
        onListo={(l) => {
          guardar(l);
          setLectura(l);
          setFiltro("todas");
        }}
      />
    </>
  );
}

function FilaImpresora({ f }: { f: FilaMonitor }) {
  const { t, activo, alertas } = f;
  const enLinea = !alertas.includes("sin-conexion");
  return (
    <tr className="border-b align-top last:border-0">
      <td className="px-2 py-2.5">
        <div className="font-medium">
          #{t.numero} {t.nombre}
        </div>
        <div className="text-xs text-muted-foreground">
          {[t.sede, t.modelo, t.ip, `cód. ${t.codigo}`, `S/N ${t.serie}`]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </td>
      <td className="px-2 py-2.5">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${enLinea ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"}`}
        >
          {t.conexion || "Sin dato"}
        </span>
        {t.revisado && (
          <div className="mt-1 text-xs text-muted-foreground">revisado {t.revisado}</div>
        )}
      </td>
      <td className="whitespace-nowrap px-2 py-2.5 tabular-nums">
        {t.ultimoContador ? formatFechaHora(t.ultimoContador) : "—"}
        {f.horasSinLectura !== null && (
          <div className="text-xs text-muted-foreground">
            {f.horasSinLectura < 1
              ? "menos de 1 h antes"
              : f.horasSinLectura < 48
                ? `${Math.round(f.horasSinLectura)} h antes`
                : `${Math.round(f.horasSinLectura / 24)} días antes`}
          </div>
        )}
      </td>
      <td className="px-2 py-2.5">
        {t.diasConLectura === null ? (
          "—"
        ) : (
          <>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full ${t.diasConLectura < t.diasPeriodo / 2 ? "bg-warning" : "bg-success"}`}
                style={{ width: `${Math.min(100, (t.diasConLectura / t.diasPeriodo) * 100)}%` }}
              />
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {t.diasConLectura}/{t.diasPeriodo} días
            </div>
          </>
        )}
      </td>
      <td className="px-2 py-2.5 text-xs">
        {activo ? (
          <>
            <Link
              to="/equipo/$id"
              params={{ id: activo.id }}
              className="font-mono text-primary hover:underline"
            >
              {activo.id}
            </Link>
            <div className="text-muted-foreground">
              {[activo.area, activo.ubicacion].filter(Boolean).join(" · ")}
            </div>
          </>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="px-2 py-2.5">
        <div className="flex flex-wrap gap-1">
          {alertas.length === 0 && <span className="text-xs text-success">OK</span>}
          {alertas.map((a) => (
            <span key={a} className={`rounded px-1.5 py-0.5 text-xs ${TONO[a]}`}>
              {TEXTO_ALERTA[a]}
            </span>
          ))}
        </div>
      </td>
    </tr>
  );
}

function Pasos() {
  return (
    <ol className="mx-auto mt-3 max-w-md list-decimal space-y-1 pl-5 text-left text-sm text-muted-foreground">
      <li>
        Abre el{" "}
        <a href={URL_TECNOSOP} target="_blank" rel="noreferrer" className="text-primary underline">
          panel de Tecnosop
        </a>{" "}
        e ingresa con el RUT y la clave.
      </li>
      <li>
        En la lista de impresoras presiona <b>Ctrl + A</b> y luego <b>Ctrl + C</b>.
      </li>
      <li>
        Vuelve aquí, presiona <b>Actualizar desde Tecnosop</b> y pega con <b>Ctrl + V</b>.
      </li>
    </ol>
  );
}

function PegarDialog({
  open,
  onOpenChange,
  onListo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onListo: (l: LecturaTecnosop) => void;
}) {
  const [texto, setTexto] = useState("");
  const vista = useMemo(() => (texto.trim() ? parsearTecnosop(texto) : []), [texto]);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) setTexto("");
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Actualizar desde Tecnosop</DialogTitle>
          <DialogDescription>
            Pega aquí todo lo que copiaste del panel de impresoras.
          </DialogDescription>
        </DialogHeader>
        <Pasos />
        <Textarea
          rows={8}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="#1 1 Piso Comercial CBBL&#10;Cabal central · IM 550 · 192.168.1.144 · cód. 3433 · S/N …"
          aria-label="Texto copiado del panel de Tecnosop"
        />
        <p
          className={`text-sm ${texto.trim() && vista.length === 0 ? "text-destructive" : "text-muted-foreground"}`}
        >
          {!texto.trim()
            ? "Esperando el texto…"
            : vista.length === 0
              ? "No se reconoció ninguna impresora. Copia la lista completa del panel (Ctrl + A)."
              : `Se reconocieron ${vista.length} impresoras.`}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={vista.length === 0}
            onClick={() => {
              onListo({ pegadoEn: new Date().toISOString(), impresoras: vista });
              onOpenChange(false);
              setTexto("");
              toast.success(`${vista.length} impresoras actualizadas`);
            }}
          >
            Usar esta lectura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
