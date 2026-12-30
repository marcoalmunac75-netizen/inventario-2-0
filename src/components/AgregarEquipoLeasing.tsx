import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Campo, equipoVacio, Lista } from "@/components/LeasingDialog";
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
import { claveSerie, mismaSerie } from "@/lib/importar";
import { distinct, EMPRESAS, TIPOS, useInventory } from "@/lib/inventory";
import {
  faltanColumnasEquipo,
  useAgregarEquipoLeasing,
  type Contrato,
  type EquipoLeasing,
} from "@/lib/leasing";

/** Registra un equipo que llega a un contrato que ya existe, sin abrir el contrato completo. */
export function AgregarEquipoLeasing({
  contrato,
  contratos,
  onClose,
}: {
  contrato: Contrato | null;
  contratos: Contrato[];
  onClose: () => void;
}) {
  const [eq, setEq] = useState<EquipoLeasing>(equipoVacio);
  const inventario = useInventory();
  const usuarios = useMemo(() => distinct(inventario, "usuario"), [inventario]);
  const agregar = useAgregarEquipoLeasing();
  const serieRef = useRef<HTMLInputElement>(null);
  const abiertoId = contrato?.id ?? null;
  const empresa = contrato?.empresa ?? "";

  useEffect(() => {
    if (abiertoId !== null) setEq({ ...equipoVacio(), empresa });
  }, [abiertoId, empresa]);

  const set = (k: keyof EquipoLeasing, v: string) => setEq((e) => ({ ...e, [k]: v }));
  const enInventario = mismaSerie(inventario, eq.serie);

  const guardar = (otro: boolean) => {
    if (!contrato) return;
    const limpio = Object.fromEntries(
      Object.entries(eq).map(([k, v]) => [k, v.trim().replace(/\s+/g, " ").toUpperCase()]),
    ) as unknown as EquipoLeasing;
    if (!limpio.marca || !limpio.modelo) return void toast.error("Faltan la marca o el modelo");
    if (!limpio.serie) return void toast.error("Falta el N° de serie");
    const clave = claveSerie(limpio.serie);
    const repetido = contratos.find((c) =>
      c.equipos.some((e) => (clave ? claveSerie(e.serie) === clave : e.serie === limpio.serie)),
    );
    if (repetido)
      return void toast.error(
        `Esa serie ya está en el leasing de ${repetido.proveedor} ${repetido.numero}`.trim(),
      );
    agregar.mutate(
      { contrato, equipo: limpio },
      {
        onSuccess: () => {
          toast.success(`Equipo ${limpio.serie} agregado al contrato`);
          if (!otro) return onClose();
          // El siguiente suele ser igual: solo cambian la serie y el usuario.
          setEq({ ...limpio, serie: "", usuario: "", area: "" });
          serieRef.current?.focus();
        },
        onError: (e) =>
          toast.error(
            faltanColumnasEquipo(e)
              ? "Falta actualizar la base de datos: ejecuta Leasing-garantia-equipo.sql en Lovable."
              : `No se pudo agregar: ${e.message}`,
          ),
      },
    );
  };

  return (
    <Dialog open={!!contrato} onOpenChange={(o) => !o && !agregar.isPending && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Agregar equipo de leasing</DialogTitle>
          <DialogDescription>
            Contrato: {contrato?.proveedor}
            {contrato?.numero && ` · ${contrato.numero}`}. La cuota del contrato no cambia.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            guardar(false);
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="ae-tipo" label="Tipo">
              <Lista
                id="ae-tipo"
                value={eq.tipo}
                opciones={TIPOS}
                onChange={(v) => set("tipo", v)}
              />
            </Campo>
            <Campo id="ae-marca" label="Marca *">
              <Input
                id="ae-marca"
                value={eq.marca}
                onChange={(e) => set("marca", e.target.value)}
              />
            </Campo>
            <Campo id="ae-modelo" label="Modelo *">
              <Input
                id="ae-modelo"
                value={eq.modelo}
                onChange={(e) => set("modelo", e.target.value)}
              />
            </Campo>
            <Campo id="ae-serie" label="N° de serie *">
              <Input
                id="ae-serie"
                ref={serieRef}
                value={eq.serie}
                onChange={(e) => set("serie", e.target.value)}
              />
            </Campo>
            <Campo id="ae-empresa" label="Empresa">
              <Lista
                id="ae-empresa"
                value={eq.empresa}
                opciones={EMPRESAS}
                onChange={(v) => set("empresa", v)}
              />
            </Campo>
            <Campo id="ae-usuario" label="Usuario asignado">
              <Input
                id="ae-usuario"
                list="ae-usuarios"
                placeholder="Vacío si aún no se asigna"
                value={eq.usuario}
                onChange={(e) => set("usuario", e.target.value)}
              />
            </Campo>
            <Campo id="ae-area" label="Área">
              <Input id="ae-area" value={eq.area} onChange={(e) => set("area", e.target.value)} />
            </Campo>
            <Campo id="ae-ubicacion" label="Ubicación">
              <Input
                id="ae-ubicacion"
                value={eq.ubicacion}
                onChange={(e) => set("ubicacion", e.target.value)}
              />
            </Campo>
            <Campo id="ae-garantia" label="Garantía hasta">
              <Input
                id="ae-garantia"
                type="date"
                value={eq.garantia}
                onChange={(e) => set("garantia", e.target.value)}
              />
            </Campo>
          </div>
          {enInventario.length > 0 && (
            <p className="text-xs text-warning">
              Esta serie también está en el inventario como{" "}
              {enInventario.map((a) => a.id).join(", ")}.
            </p>
          )}
          <datalist id="ae-usuarios">
            {usuarios.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={agregar.isPending}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => guardar(true)}
              disabled={agregar.isPending}
            >
              Guardar y agregar otro
            </Button>
            <Button type="submit" disabled={agregar.isPending}>
              {agregar.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Guardar equipo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
