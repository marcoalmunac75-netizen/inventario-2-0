import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Archive, ArrowLeft, Check, FileDown } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  faltaTabla,
  rutValido,
  useActa,
  useActas,
  useGuardarActa,
  type DatosDocumento,
} from "@/lib/actas";

export const ddmmaaaa = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
};

const FALTA_TABLA = "Falta crear la tabla en la base de datos: ejecuta Actas-tabla.sql en Lovable.";

export function imprimirActa(d: DatosDocumento) {
  // El nombre del PDF lo toma el navegador desde el título de la página.
  const anterior = document.title;
  document.title =
    `Acta ${d.prestamo ? "prestamo " : d.leasing !== undefined ? "leasing " : ""}${d.activoId} ${d.recibe}`.trim();
  window.print();
  document.title = anterior;
}

/** El acta tal como se imprime. La usan el formulario y las actas guardadas. */
export function DocumentoActa({
  d,
  firmas,
  children,
}: {
  d: DatosDocumento;
  firmas: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="acta-doc rounded-xl border bg-white p-8 text-[13px] leading-relaxed text-slate-900 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
        <div>
          <div className="text-xs uppercase tracking-wide text-slate-500">
            {d.empresa || "Gerencia de Informática"}
          </div>
          <h2 className="text-lg font-bold">
            {d.prestamo
              ? "ACTA DE ENTREGA DE EQUIPO EN PRÉSTAMO"
              : d.leasing !== undefined
                ? "ACTA DE ENTREGA DE EQUIPO EN LEASING"
                : "ACTA DE ENTREGA DE EQUIPO"}
          </h2>
        </div>
        <div className="text-right text-xs">
          <div>
            N° <span className="font-mono">{d.numero}</span>
          </div>
          <div>Fecha: {ddmmaaaa(d.fecha)}</div>
        </div>
      </header>

      {d.leasing && (
        <p className="mt-3 rounded border-2 border-slate-900 px-3 py-1.5">
          <b>EQUIPO EN LEASING</b> · {d.leasing}
        </p>
      )}

      {d.prestamo && (
        <p className="mt-3 rounded border-2 border-slate-900 px-3 py-1.5">
          <b>PRÉSTAMO TEMPORAL</b> · Devolución:{" "}
          <b>
            {d.devolucion
              ? ddmmaaaa(d.devolucion)
              : "cuando la Gerencia de Informática lo solicite"}
          </b>
          {d.motivo && <> · Motivo: {d.motivo}</>}
        </p>
      )}

      <section className="mt-4">
        <h3 className="mb-1 font-semibold">1. Datos de quien recibe</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
          <dt className="text-slate-500">Nombre</dt>
          <dd>{d.recibe || "—"}</dd>
          <dt className="text-slate-500">RUT</dt>
          <dd>{d.rut || "—"}</dd>
          <dt className="text-slate-500">Cargo / área</dt>
          <dd>{d.cargo || "—"}</dd>
        </dl>
      </section>

      <section className="mt-4">
        <h3 className="mb-1 font-semibold">2. Equipo {d.prestamo ? "prestado" : "entregado"}</h3>
        <table className="w-full border-collapse text-left">
          <tbody>
            {[
              ...d.equipo,
              ["Estado", d.condicion],
              ["Accesorios", d.accesorios.length ? d.accesorios.join(", ") : "Ninguno"],
            ].map(([k, v]) => (
              <tr key={k} className="border-b border-slate-200">
                <th className="w-44 py-1 pr-3 font-normal text-slate-500 print:py-0.5">{k}</th>
                <td className="py-1 print:py-0.5">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.observaciones && (
          <p className="mt-2 whitespace-pre-wrap">
            <span className="text-slate-500">Observaciones: </span>
            {d.observaciones}
          </p>
        )}
      </section>

      <section className="mt-4">
        <h3 className="mb-1 font-semibold">3. Compromiso de uso</h3>
        <p className="text-justify">{d.compromiso}</p>
      </section>

      <section className="mt-8 grid grid-cols-2 gap-8 break-inside-avoid print:mt-6">
        {firmas}
      </section>
      {children}
    </article>
  );
}

/** Guarda el acta con sus firmas. Después de guardar se desactiva hasta que cambie algo. */
export function GuardarActa({
  datos,
  firmaRecibe,
  firmaEntrega,
}: {
  datos: DatosDocumento;
  firmaRecibe: string | null;
  firmaEntrega: string | null;
}) {
  const [confirmar, setConfirmar] = useState(false);
  const [guardada, setGuardada] = useState("");
  const g = useGuardarActa();
  const huella = JSON.stringify([datos, firmaRecibe, firmaEntrega]);
  const lista = guardada === huella;
  const faltan = [
    ...(datos.rut ? [] : ["el RUT"]),
    ...(firmaRecibe ? [] : ["la firma de quien recibe"]),
    ...(firmaEntrega ? [] : ["la firma de quien entrega"]),
  ];

  const guardar = () =>
    g.mutate(
      { datos, firmaRecibe, firmaEntrega },
      {
        onSuccess: (r) => {
          setGuardada(huella);
          setConfirmar(false);
          toast.success(
            `Acta ${datos.numero} guardada${r.version > 1 ? ` como versión ${r.version}` : ""}`,
          );
        },
        onError: (e) => {
          setConfirmar(false);
          toast.error(
            faltaTabla(e) ? FALTA_TABLA : "No se pudo guardar el acta. Intenta de nuevo.",
          );
        },
      },
    );

  const revisar = () => {
    if (!datos.recibe) toast.error("Falta el nombre de quien recibe");
    else if (!datos.fecha) toast.error("Falta la fecha de entrega");
    else if (datos.rut && !rutValido(datos.rut))
      toast.error("El RUT no es válido. Revisa el número y el dígito verificador.");
    else if (faltan.length) setConfirmar(true);
    else guardar();
  };

  return (
    <>
      <Button type="button" size="lg" onClick={revisar} disabled={lista || g.isPending}>
        {lista ? <Check className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
        {g.isPending ? "Guardando…" : lista ? "Acta guardada" : "Guardar acta"}
      </Button>
      <AlertDialog open={confirmar} onOpenChange={(o) => !g.isPending && setConfirmar(o)}>
        <AlertDialogContent className="print:hidden">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Guardar el acta incompleta?</AlertDialogTitle>
            <AlertDialogDescription>
              Falta {new Intl.ListFormat("es").format(faltan)}. Un acta guardada no se puede
              modificar: si la completas después, quedará como una versión nueva.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={g.isPending}>Volver y completar</AlertDialogCancel>
            <Button onClick={guardar} disabled={g.isPending}>
              {g.isPending ? "Guardando…" : "Guardar así"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Lista de actas guardadas: todas, con buscador, o solo las de un equipo. */
export function ActasGuardadas({ activoId }: { activoId?: string }) {
  const { data, error, isLoading } = useActas(activoId, true);
  const [q, setQ] = useState("");
  const visibles = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? [])
      .filter((a) => !s || [a.numero, a.recibe].some((v) => v.toLowerCase().includes(s)))
      .slice(0, 30);
  }, [data, q]);

  return (
    <section className={activoId ? "border-t pt-3" : ""}>
      <h2 className="text-sm font-semibold">Actas guardadas{data ? ` (${data.length})` : ""}</h2>
      {!activoId && !!data?.length && (
        <Input
          className="mt-2"
          aria-label="Buscar acta guardada"
          placeholder="Buscar por N° de acta, equipo o persona…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      {error ? (
        <p className="mt-2 text-xs text-destructive">
          {faltaTabla(error) ? FALTA_TABLA : "No se pudieron cargar las actas."}
        </p>
      ) : isLoading ? (
        <p className="mt-2 text-xs text-muted-foreground">Cargando…</p>
      ) : visibles.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {q ? "Sin coincidencias" : "Todavía no hay actas guardadas."}
        </p>
      ) : (
        <ul className="mt-1 divide-y">
          {visibles.map((a) => (
            <li key={a.id}>
              <Link
                to="/acta"
                search={{ guardada: a.id }}
                className="block px-1 py-2 hover:bg-muted/60"
              >
                <span className="font-mono text-xs">
                  {a.numero}
                  {a.version > 1 && ` · v${a.version}`}
                </span>
                <span className="block text-sm">{a.recibe}</span>
                <span className="block text-xs text-muted-foreground">
                  {ddmmaaaa(a.fecha)} · {a.firmada ? "Firmada" : "Falta firma"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(data?.length ?? 0) > visibles.length && visibles.length === 30 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Se muestran 30. Usa el buscador para encontrar otras.
        </p>
      )}
    </section>
  );
}

export function Firma({ png, nombre, label }: { png: string | null; nombre: string; label: string }) {
  return (
    <div className="flex flex-col">
      <div className="h-28 print:h-20">
        {png && <img src={png} alt={`Firma: ${label}`} className="h-full w-full object-contain" />}
      </div>
      <div className="border-t border-slate-800 pt-1.5 text-center text-xs">
        <div className="font-semibold">{nombre || " "}</div>
        <div className="text-slate-500">{label}</div>
      </div>
    </div>
  );
}

/** Un acta guardada, de solo lectura. */
export function ActaGuardadaVista({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const { data: a, error, isLoading } = useActa(id, isAdmin);
  if (!isAdmin || error || isLoading || !a)
    return (
      <div className="panel mx-auto max-w-xl text-sm text-muted-foreground">
        {!isAdmin
          ? "Solo los administradores pueden ver las actas guardadas."
          : isLoading
            ? "Cargando el acta…"
            : error
              ? faltaTabla(error)
                ? FALTA_TABLA
                : "No se pudo cargar el acta."
              : "No existe esa acta."}
      </div>
    );
  const d = a.datos;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link
            to="/acta"
            search={{ id: d.activoId }}
            className="inline-flex items-center gap-1 text-xs text-primary underline"
          >
            <ArrowLeft className="h-3 w-3" /> Nueva acta de {d.activoId}
          </Link>
          <p className="text-xs text-muted-foreground">
            Guardada por {a.creadoEmail || "—"} el{" "}
            {new Date(a.creadoAt).toLocaleString("es-CL", {
              timeZone: "America/Santiago",
              dateStyle: "short",
              timeStyle: "short",
            })}
            {a.version > 1 && ` · Versión ${a.version}`}. No se puede modificar.
          </p>
        </div>
        <Button onClick={() => imprimirActa(d)}>
          <FileDown className="h-4 w-4" /> Descargar PDF
        </Button>
      </div>
      <DocumentoActa
        d={d}
        firmas={
          <>
            <Firma
              png={a.firmaRecibe}
              nombre={d.recibe}
              label={d.prestamo ? "Recibe en préstamo" : "Recibe conforme"}
            />
            <Firma
              png={a.firmaEntrega}
              nombre={d.entrega}
              label="Entrega · Gerencia de Informática"
            />
          </>
        }
      />
    </div>
  );
}
