import { useState } from "react";
import { Save } from "lucide-react";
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
import { cambiosDesdeActa, mostrar, type DatosActa } from "@/lib/acta";
import { useActualizarDesdeActa, type Activo } from "@/lib/inventory";

/** Lleva al inventario los datos del acta, mostrando antes qué va a cambiar. */
export function ActualizarRegistros({ activo, datos }: { activo: Activo; datos: DatosActa }) {
  const [abierto, setAbierto] = useState(false);
  const upd = useActualizarDesdeActa();
  const cambios = cambiosDesdeActa(activo, datos);

  const revisar = () => {
    if (!datos.recibe.trim()) toast.error("Falta el nombre de quien recibe");
    else if (!datos.fecha) toast.error("Falta la fecha de entrega");
    else if (!cambios.length) toast.info(`${activo.id} ya está al día en el inventario`);
    else setAbierto(true);
  };

  const guardar = () =>
    upd.mutate(
      { id: activo.id, cambios: cambios.map((c) => ({ ...c, texto: mostrar(c) })) },
      {
        onSuccess: () => {
          toast.success(`${activo.id} actualizado en el inventario`);
          setAbierto(false);
        },
        onError: () =>
          toast.error("No se pudo actualizar el inventario. No se guardó ningún cambio."),
      },
    );

  return (
    <>
      <Button type="button" size="lg" onClick={revisar}>
        <Save className="h-4 w-4" /> Actualizar registros
      </Button>
      <AlertDialog open={abierto} onOpenChange={(o) => !upd.isPending && setAbierto(o)}>
        <AlertDialogContent className="print:hidden">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Actualizar {activo.id} en el inventario?</AlertDialogTitle>
            <AlertDialogDescription>
              Se guardarán estos cambios. El RUT, los accesorios, las observaciones y las firmas no
              van al inventario: para conservarlos usa Guardar acta.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="divide-y rounded-md border text-sm">
            {cambios.map((c) => (
              <div key={c.campo} className="grid grid-cols-[8rem_1fr] gap-2 px-3 py-2">
                <dt className="text-muted-foreground">{c.label}</dt>
                <dd>
                  <span className="text-muted-foreground line-through">{c.antes || "—"}</span>{" "}
                  <span aria-hidden>→</span> <b>{mostrar(c)}</b>
                </dd>
              </div>
            ))}
          </dl>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={upd.isPending}>Cancelar</AlertDialogCancel>
            <Button onClick={guardar} disabled={upd.isPending}>
              {upd.isPending ? "Guardando…" : "Guardar cambios"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
