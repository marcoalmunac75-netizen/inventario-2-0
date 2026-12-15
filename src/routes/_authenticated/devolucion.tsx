import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, FileDown, Loader2, PackageCheck, Search } from "lucide-react";
import { PageTitle } from "@/components/AppHeader";
import { FirmaPad } from "@/components/FirmaPad";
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
import { useIsAdmin, useProfile } from "@/lib/auth";
import { sinDato } from "@/lib/calidad";
import {
  CONDICIONES,
  DESTINO_AREA,
  DESTINO_USUARIO,
  MOTIVOS,
  cambiosDevolucion,
  personasConEquipos,
  type Condicion,
  type ItemDevolucion,
} from "@/lib/devolucion";
import {
  useInventory,
  useInventoryStatus,
  useRegistrarDevolucion,
  type Activo,
} from "@/lib/inventory";

export const Route = createFileRoute("/_authenticated/devolucion")({
  head: () => ({
    meta: [
      { title: "Acta de devolución · Inventario TI" },
      {
        name: "description",
        content:
          "Registra los equipos que devuelve una persona y genera el acta de devolución con firma.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { usuario?: string } =>
    typeof s["usuario"] === "string" && s["usuario"] ? { usuario: s["usuario"] } : {},
  component: Devolucion,
});

const ACCESORIOS = [
  "Cargador",
  "Mouse",
  "Teclado",
  "Bolso o maletín",
  "Cable de poder",
  "Docking / adaptador",
  "Credencial de acceso",
] as const;

const hoyISO = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const ddmmaaaa = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
};
const iniciales = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

function Devolucion() {
  const list = useInventory();
  const { usuario } = Route.useSearch();
  const navigate = useNavigate({ from: "/devolucion" });
  const { user } = Route.useRouteContext();
  const profile = useProfile(user.id);

  return (
    <>
      <div className="print:hidden">
        <PageTitle
          title="Acta de devolución"
          subtitle="Equipos que devuelve una persona: acta con firma y registro en el inventario"
        />
      </div>
      {!usuario ? (
        <ElegirPersona
          list={list}
          onElegir={(nombre) => navigate({ search: { usuario: nombre } })}
        />
      ) : (
        <Formulario
          key={usuario}
          persona={usuario}
          list={list}
          recibe={profile?.full_name || user.email || ""}
          onCambiar={() => navigate({ search: {} })}
        />
      )}
    </>
  );
}

function ElegirPersona({ list, onElegir }: { list: Activo[]; onElegir: (nombre: string) => void }) {
  const [q, setQ] = useState("");
  const personas = useMemo(() => personasConEquipos(list), [list]);
  const filtradas = personas
    .filter((p) => p.nombre.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 40);
  return (
    <div className="panel mx-auto max-w-xl">
      <Label htmlFor="dev-buscar">¿Quién devuelve los equipos?</Label>
      <div className="relative mt-1.5">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="dev-buscar"
          className="pl-9"
          placeholder="Nombre de la persona…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
      </div>
      <ul className="mt-3 max-h-[28rem] divide-y overflow-y-auto">
        {filtradas.map((p) => (
          <li key={p.nombre}>
            <button
              type="button"
              className="flex w-full items-center justify-between px-1 py-2.5 text-left text-sm hover:bg-muted/60"
              onClick={() => onElegir(p.nombre)}
            >
              <span>{p.nombre}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">
                {p.cantidad} {p.cantidad === 1 ? "equipo" : "equipos"}
              </span>
            </button>
          </li>
        ))}
        {filtradas.length === 0 && (
          <li className="py-6 text-center text-sm text-muted-foreground">
            Nadie con ese nombre tiene equipos asignados.
          </li>
        )}
      </ul>
    </div>
  );
}

function Formulario({
  persona,
  list,
  recibe: recibePorDefecto,
  onCambiar,
}: {
  persona: string;
  list: Activo[];
  recibe: string;
  onCambiar: () => void;
}) {
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const { isLoading } = useInventoryStatus();
  const registrar = useRegistrarDevolucion();

  // Se toma una "foto" de los equipos al abrir: el acta no cambia aunque después se registre la devolución.
  const [items, setItems] = useState<ItemDevolucion[] | null>(null);
  useEffect(() => {
    if (items || !list.length) return;
    setItems(
      list
        .filter((a) => a.usuario.trim() === persona.trim() && a.estado !== "BAJA")
        .map((activo) => ({
          activo,
          devuelto: true,
          condicion: "buen-estado" as Condicion,
          observacion: "",
        })),
    );
  }, [list, persona, items]);

  const primero = items?.[0]?.activo;
  const [rut, setRut] = useState("");
  const [cargo, setCargo] = useState("");
  const [motivo, setMotivo] = useState<string>(MOTIVOS[0]);
  const [recibe, setRecibe] = useState(recibePorDefecto);
  const [fecha, setFecha] = useState(hoyISO);
  const [accesorios, setAccesorios] = useState<string[]>([]);
  const [otros, setOtros] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [registrada, setRegistrada] = useState(false);

  useEffect(() => {
    if (primero && !cargo) setCargo(primero.area);
  }, [primero, cargo]);
  useEffect(() => {
    if (recibePorDefecto) setRecibe((v) => v || recibePorDefecto);
  }, [recibePorDefecto]);

  if (!items)
    return (
      <div className="panel text-sm text-muted-foreground">
        {isLoading ? "Cargando…" : "Preparando…"}
      </div>
    );

  const devueltos = items.filter((i) => i.devuelto);
  const pendientes = items.filter((i) => !i.devuelto);
  const cambia = (id: string, p: Partial<ItemDevolucion>) =>
    setItems((l) => l!.map((i) => (i.activo.id === id ? { ...i, ...p } : i)));
  const listaAccesorios = [...accesorios, ...(otros.trim() ? [otros.trim()] : [])];
  const empresa =
    primero?.empresa && !sinDato(primero.empresa) ? primero.empresa : "Gerencia de Informática";
  const numero = `DEV-${fecha.replaceAll("-", "")}-${iniciales(persona)}`;

  const descargar = () => {
    const anterior = document.title;
    document.title = `Acta devolución ${persona} ${fecha}`;
    window.print();
    document.title = anterior;
  };

  const ejecutar = () => {
    registrar.mutate(
      { persona, cambios: cambiosDevolucion(items) },
      {
        onSuccess: ({ registrados, fallidos }) => {
          if (fallidos.length)
            toast.error(
              `${registrados} registrados; fallaron ${fallidos.length}: ${fallidos.join(", ")}`,
            );
          else {
            toast.success(`${registrados} equipos pasaron a ${DESTINO_USUARIO}`);
            setRegistrada(true);
          }
          setConfirmar(false);
        },
        onError: () => toast.error("No se pudo registrar la devolución"),
      },
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] print:block">
      {/* Datos: no salen en el PDF */}
      <div className="h-fit space-y-4 print:hidden">
        <div className="panel space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs text-muted-foreground">Devuelve</div>
              <div className="font-semibold">{persona}</div>
            </div>
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={onCambiar}
            >
              Cambiar persona
            </button>
          </div>
          <Campo id="d-rut" label="RUT" value={rut} onChange={setRut} placeholder="12.345.678-9" />
          <Campo id="d-cargo" label="Cargo o área" value={cargo} onChange={setCargo} />
          <div className="grid gap-1.5">
            <Label>Motivo</Label>
            <Select value={motivo} onValueChange={setMotivo}>
              <SelectTrigger aria-label="Motivo">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MOTIVOS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Campo id="d-recibe" label="Recibe (TI)" value={recibe} onChange={setRecibe} />
          <div className="grid gap-1.5">
            <Label htmlFor="d-fecha">Fecha</Label>
            <Input
              id="d-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>
        </div>

        <div className="panel">
          <h2 className="font-semibold">Equipos asignados ({items.length})</h2>
          {items.length === 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              {persona} no tiene equipos asignados.
            </p>
          )}
          <ul className="mt-2 divide-y">
            {items.map(({ activo: a, devuelto, condicion, observacion }) => (
              <li key={a.id} className="space-y-2 py-3">
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={devuelto}
                    onCheckedChange={(v) => cambia(a.id, { devuelto: v === true })}
                    disabled={registrada}
                  />
                  <span>
                    <span className="font-mono text-xs">{a.id}</span> · {a.tipo} {a.marca}{" "}
                    {a.modelo}
                    <span className="block text-xs text-muted-foreground">
                      {devuelto ? "Devuelto" : "Pendiente de devolución"}
                    </span>
                  </span>
                </label>
                {devuelto && (
                  <div className="grid gap-2 pl-6 sm:grid-cols-2">
                    <Select
                      value={condicion}
                      onValueChange={(v) => cambia(a.id, { condicion: v as Condicion })}
                      disabled={registrada}
                    >
                      <SelectTrigger
                        className="h-8 text-xs"
                        aria-label={`Estado de recepción de ${a.id}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(CONDICIONES) as Condicion[]).map((c) => (
                          <SelectItem key={c} value={c}>
                            {CONDICIONES[c].texto}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      className="h-8 text-xs"
                      placeholder="Observación"
                      aria-label={`Observación de ${a.id}`}
                      value={observacion}
                      onChange={(e) => cambia(a.id, { observacion: e.target.value })}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="panel space-y-2">
          <h2 className="text-sm font-semibold">Accesorios devueltos</h2>
          {ACCESORIOS.map((x) => (
            <label key={x} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={accesorios.includes(x)}
                onCheckedChange={(v) =>
                  setAccesorios((l) => (v === true ? [...l, x] : l.filter((y) => y !== x)))
                }
              />
              {x}
            </label>
          ))}
          <Input
            aria-label="Otros accesorios"
            placeholder="Otros"
            value={otros}
            onChange={(e) => setOtros(e.target.value)}
          />
        </div>

        <div className="panel space-y-2">
          <Button className="w-full" onClick={descargar} disabled={!items.length}>
            <FileDown className="h-4 w-4" /> Descargar PDF
          </Button>
          <p className="text-xs text-muted-foreground">
            En la ventana de impresión elige <strong>"Guardar como PDF"</strong>. Si no firman en
            pantalla, el acta sale con las líneas para firmar a mano.
          </p>
          {isAdmin &&
            (registrada ? (
              <p className="flex items-center gap-2 rounded-lg bg-success/10 p-2 text-sm text-success">
                <CheckCircle2 className="h-4 w-4" /> Devolución registrada en el inventario.
              </p>
            ) : (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => setConfirmar(true)}
                disabled={!devueltos.length}
              >
                <PackageCheck className="h-4 w-4" /> Registrar devolución ({devueltos.length})
              </Button>
            ))}
        </div>
      </div>

      {/* Documento: esto es lo que se imprime */}
      <article className="acta-doc rounded-xl border bg-white p-8 text-[13px] leading-relaxed text-slate-900 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">{empresa}</div>
            <h2 className="text-lg font-bold">ACTA DE DEVOLUCIÓN DE EQUIPOS</h2>
          </div>
          <div className="text-right text-xs">
            <div>
              N° <span className="font-mono">{numero}</span>
            </div>
            <div>Fecha: {ddmmaaaa(fecha)}</div>
          </div>
        </header>

        <section className="mt-4">
          <h3 className="mb-1 font-semibold">1. Datos de quien devuelve</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
            <dt className="text-slate-500">Nombre</dt>
            <dd>{persona}</dd>
            <dt className="text-slate-500">RUT</dt>
            <dd>{rut || "—"}</dd>
            <dt className="text-slate-500">Cargo / área</dt>
            <dd>{cargo || "—"}</dd>
            <dt className="text-slate-500">Motivo</dt>
            <dd>{motivo}</dd>
          </dl>
        </section>

        <section className="mt-4">
          <h3 className="mb-1 font-semibold">2. Equipos devueltos ({devueltos.length})</h3>
          {devueltos.length ? (
            <TablaEquipos filas={devueltos} conEstado />
          ) : (
            <p className="text-slate-500">Ninguno.</p>
          )}
          <p className="mt-2">
            <span className="text-slate-500">Accesorios: </span>
            {listaAccesorios.length ? listaAccesorios.join(", ") : "Ninguno"}
          </p>
        </section>

        {pendientes.length > 0 && (
          <section className="mt-4">
            <h3 className="mb-1 font-semibold">
              3. Equipos pendientes de devolución ({pendientes.length})
            </h3>
            <TablaEquipos filas={pendientes} />
            <p className="mt-1 text-xs text-slate-600">
              {pendientes.length === 1
                ? `Este equipo sigue asignado a ${persona} hasta que se devuelva.`
                : `Estos equipos siguen asignados a ${persona} hasta que se devuelvan.`}
            </p>
          </section>
        )}

        <section className="mt-4">
          <h3 className="mb-1 font-semibold">{pendientes.length ? "4" : "3"}. Declaración</h3>
          <p className="text-justify">
            La Gerencia de Informática recibe de {persona} los equipos y accesorios detallados en la
            sección 2, en el estado indicado para cada uno.
            {pendientes.length === 1 &&
              " Queda pendiente de devolución el equipo de la sección 3, que sigue bajo la responsabilidad de quien lo tiene asignado."}
            {pendientes.length > 1 &&
              ` Quedan pendientes de devolución los ${pendientes.length} equipos de la sección 3, que siguen bajo la responsabilidad de quien los tiene asignados.`}{" "}
            Ambas partes firman en señal de conformidad.
          </p>
        </section>

        <section className="mt-8 grid grid-cols-2 gap-8 break-inside-avoid">
          <FirmaPad label="Entrega conforme" nombre={persona} />
          <FirmaPad label="Recibe · Gerencia de Informática" nombre={recibe} />
        </section>
      </article>

      <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Registrar la devolución de {persona}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  {devueltos.length} equipos pasarán a <b>{DESTINO_USUARIO}</b> (área {DESTINO_AREA}
                  ) con este estado:
                </p>
                <ul className="max-h-48 list-disc space-y-0.5 overflow-y-auto pl-5">
                  {devueltos.map((i) => (
                    <li key={i.activo.id}>
                      {i.activo.id} · {i.activo.marca} {i.activo.modelo} →{" "}
                      {CONDICIONES[i.condicion].estado}
                    </li>
                  ))}
                </ul>
                {pendientes.length > 0 && (
                  <p>
                    {pendientes.length === 1
                      ? "El equipo pendiente sigue"
                      : `Los ${pendientes.length} pendientes siguen`}{" "}
                    asignado
                    {pendientes.length === 1 ? "" : "s"} a {persona}.
                  </p>
                )}
                <p>Queda anotado en el historial de cada equipo y te llega un correo de resumen.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={registrar.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                ejecutar();
              }}
              disabled={registrar.isPending}
            >
              {registrar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Registrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <p className="text-xs text-muted-foreground print:hidden lg:col-start-2">
        ¿Le entregas otro equipo a {persona}? Usa el{" "}
        <Link to="/acta" className="text-primary underline">
          acta de entrega
        </Link>
        .
      </p>
    </div>
  );
}

function TablaEquipos({ filas, conEstado }: { filas: ItemDevolucion[]; conEstado?: boolean }) {
  return (
    <table className="w-full border-collapse text-left text-xs">
      <thead>
        <tr className="border-b border-slate-400 text-slate-500">
          <th className="py-1 pr-2 font-medium">ID</th>
          <th className="py-1 pr-2 font-medium">Equipo</th>
          <th className="py-1 pr-2 font-medium">N° de serie</th>
          {conEstado && <th className="py-1 pr-2 font-medium">Estado</th>}
          {conEstado && <th className="py-1 font-medium">Observación</th>}
        </tr>
      </thead>
      <tbody>
        {filas.map(({ activo: a, condicion, observacion }) => (
          <tr key={a.id} className="border-b border-slate-200 align-top">
            <td className="py-1 pr-2 font-mono">{a.id}</td>
            <td className="py-1 pr-2">
              {a.tipo} · {a.marca} {a.modelo}
            </td>
            <td className="py-1 pr-2">{a.serie && !sinDato(a.serie) ? a.serie : "—"}</td>
            {conEstado && <td className="py-1 pr-2">{CONDICIONES[condicion].texto}</td>}
            {conEstado && <td className="py-1">{observacion || "—"}</td>}
          </tr>
        ))}
      </tbody>
    </table>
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
