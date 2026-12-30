import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2, Paperclip, Plus, Trash2, X } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { mismaSerie } from "@/lib/importar";
import { distinct, EMPRESAS, formatFecha, TIPOS, useInventory } from "@/lib/inventory";
import {
  cuotaPesos,
  errorArchivo,
  estadoCuotas,
  formatPeso,
  MAX_ARCHIVO,
  MAX_CUOTAS,
  formatMonto,
  leerMonto,
  MONEDAS,
  OPCIONES,
  useGuardarLeasing,
  type ArchivoLeasing,
  type Contrato,
  type EquipoLeasing,
  type Moneda,
} from "@/lib/leasing";

export const equipoVacio = (): EquipoLeasing => ({
  tipo: "NOTEBOOK",
  marca: "",
  modelo: "",
  serie: "",
  empresa: "",
  usuario: "",
  area: "",
  ubicacion: "SANTIAGO",
  garantia: "",
});

export const contratoVacio = (): Contrato => ({
  id: null,
  proveedor: "",
  numero: "",
  empresa: EMPRESAS[0],
  inicio: "",
  termino: "",
  cuota: 0,
  moneda: "CLP",
  valor_uf: null,
  cuotas: 48,
  primera_cuota: null,
  opcion: "POR DEFINIR",
  observaciones: "",
  equipos: [equipoVacio()],
  archivos: [],
});

/** Una fila cuenta como equipo si trae marca, modelo o serie; las demás se ignoran. La serie es obligatoria. */
const conDatos = (e: EquipoLeasing) => !!(e.marca.trim() || e.modelo.trim() || e.serie.trim());

const CAMPOS = [
  ["marca", "Marca"],
  ["modelo", "Modelo"],
  ["serie", "N° de serie *"],
  ["usuario", "Usuario asignado"],
  ["area", "Área"],
  ["ubicacion", "Ubicación"],
] as const;

export function LeasingDialog({
  contrato,
  proveedores,
  onClose,
}: {
  contrato: Contrato | null;
  proveedores: string[];
  onClose: () => void;
}) {
  const [form, setForm] = useState<Contrato>(contratoVacio);
  const [cuota, setCuota] = useState("");
  const [valorUf, setValorUf] = useState("");
  const [cuotas, setCuotas] = useState("");
  const [nuevos, setNuevos] = useState<File[]>([]);
  const [quitar, setQuitar] = useState<ArchivoLeasing[]>([]);
  const inputArchivo = useRef<HTMLInputElement>(null);
  const inventario = useInventory();
  const usuarios = useMemo(() => distinct(inventario, "usuario"), [inventario]);
  const guardar = useGuardarLeasing();

  useEffect(() => {
    if (!contrato) return;
    setForm(contrato);
    setCuotas(contrato.cuotas ? String(contrato.cuotas) : "");
    setNuevos([]);
    setQuitar([]);
    setCuota(contrato.id === null ? "" : String(contrato.cuota).replace(".", ","));
    setValorUf(contrato.valor_uf ? String(contrato.valor_uf).replace(".", ",") : "");
  }, [contrato]);

  const set = <K extends keyof Contrato>(k: K, v: Contrato[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const setEquipo = (i: number, k: keyof EquipoLeasing, v: string) =>
    setForm((f) => ({ ...f, equipos: f.equipos.map((e, j) => (j === i ? { ...e, [k]: v } : e)) }));
  const monto = leerMonto(cuota);
  const uf = form.moneda === "UF" && valorUf.trim() ? leerMonto(valorUf) : null;
  const enPesos =
    monto !== null && uf ? cuotaPesos({ cuota: monto, moneda: "UF", valor_uf: uf }) : null;

  const numCuotas = /^\d+$/.test(cuotas.trim()) ? Number(cuotas) : null;
  const cuotasOk =
    !cuotas.trim() || (numCuotas !== null && numCuotas >= 1 && numCuotas <= MAX_CUOTAS);
  const plan = cuotasOk ? estadoCuotas({ ...form, cuotas: numCuotas }) : null;

  const adjuntar = (files: FileList | null) => {
    const ok: File[] = [];
    for (const f of Array.from(files ?? [])) {
      const e = errorArchivo(f);
      if (e) toast.error(e);
      else if (![...nuevos, ...ok].some((n) => n.name === f.name && n.size === f.size)) ok.push(f);
    }
    setNuevos((l) => [...l, ...ok]);
    // Permite volver a elegir el mismo archivo después de quitarlo.
    if (inputArchivo.current) inputArchivo.current.value = "";
  };
  const actuales = form.archivos.filter((a) => !quitar.includes(a));

  const enviar = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form.proveedor.trim()) return void toast.error("Falta el proveedor");
    if (!form.inicio || !form.termino)
      return void toast.error("Faltan las fechas de inicio y término");
    if (form.termino < form.inicio) return void toast.error("El término es anterior al inicio");
    if (monto === null) return void toast.error("La cuota mensual no es un monto válido");
    if (!cuotasOk)
      return void toast.error(`El número de cuotas debe estar entre 1 y ${MAX_CUOTAS}`);
    // Menos de $1.000 es casi seguro un punto o una coma mal puesta.
    if (form.moneda === "UF" && valorUf.trim() && (uf === null || uf < 1000))
      return void toast.error(
        "El valor de la UF no es válido. Escríbelo en pesos, por ejemplo 39.500,25",
      );
    const sinSerie = form.equipos.findIndex((e) => conDatos(e) && !e.serie.trim());
    if (sinSerie >= 0)
      return void toast.error(
        `Falta la serie del equipo ${sinSerie + 1}. Complétala o quita ese equipo.`,
      );
    const limpio = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();
    guardar.mutate(
      {
        nuevos,
        quitar,
        contrato: {
          ...form,
          proveedor: limpio(form.proveedor),
          numero: limpio(form.numero),
          observaciones: form.observaciones.trim(),
          cuota: monto,
          valor_uf: uf,
          cuotas: numCuotas,
          primera_cuota: form.primera_cuota || null,
          equipos: form.equipos
            .filter(conDatos)
            .map((e) => ({ ...e, empresa: e.empresa || form.empresa }))
            .map(
              (e) =>
                Object.fromEntries(
                  Object.entries(e).map(([k, v]) => [k, limpio(v)]),
                ) as unknown as EquipoLeasing,
            ),
        },
      },
      {
        onSuccess: ({ fallidos }) => {
          if (fallidos.length)
            toast.error(
              `El contrato se guardó, pero falló con: ${fallidos.join(", ")}. Edítalo para intentar de nuevo.`,
              { duration: 12000 },
            );
          else toast.success("Contrato guardado");
          onClose();
        },
        onError: (e) => toast.error(`No se pudo guardar: ${e.message}`),
      },
    );
  };

  return (
    <Dialog open={!!contrato} onOpenChange={(o) => !o && !guardar.isPending && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {contrato?.id === null ? "Nuevo contrato de leasing" : "Editar contrato de leasing"}
          </DialogTitle>
          <DialogDescription>
            La cuota es la del contrato completo, no la de cada equipo.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Campo id="l-proveedor" label="Proveedor *">
              <Input
                id="l-proveedor"
                list="l-proveedores"
                value={form.proveedor}
                onChange={(e) => set("proveedor", e.target.value)}
              />
            </Campo>
            <Campo id="l-numero" label="N° de contrato">
              <Input
                id="l-numero"
                value={form.numero}
                onChange={(e) => set("numero", e.target.value)}
              />
            </Campo>
            <Campo id="l-empresa" label="Empresa">
              <Lista
                id="l-empresa"
                value={form.empresa}
                opciones={EMPRESAS}
                onChange={(v) => set("empresa", v)}
              />
            </Campo>
            <Campo id="l-inicio" label="Inicio *">
              <Input
                id="l-inicio"
                type="date"
                value={form.inicio}
                onChange={(e) => set("inicio", e.target.value)}
              />
            </Campo>
            <Campo id="l-termino" label="Término *">
              <Input
                id="l-termino"
                type="date"
                min={form.inicio || undefined}
                value={form.termino}
                onChange={(e) => set("termino", e.target.value)}
              />
            </Campo>
            <Campo id="l-opcion" label="Al término">
              <Lista
                id="l-opcion"
                value={form.opcion}
                opciones={OPCIONES}
                onChange={(v) => set("opcion", v)}
              />
            </Campo>
            <Campo id="l-cuota" label="Cuota mensual *">
              <div className="flex gap-2">
                <Input
                  id="l-cuota"
                  inputMode="decimal"
                  placeholder={form.moneda === "CLP" ? "Ej. 1.250.000" : "Ej. 12,50"}
                  value={cuota}
                  onChange={(e) => setCuota(e.target.value)}
                />
                <div className="w-24 shrink-0">
                  <Lista
                    id="l-moneda"
                    ariaLabel="Moneda"
                    value={form.moneda}
                    opciones={MONEDAS}
                    onChange={(v) => set("moneda", v as Moneda)}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {cuota && monto !== null ? `Se guardará ${formatMonto(monto, form.moneda)}. ` : ""}
                Usa siempre el mismo criterio, neta o con IVA.
              </p>
            </Campo>
            {form.moneda === "UF" && (
              <Campo id="l-uf" label="Valor fijo de la UF ($)">
                <Input
                  id="l-uf"
                  inputMode="decimal"
                  placeholder="Ej. 39.500,25"
                  value={valorUf}
                  onChange={(e) => setValorUf(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {enPesos !== null
                    ? `La cuota queda fija en ${formatMonto(enPesos, "CLP")} al mes.`
                    : "Con este valor la cuota en pesos no cambia. Si lo dejas vacío, se muestra solo en UF."}
                </p>
              </Campo>
            )}
            <Campo id="l-cuotas" label="Número de cuotas">
              <Input
                id="l-cuotas"
                inputMode="numeric"
                placeholder="Ej. 48"
                value={cuotas}
                onChange={(e) => setCuotas(e.target.value)}
              />
              {plan && (
                <p className="text-xs text-muted-foreground">
                  Última cuota: {formatFecha(plan.ultima)}.
                  {form.termino && plan.ultima > form.termino && (
                    <span className="text-warning"> Es posterior al término del contrato.</span>
                  )}
                </p>
              )}
            </Campo>
            <Campo id="l-primera" label="Fecha de la primera cuota">
              <Input
                id="l-primera"
                type="date"
                value={form.primera_cuota ?? ""}
                onChange={(e) => set("primera_cuota", e.target.value || null)}
              />
              <p className="text-xs text-muted-foreground">
                Si la dejas vacía, se usa la fecha de inicio.
              </p>
            </Campo>
            <div className={form.moneda === "UF" ? "sm:col-span-2" : "sm:col-span-2 lg:col-span-3"}>
              <Campo id="l-obs" label="Observaciones">
                <Textarea
                  id="l-obs"
                  rows={2}
                  value={form.observaciones}
                  onChange={(e) => set("observaciones", e.target.value)}
                />
              </Campo>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-semibold">
              Archivos del contrato ({actuales.length + nuevos.length})
            </h3>
            {actuales.length + nuevos.length > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {actuales.map((a) => (
                  <Adjunto
                    key={a.id}
                    nombre={a.nombre}
                    detalle={formatPeso(a.tamano)}
                    onQuitar={() => setQuitar((l) => [...l, a])}
                  />
                ))}
                {nuevos.map((f, i) => (
                  <Adjunto
                    key={`n${i}`}
                    nombre={f.name}
                    detalle={`${formatPeso(f.size)} · se sube al guardar`}
                    onQuitar={() => setNuevos((l) => l.filter((_, j) => j !== i))}
                  />
                ))}
              </ul>
            )}
            <input
              ref={inputArchivo}
              type="file"
              multiple
              className="hidden"
              aria-label="Archivos del contrato"
              onChange={(e) => adjuntar(e.target.files)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={guardar.isPending}
                onClick={() => inputArchivo.current?.click()}
              >
                <Paperclip className="h-4 w-4" /> Adjuntar archivo
              </Button>
              <span className="text-xs text-muted-foreground">
                PDF, Word, Excel, imagen u otro formato. Hasta {formatPeso(MAX_ARCHIVO)} cada uno.
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="font-semibold">Equipos ({form.equipos.filter(conDatos).length})</h3>
            {form.equipos.map((eq, i) => {
              const ya = mismaSerie(inventario, eq.serie);
              return (
                <div key={i} className="rounded-lg border p-3">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <Campo id={`l-tipo-${i}`} label="Tipo">
                      <Lista
                        id={`l-tipo-${i}`}
                        value={eq.tipo}
                        opciones={TIPOS}
                        onChange={(v) => setEquipo(i, "tipo", v)}
                      />
                    </Campo>
                    <Campo id={`l-empresa-${i}`} label="Empresa">
                      <Lista
                        id={`l-empresa-${i}`}
                        value={eq.empresa || form.empresa}
                        opciones={EMPRESAS}
                        onChange={(v) => setEquipo(i, "empresa", v)}
                      />
                    </Campo>
                    {CAMPOS.map(([k, t]) => (
                      <Campo key={k} id={`l-${k}-${i}`} label={t}>
                        <Input
                          id={`l-${k}-${i}`}
                          list={k === "usuario" ? "l-usuarios" : undefined}
                          value={eq[k]}
                          onChange={(e) => setEquipo(i, k, e.target.value)}
                        />
                      </Campo>
                    ))}
                    <Campo id={`l-garantia-${i}`} label="Garantía hasta">
                      <Input
                        id={`l-garantia-${i}`}
                        type="date"
                        value={eq.garantia}
                        onChange={(e) => setEquipo(i, "garantia", e.target.value)}
                      />
                    </Campo>
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={`Quitar equipo ${i + 1}`}
                        onClick={() =>
                          setForm((f) => ({ ...f, equipos: f.equipos.filter((_, j) => j !== i) }))
                        }
                      >
                        <Trash2 className="h-4 w-4" /> Quitar
                      </Button>
                    </div>
                  </div>
                  {ya.length > 0 && (
                    <p className="mt-2 text-xs text-warning">
                      Esta serie también está en el inventario como {ya.map((a) => a.id).join(", ")}
                      .
                    </p>
                  )}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setForm((f) => {
                  // El siguiente equipo parte con los datos que suelen repetirse.
                  const u = f.equipos.at(-1);
                  const base = equipoVacio();
                  return {
                    ...f,
                    equipos: [
                      ...f.equipos,
                      u
                        ? {
                            ...base,
                            tipo: u.tipo,
                            marca: u.marca,
                            modelo: u.modelo,
                            empresa: u.empresa,
                            garantia: u.garantia,
                            ubicacion: u.ubicacion,
                          }
                        : base,
                    ],
                  };
                })
              }
            >
              <Plus className="h-4 w-4" /> Agregar equipo
            </Button>
          </div>

          <datalist id="l-proveedores">
            {proveedores.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <datalist id="l-usuarios">
            {usuarios.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={guardar.isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardar.isPending}>
              {guardar.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{" "}
              {guardar.isPending && nuevos.length ? "Subiendo archivos…" : "Guardar contrato"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Adjunto({
  nombre,
  detalle,
  onQuitar,
}: {
  nombre: string;
  detalle: string;
  onQuitar: () => void;
}) {
  return (
    <li className="flex items-center gap-2 px-3 py-2">
      <FileText className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate" title={nombre}>
        {nombre}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{detalle}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Quitar ${nombre}`}
        onClick={onQuitar}
      >
        <X className="h-4 w-4" />
      </Button>
    </li>
  );
}

export function Campo({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

export function Lista({
  id,
  value,
  opciones,
  onChange,
  ariaLabel,
}: {
  id: string;
  value: string;
  opciones: readonly string[];
  onChange: (v: string) => void;
  ariaLabel?: string;
}) {
  const todas = !value || opciones.includes(value) ? opciones : [value, ...opciones];
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label={ariaLabel}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {todas.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
