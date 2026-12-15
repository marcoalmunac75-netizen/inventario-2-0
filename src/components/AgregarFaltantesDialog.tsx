import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ListPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { proponerGarantias } from "@/lib/garantia";
import {
  adivinarMapeo,
  construirHoja,
  detectarEncabezado,
  prepararFaltantes,
  type Faltantes,
} from "@/lib/importar";
import { formatFecha, useAgregarActivos, useInventory } from "@/lib/inventory";
import { usePuedeCargarArchivos } from "@/lib/permisos";
import { leerArchivo } from "@/lib/leer-excel";

/**
 * Agrega al sistema los equipos de la planilla cuyo ID ACTIVO todavía no existe,
 * conservando su ID. No modifica ni borra los que ya están.
 */
export function AgregarFaltantesDialog() {
  const puedeCargar = usePuedeCargarArchivos();
  const [open, setOpen] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [archivo, setArchivo] = useState("");
  const [res, setRes] = useState<Faltantes | null>(null);
  const [conRepetidas, setConRepetidas] = useState(true);
  const actuales = useInventory();
  const agregar = useAgregarActivos();

  const reset = () => {
    setArchivo("");
    setRes(null);
    setConRepetidas(true);
  };

  const onFile = async (f: File | undefined) => {
    if (!puedeCargar) return;
    if (!f) return;
    setLeyendo(true);
    try {
      const hojas = await leerArchivo(f);
      const h = hojas.find((x) => /inventario/i.test(x.nombre)) ?? hojas[0]!;
      const hoja = construirHoja(h.nombre, h.grid, detectarEncabezado(h.grid));
      const mapeo = adivinarMapeo(hoja.encabezados);
      if (mapeo.id === undefined)
        throw new Error('No encontré la columna "ID ACTIVO" en la hoja ' + h.nombre);
      // Si la planilla trae "TÉRMINO DE GARANTÍA", los equipos entran con la fecha ya cargada.
      const g = proponerGarantias(hojas, []);
      const fechas = Object.fromEntries(
        (g?.propuestas ?? []).filter((p) => p.fecha).map((p) => [p.id, p.fecha!]),
      );
      setRes(prepararFaltantes(hoja, mapeo, actuales, fechas));
      setArchivo(f.name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo leer el archivo");
    } finally {
      setLeyendo(false);
    }
  };

  const repetidas = res ? Object.keys(res.serieRepetida).length : 0;
  const aAgregar = useMemo(
    () => (res ? res.filas.filter((f) => conRepetidas || !res.serieRepetida[f.id]) : []),
    [res, conRepetidas],
  );

  const ejecutar = () => {
    agregar.mutate(aAgregar, {
      onSuccess: ({ agregados, fallidos }) => {
        if (fallidos.length)
          toast.error(
            `${agregados} agregados; no se pudieron agregar ${fallidos.length}: ${fallidos.slice(0, 5).join(", ")}`,
          );
        else
          toast.success(
            `${agregados} equipos agregados. El inventario ahora tiene ${actuales.length + agregados}.`,
          );
        setOpen(false);
        reset();
      },
      onError: (e) => toast.error(`No se agregó nada: ${e.message}`),
    });
  };

  // Solo la cuenta autorizada puede cargar archivos (ver lib/permisos.ts).
  if (!puedeCargar) return null;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <ListPlus className="h-4 w-4" />
        Agregar faltantes
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reset();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Agregar equipos que faltan</DialogTitle>
            <DialogDescription>
              Compara la planilla con el inventario y agrega solo los equipos cuyo ID ACTIVO no
              existe, con su mismo ID. Los {actuales.length} equipos actuales no se modifican.
            </DialogDescription>
          </DialogHeader>

          {!res ? (
            <div className="space-y-2">
              <Label htmlFor="archivo-faltantes">Archivo Excel (.xlsx)</Label>
              <Input
                id="archivo-faltantes"
                type="file"
                accept=".xlsx,.xls,.csv"
                disabled={leyendo}
                onChange={(e) => onFile(e.target.files?.[0])}
              />
              {leyendo && <p className="text-sm text-muted-foreground">Leyendo archivo…</p>}
            </div>
          ) : res.filas.length === 0 ? (
            <p className="text-sm">
              <b>{archivo}</b>: todos los equipos de la planilla ya están en el sistema. No falta
              ninguno.
            </p>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                <b>{archivo}</b>: faltan <b>{res.filas.length}</b> equipos. Con ellos el inventario
                quedará en <b>{actuales.length + aAgregar.length}</b>.
                {res.soloEnSistema.length > 0 && (
                  <>
                    {" "}
                    Hay {res.soloEnSistema.length} en el sistema que no están en la planilla; no se
                    tocan.
                  </>
                )}
              </p>

              {repetidas > 0 && (
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
                  <p className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <span>
                      <b>{repetidas}</b> tienen el mismo N° de serie que otro equipo (marcados
                      abajo). Puede ser el mismo equipo anotado dos veces o un error en la serie:
                      revísalos después en el inventario.
                    </span>
                  </p>
                  <label className="mt-2 flex items-center gap-2">
                    <Checkbox
                      checked={conRepetidas}
                      onCheckedChange={(v) => setConRepetidas(v === true)}
                    />
                    Agregarlos igual
                  </label>
                </div>
              )}

              <div className="max-h-80 overflow-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                    <tr>
                      <th className="p-2">ID</th>
                      <th className="p-2">Equipo</th>
                      <th className="p-2">Serie</th>
                      <th className="p-2">Usuario</th>
                      <th className="p-2">Garantía</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {res.filas.map((f) => {
                      const otro = res.serieRepetida[f.id];
                      const fuera = !!otro && !conRepetidas;
                      return (
                        <tr key={f.id} className={fuera ? "opacity-40" : ""}>
                          <td className="p-2 font-mono">{f.id}</td>
                          <td className="p-2">
                            {f.tipo} · {f.marca} {f.modelo}
                          </td>
                          <td className="p-2">
                            {f.serie || "—"}
                            {otro && <div className="text-warning">misma serie que {otro}</div>}
                          </td>
                          <td className="p-2">{f.usuario || "—"}</td>
                          <td className="p-2">
                            {/^\d{4}-\d{2}-\d{2}$/.test(f.garantia)
                              ? formatFecha(f.garantia)
                              : f.garantia || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <DialogFooter>
            {res && (
              <Button variant="outline" onClick={reset} disabled={agregar.isPending}>
                Otro archivo
              </Button>
            )}
            {res && res.filas.length > 0 && (
              <Button onClick={ejecutar} disabled={!aAgregar.length || agregar.isPending}>
                {agregar.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ListPlus className="h-4 w-4" />
                )}
                Agregar {aAgregar.length} equipos
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
