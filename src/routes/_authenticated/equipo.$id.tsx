import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { FileDown, FileSignature, History, QrCode, ShieldAlert, UserPen } from "lucide-react";
import { ActualizarUsuarioDialog } from "@/components/ActualizarUsuarioDialog";
import { EstadoBadge } from "@/components/EstadoBadge";
import { Button } from "@/components/ui/button";
import { useIsAdmin } from "@/lib/auth";
import { sinDato } from "@/lib/calidad";
import { diasHasta, estadoGarantia, terminoGarantia } from "@/lib/garantia";
import { distinct, formatFecha, useInventory, useInventoryStatus } from "@/lib/inventory";
import { TIPOS_COMPUTADOR } from "@/lib/renovacion";

/** Ficha de un equipo pensada para el celular: es lo que abre el QR de la etiqueta. */
export const Route = createFileRoute("/_authenticated/equipo/$id")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.id} · Inventario TI` },
      { name: "description", content: "Ficha del equipo: usuario, ubicación, estado y garantía." },
    ],
  }),
  component: Ficha,
});

function Ficha() {
  const { id } = Route.useParams();
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const list = useInventory();
  const { isLoading } = useInventoryStatus();
  const [editar, setEditar] = useState(false);
  const a = list.find((x) => x.id.toUpperCase() === id.trim().toUpperCase());

  if (!a) {
    return (
      <div className="panel mx-auto max-w-md text-center">
        {isLoading ? (
          <p className="text-muted-foreground">Cargando…</p>
        ) : (
          <>
            <p className="font-semibold">No existe el equipo {id}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Puede haber sido eliminado del inventario. Revisa la etiqueta.
            </p>
            <Button asChild variant="outline" className="mt-4">
              <Link to="/inventario">Ir al inventario</Link>
            </Button>
          </>
        )}
      </div>
    );
  }

  const t = terminoGarantia(a.garantia);
  const eg = estadoGarantia(a.garantia);
  const garantia = t
    ? `${formatFecha(t)} · ${eg === "vencida" ? "vencida" : eg === "por-vencer" ? `vence en ${diasHasta(t)} días` : "vigente"}`
    : a.garantia;
  const esComputador = TIPOS_COMPUTADOR.includes(a.tipo.toUpperCase());

  const filas: [string, string][] = [
    ["Usuario", a.usuario],
    ["Área", a.area],
    ["Ubicación", a.ubicacion],
    ["Responsable", a.responsable],
    ["Empresa", a.empresa],
    ["N° de serie", a.serie],
    ["N° de inventario", a.nInventario],
    ...(esComputador
      ? ([
          ["Sistema operativo", a.so],
          ["RAM", a.ram && !sinDato(a.ram) ? `${a.ram} GB` : a.ram],
          ["Disco", a.disco && !sinDato(a.disco) ? `${a.disco} GB` : a.disco],
        ] as [string, string][])
      : []),
    ["IP", a.ip],
    ["MAC", a.mac],
    ["Fecha de entrega", a.fechaEntrega ? formatFecha(a.fechaEntrega) : ""],
    ["Garantía", garantia],
    ["Observaciones", a.observaciones],
  ];

  return (
    <div className="mx-auto max-w-md">
      <div className="panel">
        <div className="flex items-start justify-between gap-3">
          <div className="font-mono text-sm text-muted-foreground">{a.id}</div>
          <EstadoBadge estado={a.estado} />
        </div>
        <h1 className="mt-1 text-xl font-bold leading-tight">
          {a.marca} {a.modelo}
        </h1>
        <div className="text-sm text-muted-foreground">{a.tipo}</div>

        <dl className="mt-4 divide-y text-sm">
          {filas
            .filter(([, v]) => v && !sinDato(v))
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2">
                <dt className="shrink-0 text-muted-foreground">{k}</dt>
                <dd className="break-all text-right font-medium">{v}</dd>
              </div>
            ))}
        </dl>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button asChild variant="outline">
          <Link to="/historial" search={{ id: a.id }}>
            <History className="h-4 w-4" /> Historial
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/acta" search={{ id: a.id }}>
            <FileSignature className="h-4 w-4" /> Acta de entrega
          </Link>
        </Button>
        {isAdmin && (
          <Button variant="outline" onClick={() => setEditar(true)}>
            <UserPen className="h-4 w-4" /> Actualizar equipo
          </Button>
        )}
        <Button asChild variant="outline">
          <Link to="/informe" search={{ id: a.id, tipo: "ficha" }}>
            <FileDown className="h-4 w-4" /> Ficha en PDF
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/informe" search={{ id: a.id, tipo: "garantia" }}>
            <ShieldAlert className="h-4 w-4" /> Reclamo de garantía
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/etiquetas" search={{ ids: a.id }}>
            <QrCode className="h-4 w-4" /> Etiqueta
          </Link>
        </Button>
      </div>

      <ActualizarUsuarioDialog
        activo={editar ? a : null}
        usuarios={distinct(list, "usuario")}
        onClose={() => setEditar(false)}
      />
    </div>
  );
}
