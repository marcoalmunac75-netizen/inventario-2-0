import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Printer, Search } from "lucide-react";
import { CodigoQr } from "@/components/CodigoQr";
import { PageTitle } from "@/components/AppHeader";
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
import { sinDato } from "@/lib/calidad";
import { distinct, useInventory, type Activo } from "@/lib/inventory";
import { URL_PUBLICA, urlFicha } from "@/lib/qr";

export const Route = createFileRoute("/_authenticated/etiquetas")({
  head: () => ({
    meta: [
      { title: "Etiquetas QR · Inventario TI" },
      {
        name: "description",
        content:
          "Imprime etiquetas con código QR que abren la ficha de cada equipo desde el celular.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { ids?: string } =>
    typeof s["ids"] === "string" && s["ids"] ? { ids: s["ids"] } : {},
  component: Etiquetas,
});

type Formato = "hoja-30" | "hoja-10" | "rollo";

/** Medidas en mm. Hojas carta (215,9 × 279,4 mm) con etiquetas autoadhesivas estándar. */
const FORMATOS: Record<
  Formato,
  {
    nombre: string;
    detalle: string;
    ancho: number;
    alto: number;
    porHoja: number;
    cols: number;
    margenSup: number;
    margenLat: number;
    sepCol: number;
  }
> = {
  "hoja-30": {
    nombre: "Hoja carta · 30 etiquetas",
    detalle: "66,7 × 25,4 mm (tipo Avery 5160)",
    ancho: 66.7,
    alto: 25.4,
    porHoja: 30,
    cols: 3,
    margenSup: 12.7,
    margenLat: 4.8,
    sepCol: 3.2,
  },
  "hoja-10": {
    nombre: "Hoja carta · 10 etiquetas grandes",
    detalle: "101,6 × 50,8 mm (tipo Avery 5163)",
    ancho: 101.6,
    alto: 50.8,
    porHoja: 10,
    cols: 2,
    margenSup: 12.7,
    margenLat: 4.0,
    sepCol: 4.7,
  },
  rollo: {
    nombre: "Impresora de etiquetas (rollo)",
    detalle: "50 × 25 mm, una por etiqueta",
    ancho: 50,
    alto: 25,
    porHoja: 1,
    cols: 1,
    margenSup: 0,
    margenLat: 0,
    sepCol: 0,
  },
};

function Etiquetas() {
  const list = useInventory();
  const { ids } = Route.useSearch();
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState("todos");
  const [ubicacion, setUbicacion] = useState("todas");
  const [formato, setFormato] = useState<Formato>("hoja-30");
  const [sel, setSel] = useState<Set<string>>(
    () =>
      new Set(
        (ids ?? "")
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
      ),
  );

  const filtrados = useMemo(() => {
    const s = q.trim().toLowerCase();
    return list.filter(
      (a) =>
        (tipo === "todos" || a.tipo === tipo) &&
        (ubicacion === "todas" || a.ubicacion === ubicacion) &&
        (!s ||
          [a.id, a.serie, a.usuario, a.area, a.marca, a.modelo].some((v) =>
            v.toLowerCase().includes(s),
          )),
    );
  }, [list, q, tipo, ubicacion]);

  const elegidos = list.filter((a) => sel.has(a.id));
  const f = FORMATOS[formato];
  const hojas: Activo[][] = [];
  for (let i = 0; i < elegidos.length; i += f.porHoja) hojas.push(elegidos.slice(i, i + f.porHoja));

  const toggle = (id: string, on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const todosFiltrados = filtrados.length > 0 && filtrados.every((a) => sel.has(a.id));

  const imprimir = () => {
    const anterior = document.title;
    document.title = `Etiquetas QR ${elegidos.length} equipos`;
    window.print();
    document.title = anterior;
  };

  // Tamaño de página para la impresión: hoja carta sin márgenes (las etiquetas traen los suyos) o el rollo.
  const pagina = formato === "rollo" ? `${f.ancho}mm ${f.alto}mm` : "letter";

  return (
    <>
      <style>{`@media print { @page { size: ${pagina}; margin: 0; } }`}</style>
      <div className="print:hidden">
        <PageTitle
          title="Etiquetas QR"
          subtitle="Al escanear la etiqueta con el celular se abre la ficha del equipo"
          action={
            <Button onClick={imprimir} disabled={!elegidos.length}>
              <Printer className="h-4 w-4" /> Imprimir {elegidos.length} etiquetas
            </Button>
          }
        />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
          <div className="panel">
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="ID, serie, usuario, área, modelo…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label="Buscar equipos"
                />
              </div>
              <Select value={tipo} onValueChange={setTipo}>
                <SelectTrigger className="sm:w-44" aria-label="Tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los tipos</SelectItem>
                  {distinct(list, "tipo").map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={ubicacion} onValueChange={setUbicacion}>
                <SelectTrigger className="sm:w-44" aria-label="Ubicación">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas las ubicaciones</SelectItem>
                  {distinct(list, "ubicacion").map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={todosFiltrados}
                  onCheckedChange={(v) =>
                    setSel((s) => {
                      const n = new Set(s);
                      for (const a of filtrados) {
                        if (v === true) n.add(a.id);
                        else n.delete(a.id);
                      }
                      return n;
                    })
                  }
                />
                Seleccionar los {filtrados.length} de la lista
              </label>
              {sel.size > 0 && (
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() => setSel(new Set())}
                >
                  Quitar selección ({sel.size})
                </button>
              )}
            </div>

            <ul className="mt-2 max-h-[28rem] divide-y overflow-y-auto">
              {filtrados.map((a) => (
                <li key={a.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-1 py-2 hover:bg-muted/50">
                    <Checkbox
                      checked={sel.has(a.id)}
                      onCheckedChange={(v) => toggle(a.id, v === true)}
                    />
                    <span className="w-20 shrink-0 font-mono text-xs">{a.id}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {a.tipo} · {a.marca} {a.modelo}
                      <span className="text-muted-foreground"> · {a.usuario || "sin usuario"}</span>
                    </span>
                  </label>
                </li>
              ))}
              {filtrados.length === 0 && (
                <li className="py-8 text-center text-sm text-muted-foreground">
                  Sin coincidencias
                </li>
              )}
            </ul>
          </div>

          <div className="panel h-fit space-y-3 text-sm">
            <div className="grid gap-1.5">
              <Label>Formato</Label>
              <Select value={formato} onValueChange={(v) => setFormato(v as Formato)}>
                <SelectTrigger aria-label="Formato de etiqueta">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(FORMATOS) as Formato[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {FORMATOS[k].nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{f.detalle}</p>
            </div>
            <p>
              <b>{elegidos.length}</b> etiquetas
              {formato !== "rollo" && elegidos.length > 0 && (
                <>
                  {" "}
                  en <b>{hojas.length}</b> {hojas.length === 1 ? "hoja" : "hojas"}
                </>
              )}
              .
            </p>
            <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">Al imprimir</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>
                  Escala <b>100 %</b> o "Tamaño real" (no "Ajustar a la página").
                </li>
                <li>Márgenes: "Ninguno" o "Predeterminado".</li>
                <li>
                  Prueba primero en una hoja normal y ponla sobre la de etiquetas, a contraluz, para
                  revisar que calce.
                </li>
              </ul>
            </div>
            <p className="break-all text-xs text-muted-foreground">
              Los QR abren {URL_PUBLICA}/equipo/… y piden iniciar sesión: sin cuenta no se ven los
              datos.
            </p>
          </div>
        </div>

        {elegidos.length > 0 && <h2 className="mb-2 mt-6 font-semibold">Vista previa</h2>}
      </div>

      {/* Hojas a tamaño real: esto es lo único que se imprime */}
      <div className="space-y-6 overflow-x-auto print:space-y-0 print:overflow-visible">
        {formato === "rollo"
          ? elegidos.map((a) => (
              <div
                key={a.id}
                className="etiqueta-rollo mx-auto bg-white shadow print:shadow-none"
                style={{ width: `${f.ancho}mm`, height: `${f.alto}mm` }}
              >
                <Etiqueta a={a} formato={formato} />
              </div>
            ))
          : hojas.map((h, i) => (
              <div
                key={i}
                className="hoja-etiquetas mx-auto bg-white shadow print:shadow-none"
                style={{
                  width: "215.9mm",
                  height: "279.4mm",
                  padding: `${f.margenSup}mm ${f.margenLat}mm 0`,
                  display: "grid",
                  gridTemplateColumns: `repeat(${f.cols}, ${f.ancho}mm)`,
                  gridAutoRows: `${f.alto}mm`,
                  columnGap: `${f.sepCol}mm`,
                  alignContent: "start",
                }}
              >
                {h.map((a) => (
                  <Etiqueta key={a.id} a={a} formato={formato} />
                ))}
              </div>
            ))}
      </div>
    </>
  );
}

function Etiqueta({ a, formato }: { a: Activo; formato: Formato }) {
  const grande = formato === "hoja-10";
  const serie = a.serie && !sinDato(a.serie) ? a.serie : "";
  return (
    <div
      className="flex h-full items-center overflow-hidden text-black outline outline-1 outline-dashed outline-slate-300 print:outline-none"
      style={{ padding: grande ? "3mm" : "1.5mm", gap: grande ? "3mm" : "1.8mm" }}
    >
      <CodigoQr
        texto={urlFicha(a.id)}
        titulo={`QR de ${a.id}`}
        className="h-full w-auto shrink-0"
      />
      <div className="min-w-0 leading-tight">
        <div
          style={{ fontSize: grande ? "8pt" : "5.5pt" }}
          className="uppercase tracking-wide text-slate-600"
        >
          Inventario TI
        </div>
        <div style={{ fontSize: grande ? "18pt" : "11pt" }} className="font-mono font-bold">
          {a.id}
        </div>
        <div style={{ fontSize: grande ? "9pt" : "6pt" }} className="truncate">
          {a.tipo} · {a.marca} {a.modelo}
        </div>
        {serie && (
          <div style={{ fontSize: grande ? "8pt" : "5.5pt" }} className="truncate text-slate-600">
            S/N {serie}
          </div>
        )}
        {grande && a.usuario && !sinDato(a.usuario) && (
          <div style={{ fontSize: "8pt" }} className="truncate text-slate-600">
            {a.usuario}
          </div>
        )}
      </div>
    </div>
  );
}
