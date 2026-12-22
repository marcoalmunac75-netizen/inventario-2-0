import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, MemoryStick } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { sinDato } from "@/lib/calidad";
import { useCorregirActivos, useInventory } from "@/lib/inventory";
import { leerArchivo } from "@/lib/leer-excel";
import { usePuedeCargarArchivos } from "@/lib/permisos";
import { compararRam, DIAS_VIGENTE, filasOcs, leerCsv, type FilaOcs } from "@/lib/ram-ocs";

/** Actualiza la RAM de varios equipos a la vez con el archivo que exporta OCS Inventory. */
export function ActualizarRamDialog() {
  const puedeCargar = usePuedeCargarArchivos();
  const [open, setOpen] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [archivo, setArchivo] = useState("");
  const [ocs, setOcs] = useState<FilaOcs[] | null>(null);
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const [hechos, setHechos] = useState(0);
  const actuales = useInventory();
  const corregir = useCorregirActivos();

  const res = useMemo(() => (ocs ? compararRam(ocs, actuales) : null), [ocs, actuales]);
  const marcada = (id: string, sugerida: boolean) => marcas[id] ?? sugerida;
  const elegidas = res?.diferencias.filter((d) => marcada(d.id, d.sugerida)) ?? [];

  const reset = () => {
    setArchivo("");
    setOcs(null);
    setMarcas({});
    setHechos(0);
  };

  const onFile = async (f: File | undefined) => {
    if (!puedeCargar || !f) return;
    setLeyendo(true);
    try {
      const csv = /\.(csv|txt)$/i.test(f.name);
      const grid = csv ? leerCsv(await f.text()) : (await leerArchivo(f))[0]!.grid;
      setOcs(filasOcs(grid));
      setArchivo(f.name);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo leer el archivo");
    } finally {
      setLeyendo(false);
    }
  };

  const aplicar = () => {
    setHechos(0);
    corregir.mutate(
      {
        titulo: "RAM actualizada desde OCS",
        grupos: elegidas.map((d) => ({ id: d.id, cambios: { ram: d.despues } })),
        onProgreso: setHechos,
      },
      {
        onSuccess: ({ corregidos, fallidos }) => {
          if (fallidos.length)
            toast.error(
              `${corregidos} actualizados; fallaron ${fallidos.length}: ${fallidos.slice(0, 5).join(", ")}`,
            );
          else toast.success(`RAM actualizada en ${corregidos} equipos`);
          setOpen(false);
          reset();
        },
        onError: (e) => toast.error(`No se pudo actualizar: ${e.message}`),
      },
    );
  };

  if (!puedeCargar) return null;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <MemoryStick className="h-4 w-4" />
        Actualizar RAM (OCS)
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (corregir.isPending) return;
          setOpen(o);
          if (!o) reset();
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Actualizar RAM desde OCS</DialogTitle>
            <DialogDescription>
              Compara por N° de serie y cambia solo la RAM de los equipos que dejes marcados.
            </DialogDescription>
          </DialogHeader>

          {!res ? (
            <div className="space-y-2">
              <Label htmlFor="archivo-ocs">Archivo exportado de OCS (.csv o .xlsx)</Label>
              <Input
                id="archivo-ocs"
                type="file"
                accept=".csv,.txt,.xlsx,.xls"
                disabled={leyendo}
                onChange={(e) => onFile(e.target.files?.[0])}
              />
              {leyendo && <p className="text-sm text-muted-foreground">Leyendo archivo…</p>}
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p>
                <b>{archivo}</b>: {res.encontrados} de {res.computadores} computadores con serie
                están en OCS.{" "}
                {res.diferencias.length === 0
                  ? "La RAM coincide en todos."
                  : `En ${res.diferencias.length} la RAM es distinta o falta.`}
              </p>
              {res.diferencias.some((d) => !d.sugerida) && (
                <p className="text-muted-foreground">
                  Los que no reportan hace más de {DIAS_VIGENTE} días o traen un valor aproximado
                  vienen sin marcar.
                </p>
              )}
              {res.diferencias.length > 0 && (
                <div className="max-h-96 overflow-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                      <tr>
                        <th className="p-2">
                          <Checkbox
                            aria-label="Marcar todos"
                            checked={elegidas.length === res.diferencias.length}
                            onCheckedChange={(v) =>
                              setMarcas(
                                Object.fromEntries(res.diferencias.map((d) => [d.id, v === true])),
                              )
                            }
                          />
                        </th>
                        <th className="p-2">ID</th>
                        <th className="p-2">Equipo</th>
                        <th className="p-2">Usuario</th>
                        <th className="p-2">RAM actual</th>
                        <th className="p-2">RAM en OCS</th>
                        <th className="p-2">Aviso</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {res.diferencias.map((d) => (
                        <tr key={d.id}>
                          <td className="p-2">
                            <Checkbox
                              aria-label={`Actualizar ${d.id}`}
                              checked={marcada(d.id, d.sugerida)}
                              onCheckedChange={(v) =>
                                setMarcas((m) => ({ ...m, [d.id]: v === true }))
                              }
                            />
                          </td>
                          <td className="whitespace-nowrap p-2 font-mono">{d.id}</td>
                          <td className="p-2">
                            {d.equipo}
                            <div className="font-mono text-muted-foreground">{d.serie}</div>
                          </td>
                          <td className="p-2">{d.usuario || "—"}</td>
                          <td className="p-2">{sinDato(d.antes) ? "sin dato" : `${d.antes} GB`}</td>
                          <td className="p-2 font-semibold">{d.despues} GB</td>
                          <td className="p-2 text-muted-foreground">{d.avisos.join("; ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {res && (
              <Button variant="outline" onClick={reset} disabled={corregir.isPending}>
                Otro archivo
              </Button>
            )}
            {res && res.diferencias.length > 0 && (
              <Button onClick={aplicar} disabled={!elegidas.length || corregir.isPending}>
                {corregir.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {corregir.isPending
                  ? `Actualizando ${hechos} de ${elegidas.length}`
                  : `Actualizar ${elegidas.length} equipos`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
