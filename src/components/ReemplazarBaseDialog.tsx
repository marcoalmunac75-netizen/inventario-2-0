import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DatabaseBackup, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { leerArchivo, type HojaCruda } from "@/lib/leer-excel";
import {
  CAMPOS, ETIQUETAS, adivinarMapeo, construirHoja, detectarEncabezado, prepararReemplazo, texto, type Campo, type Mapeo,
} from "@/lib/importar";
import { usePuedeCargarArchivos } from "@/lib/permisos";
import { descargarCsv, useInventory, useReemplazarInventario } from "@/lib/inventory";

const CONFIRMAR = "REEMPLAZAR";
const selectCls = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

export function ReemplazarBaseDialog() {
  const puedeCargar = usePuedeCargarArchivos();
  const [open, setOpen] = useState(false);
  const [hojas, setHojas] = useState<HojaCruda[]>([]);
  const [archivo, setArchivo] = useState("");
  const [hojaIdx, setHojaIdx] = useState(0);
  const [filaEnc, setFilaEnc] = useState(1);
  const [mapeo, setMapeo] = useState<Mapeo>({});
  const [paso, setPaso] = useState<"archivo" | "mapeo" | "confirmar">("archivo");
  const [texto2, setTexto2] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const actuales = useInventory();
  const reemplazar = useReemplazarInventario();

  const hoja = useMemo(() => {
    const h = hojas[hojaIdx];
    return h ? construirHoja(h.nombre, h.grid, filaEnc) : null;
  }, [hojas, hojaIdx, filaEnc]);

  const resultado = useMemo(() => {
    if (!hoja) return null;
    try { return prepararReemplazo(hoja, mapeo); } catch { return null; }
  }, [hoja, mapeo]);

  const reset = () => {
    setHojas([]); setArchivo(""); setHojaIdx(0); setMapeo({}); setPaso("archivo"); setTexto2("");
  };

  const elegirHoja = (lista: HojaCruda[], i: number) => {
    const h = lista[i];
    if (!h) return;
    const enc = detectarEncabezado(h.grid);
    setHojaIdx(i); setFilaEnc(enc);
    setMapeo(adivinarMapeo(construirHoja(h.nombre, h.grid, enc).encabezados));
  };

  const onFile = async (f: File | undefined) => {
    if (!puedeCargar) return;
    if (!f) return;
    setLeyendo(true);
    try {
      const lista = await leerArchivo(f);
      const pref = Math.max(0, lista.findIndex((h) => /inventario/i.test(h.nombre)));
      setHojas(lista); setArchivo(f.name); elegirHoja(lista, pref); setPaso("mapeo");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo leer el archivo");
    } finally { setLeyendo(false); }
  };

  const ejecutar = () => {
    if (!resultado) return;
    const fecha = new Date().toISOString().slice(0, 10);
    descargarCsv(actuales, `respaldo-inventario-${fecha}.csv`);
    reemplazar.mutate(resultado.filas, {
      onSuccess: (r) => {
        toast.success(`Inventario reemplazado: ${r.nuevos} activos cargados. Respaldo N° ${r.respaldo_id} de ${r.anteriores} activos guardado.`);
        setOpen(false); reset();
      },
      onError: (e) => toast.error(`No se reemplazó nada: ${e.message}`),
    });
  };

  // Solo la cuenta autorizada puede cargar archivos (ver lib/permisos.ts).
  if (!puedeCargar) return null;

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><DatabaseBackup className="h-4 w-4" />Reemplazar base de datos</Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reemplazar base de datos</DialogTitle>
            <DialogDescription>
              Carga un Excel nuevo para reemplazar todos los activos del inventario. Usuarios, contraseñas y permisos no cambian.
            </DialogDescription>
          </DialogHeader>

          {paso === "archivo" && (
            <div className="space-y-2">
              <Label htmlFor="archivo-reemplazo">Archivo Excel (.xlsx)</Label>
              <Input id="archivo-reemplazo" type="file" accept=".xlsx,.xls,.csv" disabled={leyendo} onChange={(e) => onFile(e.target.files?.[0])} />
              {leyendo && <p className="text-sm text-muted-foreground">Leyendo archivo…</p>}
            </div>
          )}

          {paso === "mapeo" && hoja && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="text-sm"><span className="text-muted-foreground">Archivo:</span> <b>{archivo}</b></div>
                <div>
                  <Label htmlFor="hoja-sel">Hoja</Label>
                  <select id="hoja-sel" className={selectCls} value={hojaIdx} onChange={(e) => elegirHoja(hojas, +e.target.value)}>
                    {hojas.map((h, i) => <option key={h.nombre} value={i}>{h.nombre} ({h.grid.length} filas)</option>)}
                  </select>
                </div>
                <div>
                  <Label htmlFor="fila-enc">Fila de encabezados</Label>
                  <Input id="fila-enc" type="number" min={1} value={filaEnc} onChange={(e) => setFilaEnc(Math.max(1, +e.target.value || 1))} />
                </div>
              </div>

              <div>
                <h3 className="mb-2 font-semibold">Relacionar columnas</h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {CAMPOS.map((c: Campo) => (
                    <div key={c}>
                      <Label htmlFor={`map-${c}`} className="text-xs">{ETIQUETAS[c]}</Label>
                      <select
                        id={`map-${c}`}
                        className={selectCls}
                        value={mapeo[c] ?? -1}
                        onChange={(e) => {
                          const n = +e.target.value;
                          setMapeo((m) => { const x = { ...m }; if (n < 0) delete x[c]; else x[c] = n; return x; });
                        }}
                      >
                        <option value={-1}>— No cargar —</option>
                        {hoja.encabezados.map((h, i) => <option key={i} value={i}>{h || `Columna ${i + 1}`}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {resultado && (
                <div className="panel">
                  <p className="mb-2 text-sm">
                    Se cargarán <b>{resultado.filas.length}</b> activos
                    {resultado.duplicados > 0 && <> · {resultado.duplicados} duplicados descartados</>}
                    {resultado.invalidas > 0 && <> · {resultado.invalidas} filas sin datos identificables</>}
                    . Hoy hay <b>{actuales.length}</b>.
                  </p>
                  <div className="max-h-64 overflow-auto">
                    <table className="w-full text-xs">
                      <thead><tr className="text-left text-muted-foreground"><th className="p-1">ID</th><th className="p-1">Tipo</th><th className="p-1">Marca / Modelo</th><th className="p-1">Serie</th><th className="p-1">Usuario</th><th className="p-1">Estado</th><th className="p-1">Empresa</th></tr></thead>
                      <tbody className="divide-y">
                        {resultado.filas.slice(0, 50).map((f, i) => (
                          <tr key={i}>
                            <td className="p-1">{f.id || "(nuevo)"}</td><td className="p-1">{f.tipo}</td>
                            <td className="p-1">{texto([f.marca, f.modelo].join(" "))}</td><td className="p-1">{f.serie}</td>
                            <td className="p-1">{f.usuario}</td><td className="p-1">{f.estado}</td><td className="p-1">{f.empresa}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {resultado.filas.length > 50 && <p className="p-1 text-xs text-muted-foreground">Mostrando 50 de {resultado.filas.length}.</p>}
                  </div>
                </div>
              )}
            </div>
          )}

          {paso === "confirmar" && resultado && (
            <div className="space-y-3 text-sm">
              <p>Se borrarán los <b>{actuales.length}</b> activos actuales y se cargarán <b>{resultado.filas.length}</b> desde <b>{archivo}</b>.</p>
              <p>Antes se guarda un respaldo en la base y se descarga una copia CSV en tu equipo. El historial de cambios se conserva.</p>
              <Label htmlFor="confirmar-txt">Escribe <b>{CONFIRMAR}</b> para confirmar</Label>
              <Input id="confirmar-txt" value={texto2} onChange={(e) => setTexto2(e.target.value)} autoComplete="off" />
            </div>
          )}

          <DialogFooter>
            {paso === "mapeo" && (
              <>
                <Button variant="outline" onClick={reset}><Upload className="h-4 w-4" />Otro archivo</Button>
                <Button disabled={!resultado?.filas.length} onClick={() => setPaso("confirmar")}>Continuar</Button>
              </>
            )}
            {paso === "confirmar" && (
              <>
                <Button variant="outline" onClick={() => setPaso("mapeo")}>Volver</Button>
                <Button variant="destructive" disabled={texto2.trim().toUpperCase() !== CONFIRMAR || reemplazar.isPending} onClick={ejecutar}>
                  {reemplazar.isPending ? "Reemplazando…" : "Reemplazar inventario"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
