import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { FileDown, History, Search } from "lucide-react";
import { PageTitle } from "@/components/AppHeader";
import { ActaLeasing, AsignarEnLeasing, type OrigenLeasing } from "@/components/ActaLeasing";
import { ActualizarRegistros } from "@/components/ActualizarRegistros";
import {
  ActaGuardadaVista,
  ActasGuardadas,
  DocumentoActa,
  GuardarActa,
  ddmmaaaa,
  imprimirActa,
} from "@/components/ActasGuardadas";
import { FirmaEntrega } from "@/components/FirmaEntrega";
import { FirmaPad } from "@/components/FirmaPad";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { formatRut, type DatosDocumento } from "@/lib/actas";
import { useIsAdmin, useProfile } from "@/lib/auth";
import { equipoPorId, idLeasing, PREFIJO_LEASING, useLeasing } from "@/lib/leasing";
import { useInventory, useUpdateEstado, type Activo } from "@/lib/inventory";

export const Route = createFileRoute("/_authenticated/acta")({
  head: () => ({
    meta: [
      { title: "Acta de entrega · Inventario TI" },
      {
        name: "description",
        content:
          "Genera el acta de entrega de un equipo con firma del usuario, lista para guardar como PDF.",
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { id?: string; guardada?: string } => ({
    ...(typeof search["id"] === "string" && search["id"] ? { id: search["id"] } : {}),
    ...(typeof search["guardada"] === "string" && search["guardada"]
      ? { guardada: search["guardada"] }
      : {}),
  }),
  component: Acta,
});

const ACCESORIOS = [
  "Cargador",
  "Mouse",
  "Teclado",
  "Bolso o maletín",
  "Cable de poder",
  "Docking / adaptador",
] as const;
const CONDICIONES = [
  "Nuevo",
  "Usado en buen estado",
  "Reacondicionado",
  "Usado con detalles (ver observaciones)",
] as const;

/** Texto del compromiso. Revísalo con RR.HH. o Legal y ajústalo a las políticas de la empresa. */
const COMPROMISO =
  "Declaro recibir el equipo descrito en este documento, en el estado indicado, para uso exclusivamente laboral. " +
  "Me comprometo a cuidarlo, no instalar software no autorizado, no prestarlo a terceros e informar de inmediato a la " +
  "Gerencia de Informática cualquier falla, daño, pérdida o robo. Devolveré el equipo y sus accesorios cuando me sea " +
  "solicitado o al término de mi relación laboral.";

/** Compromiso para un préstamo temporal. Revísalo con RR.HH. o Legal. */
const compromisoPrestamo = (devolucion: string) =>
  "Declaro recibir en préstamo temporal el equipo descrito en este documento, en el estado indicado, para uso " +
  "exclusivamente laboral. El equipo sigue siendo propiedad de la empresa y está a cargo de la Gerencia de Informática. " +
  "Me comprometo a cuidarlo, no instalar software no autorizado, no prestarlo a terceros e informar de inmediato " +
  "cualquier falla, daño, pérdida o robo. " +
  (devolucion
    ? `Devolveré el equipo y sus accesorios a más tardar el ${devolucion}, o antes si me es solicitado.`
    : "Devolveré el equipo y sus accesorios cuando la Gerencia de Informática lo solicite.");

/** Compromiso para un equipo en leasing. Revísalo con RR.HH. o Legal. */
const COMPROMISO_LEASING = COMPROMISO.replace(
  "Me comprometo a cuidarlo,",
  "Tomo conocimiento de que el equipo está en leasing y no puede venderse, cederse ni modificarse. Me comprometo a cuidarlo,",
);

/** "LLANGAR · Contrato N° 1 · Término 31-12-2030" */
const textoContrato = (o: OrigenLeasing | null) =>
  o
    ? [
        o.contrato.proveedor,
        o.contrato.numero && `Contrato N° ${o.contrato.numero}`,
        `Término ${ddmmaaaa(o.contrato.termino)}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

type TipoEntrega = "asignacion" | "leasing" | "prestamo";

const hoyISO = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
function Acta() {
  const list = useInventory();
  const { id, guardada } = Route.useSearch();
  const navigate = useNavigate({ from: "/acta" });
  const { user } = Route.useRouteContext();
  const profile = useProfile(user.id);
  const isAdmin = useIsAdmin(user.id);
  const activo = useMemo(() => list.find((a) => a.id === id) ?? null, [list, id]);

  return (
    <>
      <div className="print:hidden">
        <PageTitle
          title="Acta de entrega"
          subtitle="Completa los datos, firmen en pantalla y guárdala como PDF"
        />
      </div>
      {guardada ? (
        <ActaGuardadaVista id={guardada} isAdmin={isAdmin} />
      ) : id?.startsWith(PREFIJO_LEASING) ? (
        <ActaLeasing id={id}>
          {(equipo, origen) => (
            <Formulario
              key={equipo.id}
              activo={equipo}
              leasing={origen}
              entregadoPor={profile?.full_name || user.email || ""}
            />
          )}
        </ActaLeasing>
      ) : !activo ? (
        <>
          <ElegirActivo
            list={list}
            buscado={id}
            onElegir={(a) => navigate({ search: { id: a.id } })}
          />
          {isAdmin && (
            <div className="panel mx-auto mt-4 max-w-xl">
              <ActasGuardadas />
            </div>
          )}
        </>
      ) : (
        // key: al cambiar de equipo se limpia el formulario y las firmas.
        <Formulario
          key={activo.id}
          activo={activo}
          entregadoPor={profile?.full_name || user.email || ""}
        />
      )}
    </>
  );
}

function ElegirActivo({
  list,
  buscado,
  onElegir,
}: {
  list: Activo[];
  buscado: string | undefined;
  onElegir: (a: Activo) => void;
}) {
  const [q, setQ] = useState("");
  const resultados = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return list
      .filter((a) =>
        [a.id, a.serie, a.usuario, a.marca, a.modelo].some((v) => v.toLowerCase().includes(s)),
      )
      .slice(0, 12);
  }, [list, q]);

  return (
    <div className="panel mx-auto max-w-xl">
      {buscado && list.length > 0 && (
        <p className="mb-3 text-sm text-destructive">No existe el activo {buscado}.</p>
      )}
      <Label htmlFor="acta-buscar">¿Qué equipo se entrega?</Label>
      <div className="relative mt-1.5">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="acta-buscar"
          className="pl-9"
          placeholder="ID, serie, usuario, modelo…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
      </div>
      <ul className="mt-3 divide-y">
        {resultados.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="w-full px-1 py-2.5 text-left hover:bg-muted/60"
              onClick={() => onElegir(a)}
            >
              <div className="font-mono text-xs">{a.id}</div>
              <div className="text-sm">
                {a.tipo} · {a.marca} {a.modelo}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {a.usuario || "Sin usuario"} · {a.serie || "sin serie"}
              </div>
            </button>
          </li>
        ))}
        {q.trim() && resultados.length === 0 && (
          <li className="py-6 text-center text-sm text-muted-foreground">Sin coincidencias</li>
        )}
      </ul>
    </div>
  );
}

function Formulario({
  activo,
  entregadoPor,
  leasing,
}: {
  activo: Activo;
  entregadoPor: string;
  /** Viene si el equipo es de leasing y no está en el inventario. */
  leasing?: OrigenLeasing;
}) {
  const [recibe, setRecibe] = useState(activo.usuario);
  const [rut, setRut] = useState("");
  const [cargo, setCargo] = useState(activo.area);
  const [entrega, setEntrega] = useState(entregadoPor);
  const [fecha, setFecha] = useState(hoyISO);
  const [condicion, setCondicion] = useState<string>(
    activo.estado === "EQUIPO NUEVO" ? "Nuevo" : "Usado en buen estado",
  );
  const [accesorios, setAccesorios] = useState<string[]>([]);
  const [otros, setOtros] = useState("");
  const [obs, setObs] = useState("");
  const [tipo, setTipo] = useState<TipoEntrega>(
    leasing ? "leasing" : activo.estado === "PRÉSTAMO" ? "prestamo" : "asignacion",
  );
  const [devolucion, setDevolucion] = useState("");
  const [motivo, setMotivo] = useState("");
  const prestamo = tipo === "prestamo";
  const enLeasing = tipo === "leasing";
  // Un equipo del inventario también puede ser de leasing: el contrato se busca por la serie.
  const contratos = useLeasing().data;
  const contratoLeasing =
    leasing ?? (contratos && activo.serie ? equipoPorId(contratos, idLeasing(activo.serie)) : null);
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const updEstado = useUpdateEstado();

  // El perfil puede cargar después que la página.
  useEffect(() => {
    if (entregadoPor) setEntrega((v) => v || entregadoPor);
  }, [entregadoPor]);

  const toggle = (a: string, on: boolean) =>
    setAccesorios((l) => (on ? [...l, a] : l.filter((x) => x !== a)));
  const listaAccesorios = [...accesorios, ...(otros.trim() ? [otros.trim()] : [])];
  const numero = `${prestamo ? "PR-" : ""}${activo.id}-${fecha.replaceAll("-", "")}`;

  const [firmaRecibe, setFirmaRecibe] = useState<string | null>(null);
  const [firmaEntrega, setFirmaEntrega] = useState<string | null>(null);

  const equipo: [string, string][] = (
    [
      [leasing ? "ID leasing" : "ID activo", activo.id],
      ["N° inventario", activo.nInventario],
      ["Tipo", activo.tipo],
      ["Marca", activo.marca],
      ["Modelo", activo.modelo],
      ["N° de serie", activo.serie],
      ["Sistema operativo", activo.so],
      ["RAM", activo.ram],
      ["Disco", activo.disco],
      ["Ubicación", activo.ubicacion],
    ] as [string, string][]
  ).filter(([, v]) => v.trim());

  const documento: DatosDocumento = {
    activoId: activo.id,
    empresa: activo.empresa,
    numero,
    prestamo,
    ...(enLeasing ? { leasing: textoContrato(contratoLeasing) } : {}),
    fecha,
    devolucion: prestamo ? devolucion : "",
    motivo: prestamo ? motivo.trim() : "",
    recibe: recibe.trim(),
    rut: formatRut(rut),
    cargo: cargo.trim(),
    entrega: entrega.trim(),
    equipo,
    condicion,
    accesorios: listaAccesorios,
    observaciones: obs.trim(),
    compromiso: prestamo
      ? compromisoPrestamo(devolucion ? ddmmaaaa(devolucion) : "")
      : enLeasing
        ? COMPROMISO_LEASING
        : COMPROMISO,
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] print:block">
      {/* Panel de datos: no sale en el PDF */}
      <div className="panel h-fit space-y-3 print:hidden">
        <div className="grid gap-1.5">
          <Label>Tipo de entrega</Label>
          <Select value={tipo} onValueChange={(v) => setTipo(v as TipoEntrega)}>
            <SelectTrigger aria-label="Tipo de entrega">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="asignacion">Asignación</SelectItem>
              <SelectItem value="leasing">Leasing</SelectItem>
              <SelectItem value="prestamo">Préstamo (temporal)</SelectItem>
            </SelectContent>
          </Select>
          {enLeasing && !contratoLeasing && (
            <p className="text-xs text-warning">
              La serie de este equipo no está en ningún contrato de Leasing Activos: el acta saldrá
              sin proveedor ni contrato.
            </p>
          )}
        </div>
        {prestamo && (
          <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
            <div className="grid gap-1.5">
              <Label htmlFor="a-devolucion">Fecha de devolución</Label>
              <Input
                id="a-devolucion"
                type="date"
                min={fecha}
                value={devolucion}
                onChange={(e) => setDevolucion(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {devolucion && devolucion < fecha
                  ? "La devolución es anterior a la entrega."
                  : "Si la dejas vacía, el acta dice que se devuelve cuando Informática lo pida."}
              </p>
            </div>
            <Campo
              id="a-motivo"
              label="Motivo del préstamo"
              value={motivo}
              onChange={setMotivo}
              placeholder="Ej. reemplazo mientras se repara su equipo"
            />
            {!leasing && activo.estado !== "PRÉSTAMO" && (
              <div className="text-xs text-muted-foreground">
                En el inventario este equipo figura como <b>{activo.estado || "sin estado"}</b>.
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2 w-full"
                    disabled={updEstado.isPending}
                    onClick={() =>
                      updEstado.mutate(
                        { id: activo.id, estado: "PRÉSTAMO" },
                        {
                          onSuccess: () => toast.success(`${activo.id} quedó en estado PRÉSTAMO`),
                          onError: () => toast.error("No se pudo cambiar el estado"),
                        },
                      )
                    }
                  >
                    Cambiar estado a PRÉSTAMO
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        <Campo id="a-recibe" label="Recibe (nombre completo)" value={recibe} onChange={setRecibe} />
        <Campo id="a-rut" label="RUT" value={rut} onChange={setRut} placeholder="12.345.678-9" />
        <Campo id="a-cargo" label="Cargo o área" value={cargo} onChange={setCargo} />
        <Campo id="a-entrega" label="Entrega (TI)" value={entrega} onChange={setEntrega} />
        <div className="grid gap-1.5">
          <Label htmlFor="a-fecha">Fecha de entrega</Label>
          <Input
            id="a-fecha"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Estado del equipo</Label>
          <Select value={condicion} onValueChange={setCondicion}>
            <SelectTrigger aria-label="Estado del equipo">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CONDICIONES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Accesorios entregados</legend>
          {ACCESORIOS.map((a) => (
            <label key={a} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={accesorios.includes(a)}
                onCheckedChange={(v) => toggle(a, v === true)}
              />
              {a}
            </label>
          ))}
          <Input
            aria-label="Otros accesorios"
            placeholder="Otros (ej. cargador USB-C)"
            value={otros}
            onChange={(e) => setOtros(e.target.value)}
          />
        </fieldset>
        <div className="grid gap-1.5">
          <Label htmlFor="a-obs">Observaciones</Label>
          <Textarea
            id="a-obs"
            rows={3}
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            placeholder="Rayones, detalles, software instalado…"
          />
        </div>
        <Button className="w-full" onClick={() => imprimirActa(documento)}>
          <FileDown className="h-4 w-4" /> Descargar PDF
        </Button>
        <p className="text-xs text-muted-foreground">
          En la ventana que se abre elige <strong>"Guardar como PDF"</strong> como destino. Si no
          firman en pantalla, el acta sale con las líneas en blanco para firmar a mano.
        </p>
        {leasing ? (
          <Link to="/leasing" className="text-xs text-primary underline">
            Volver a Leasing: {leasing.contrato.proveedor} {leasing.contrato.numero}
          </Link>
        ) : (
          <Link
            to="/historial"
            search={{ id: activo.id }}
            className="inline-flex items-center gap-1 text-xs text-primary underline"
          >
            <History className="h-3 w-3" /> Ver historial de {activo.id}
          </Link>
        )}
        {isAdmin && <ActasGuardadas activoId={activo.id} />}
      </div>

      {/* Documento: esto es lo que se imprime */}
      <DocumentoActa
        d={documento}
        firmas={
          <>
            <FirmaPad
              label={prestamo ? "Recibe en préstamo" : "Recibe conforme"}
              nombre={recibe}
              onCambio={setFirmaRecibe}
            />
            <FirmaEntrega
              userId={user.id}
              miNombre={entregadoPor}
              label="Entrega · Gerencia de Informática"
              nombre={entrega}
              onCambio={setFirmaEntrega}
            />
          </>
        }
      >
        {isAdmin && (
          <div className="mt-10 flex flex-wrap justify-center gap-3 print:hidden">
            <GuardarActa datos={documento} firmaRecibe={firmaRecibe} firmaEntrega={firmaEntrega} />
            {leasing ? (
              <AsignarEnLeasing origen={leasing} recibe={recibe} cargo={cargo} />
            ) : (
              <ActualizarRegistros
                activo={activo}
                datos={{ recibe, cargo, fecha, condicion, prestamo }}
              />
            )}
          </div>
        )}
      </DocumentoActa>
    </div>
  );
}

function Campo({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? ""}
      />
    </div>
  );
}
