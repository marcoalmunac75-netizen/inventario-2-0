import type { ReactNode } from "react";
import { UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Activo } from "@/lib/inventory";
import {
  equipoPorId,
  idLeasing,
  useAsignarEquipoLeasing,
  useLeasing,
  type Contrato,
  type EquipoLeasing,
} from "@/lib/leasing";

export interface OrigenLeasing {
  contrato: Contrato;
  equipo: EquipoLeasing;
}

/** El equipo de leasing con la forma de un activo, para llenar el mismo formulario del acta. */
const comoActivo = ({ contrato, equipo: e }: OrigenLeasing): Activo => ({
  id: idLeasing(e.serie),
  tipo: e.tipo,
  marca: e.marca,
  modelo: e.modelo,
  serie: e.serie,
  nInventario: "",
  usuario: e.usuario,
  area: e.area,
  ubicacion: e.ubicacion,
  // Sin un acta anterior, lo normal es que el equipo venga nuevo del proveedor.
  estado: "EQUIPO NUEVO",
  fechaEntrega: "",
  garantia: e.garantia,
  so: "",
  ram: "",
  disco: "",
  ip: "",
  mac: "",
  responsable: "",
  observaciones: "",
  empresa: e.empresa || contrato.empresa,
});

/** Busca en leasing el equipo del acta (ID "LEA-serie") y lo entrega al formulario. */
export function ActaLeasing({
  id,
  children,
}: {
  id: string;
  children: (activo: Activo, origen: OrigenLeasing) => ReactNode;
}) {
  const { data, error, isPending } = useLeasing();
  const origen = data ? equipoPorId(data, id) : null;
  if (origen) return <>{children(comoActivo(origen), origen)}</>;
  return (
    <div className="panel mx-auto max-w-xl text-sm text-muted-foreground">
      {isPending
        ? "Buscando el equipo de leasing…"
        : error
          ? "No se pudo cargar el leasing. Recarga la página."
          : "Ese equipo ya no está en ningún contrato de leasing."}
    </div>
  );
}

/** Deja en el leasing a la persona del acta como usuario asignado. */
export function AsignarEnLeasing({
  origen,
  recibe,
  cargo,
}: {
  origen: OrigenLeasing;
  recibe: string;
  cargo: string;
}) {
  const asignar = useAsignarEquipoLeasing();
  const limpio = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();
  const usuario = limpio(recibe);
  const area = limpio(cargo);
  const alDia =
    usuario === origen.equipo.usuario.trim() && (!area || area === origen.equipo.area.trim());
  return (
    <Button
      type="button"
      size="lg"
      variant="outline"
      disabled={alDia || !usuario || asignar.isPending}
      onClick={() =>
        asignar.mutate(
          { contrato: origen.contrato, serie: origen.equipo.serie, usuario, area },
          {
            onSuccess: () => toast.success(`Leasing actualizado: asignado a ${usuario}`),
            onError: () => toast.error("No se pudo actualizar el leasing"),
          },
        )
      }
    >
      <UserCheck className="h-4 w-4" />
      {alDia ? "Leasing al día" : "Actualizar usuario en leasing"}
    </Button>
  );
}
