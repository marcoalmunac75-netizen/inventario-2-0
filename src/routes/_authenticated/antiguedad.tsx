import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, FileDown } from "lucide-react";
import { PageTitle, StatCard } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  edadDe,
  grupo,
  resumir,
  TEXTO_TRAMO,
  TRAMOS,
  tramoDe,
  VIDA_UTIL,
  type Edad,
  type Grupo,
  type Tramo,
} from "@/lib/antiguedad";
import { descargarCsv, hoyArchivo } from "@/lib/exportar";
import { formatFecha, useInventory } from "@/lib/inventory";
import { TIPOS_COMPUTADOR } from "@/lib/renovacion";

export const Route = createFileRoute("/_authenticated/antiguedad")({
  head: () => ({
    meta: [
      { title: "Antigüedad del parque · Inventario TI" },
      { name: "description", content: "Edad estimada de los equipos por empresa, área y tipo." },
    ],
  }),
  component: Antiguedad,
});

const COLOR: Record<Tramo, string> = {
  "0-2": "bg-success",
  "2-4": "bg-primary",
  "4-6": "bg-warning",
  "6+": "bg-destructive",
  "sin-fecha": "bg-muted-foreground/25",
};

type Agrupar = "empresa" | "area" | "tipo" | "ubicacion";
const TEXTO_AGRUPAR: Record<Agrupar, string> = {
  empresa: "Empresa",
  area: "Área",
  tipo: "Tipo",
  ubicacion: "Ubicación",
};
const COMPUTADORES = "__computadores";
const TODOS = "__todos";

function Antiguedad() {
  const list = useInventory();
  const [equipos, setEquipos] = useState(COMPUTADORES);
  const [agrupar, setAgrupar] = useState<Agrupar>("empresa");
  const [aniosGarantia, setAniosGarantia] = useState(3);

  const tipos = useMemo(() => [...new Set(list.map((a) => a.tipo).filter(Boolean))].sort(), [list]);
  const edades = useMemo(() => {
    // El parque son los equipos en uso o disponibles: los dados de baja no cuentan.
    const filtrados = list
      .filter((a) => a.estado.toUpperCase() !== "BAJA")
      .filter((a) =>
        equipos === TODOS
          ? true
          : equipos === COMPUTADORES
            ? TIPOS_COMPUTADOR.includes(a.tipo.toUpperCase()) || a.tipo.toUpperCase() === "NOTEBOOK"
            : a.tipo === equipos,
      );
    return filtrados.map((a) => edadDe(a, aniosGarantia));
  }, [list, equipos, aniosGarantia]);

  const total = grupo("Total", edades);
  const grupos = resumir(edades, (e) => e.activo[agrupar]);
  const masViejos = edades
    .filter((e) => e.anios !== null)
    .sort((a, b) => b.anios! - a.anios!)
    .slice(0, 15);
  const porGarantia = edades.filter((e) => e.base === "garantia").length;
  const porEntrega = edades.filter((e) => e.base === "entrega").length;
  const nombreEquipos =
    equipos === TODOS
      ? "todos los equipos"
      : equipos === COMPUTADORES
        ? "computadores"
        : equipos.toLowerCase();

  const pdf = () => {
    const anterior = document.title;
    document.title = `Antiguedad del parque ${hoyArchivo()}`;
    window.print();
    document.title = anterior;
  };
  const csv = () =>
    descargarCsv(
      `antiguedad-parque-${hoyArchivo()}.csv`,
      [
        "ID",
        "Tipo",
        "Marca",
        "Modelo",
        "Serie",
        "Usuario",
        "Área",
        "Empresa",
        "Compra estimada",
        "Estimada con",
        "Años",
        "Tramo",
      ],
      edades.map((e) => [
        e.activo.id,
        e.activo.tipo,
        e.activo.marca,
        e.activo.modelo,
        e.activo.serie,
        e.activo.usuario,
        e.activo.area,
        e.activo.empresa,
        e.compra ?? "",
        e.base === "garantia"
          ? `Garantía menos ${aniosGarantia} años`
          : e.base === "entrega"
            ? "Fecha de entrega"
            : "",
        e.anios === null ? "" : String(e.anios).replace(".", ","),
        TEXTO_TRAMO[tramoDe(e.anios)],
      ]),
    );

  return (
    <>
      <PageTitle
        title="Antigüedad del parque"
        subtitle={`Edad estimada de ${nombreEquipos}, por ${TEXTO_AGRUPAR[agrupar].toLowerCase()}`}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button onClick={pdf}>
              <FileDown className="h-4 w-4" /> Exportar a PDF
            </Button>
            <Button variant="outline" onClick={csv}>
              <Download className="h-4 w-4" /> Exportar a Excel (CSV)
            </Button>
          </div>
        }
      />

      <div className="panel mb-4 grid gap-3 sm:grid-cols-3 print:hidden">
        <div className="grid gap-1.5">
          <Label>Equipos</Label>
          <Select value={equipos} onValueChange={setEquipos}>
            <SelectTrigger aria-label="Equipos">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={COMPUTADORES}>
                Computadores (notebook, PC, mini PC, servidor)
              </SelectItem>
              <SelectItem value={TODOS}>Todos los equipos</SelectItem>
              {tipos.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Agrupar por</Label>
          <Select value={agrupar} onValueChange={(v) => setAgrupar(v as Agrupar)}>
            <SelectTrigger aria-label="Agrupar por">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(TEXTO_AGRUPAR) as Agrupar[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {TEXTO_AGRUPAR[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Años de garantía al comprar</Label>
          <Select value={String(aniosGarantia)} onValueChange={(v) => setAniosGarantia(Number(v))}>
            <SelectTrigger aria-label="Años de garantía al comprar">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[1, 2, 3, 4, 5].map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n} {n === 1 ? "año" : "años"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 print:grid-cols-5">
        <StatCard
          label="Edad promedio"
          value={total.promedio === null ? "—" : `${String(total.promedio).replace(".", ",")} años`}
          hint={`${total.conFecha} de ${total.total} con fecha`}
        />
        <StatCard
          label={TEXTO_TRAMO["0-2"]}
          value={total.tramos["0-2"]}
          hint="Equipos recientes"
          tone="success"
        />
        <StatCard label={TEXTO_TRAMO["2-4"]} value={total.tramos["2-4"]} hint="En su vida útil" />
        <StatCard
          label={`${VIDA_UTIL} años o más`}
          value={total.cumplidos}
          hint="Cumplieron su vida útil"
          tone="destructive"
        />
        <StatCard
          label="Sin fecha"
          value={total.tramos["sin-fecha"]}
          hint="Sin garantía ni fecha de entrega"
        />
      </div>

      <div className="panel mb-4">
        <h2 className="mb-2 font-semibold">Distribución por antigüedad</h2>
        <Barra g={total} alta />
        <Leyenda />
      </div>

      <div className="panel mb-4 overflow-x-auto">
        <h2 className="mb-3 font-semibold">Por {TEXTO_AGRUPAR[agrupar].toLowerCase()}</h2>
        <table className="w-full min-w-[720px] text-sm print:min-w-0 print:text-xs">
          <thead className="text-left text-xs uppercase text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 pr-2">{TEXTO_AGRUPAR[agrupar]}</th>
              <th className="px-2 py-2 text-right">Equipos</th>
              <th className="px-2 py-2 text-right">Edad promedio</th>
              <th className="px-2 py-2 text-right">{VIDA_UTIL}+ años</th>
              <th className="w-[40%] py-2 pl-2">Distribución</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <tr key={g.nombre} className="break-inside-avoid border-b last:border-0">
                <td className="py-2 pr-2 font-medium">{g.nombre}</td>
                <td className="px-2 py-2 text-right tabular-nums">{g.total}</td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {g.promedio === null ? "—" : `${String(g.promedio).replace(".", ",")} años`}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">
                  <span className={g.cumplidos ? "font-semibold text-destructive" : ""}>
                    {g.cumplidos}
                  </span>
                  {g.conFecha > 0 && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      ({Math.round((g.cumplidos / g.conFecha) * 100)}%)
                    </span>
                  )}
                </td>
                <td className="py-2 pl-2">
                  <Barra g={g} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel mb-4 overflow-x-auto break-before-page">
        <h2 className="mb-3 font-semibold">Los {masViejos.length} equipos más antiguos</h2>
        <table className="w-full min-w-[720px] text-sm print:min-w-0 print:text-xs">
          <thead className="text-left text-xs uppercase text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 pr-2">Equipo</th>
              <th className="px-2 py-2">Usuario / área</th>
              <th className="px-2 py-2">Empresa</th>
              <th className="px-2 py-2">Compra estimada</th>
              <th className="py-2 pl-2 text-right">Años</th>
            </tr>
          </thead>
          <tbody>
            {masViejos.map((e) => (
              <FilaEquipo key={e.activo.id} e={e} />
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-muted-foreground">
        El inventario no guarda la fecha de compra, así que se estima. En {porGarantia} equipos se
        usó el término de garantía menos {aniosGarantia} {aniosGarantia === 1 ? "año" : "años"}; en{" "}
        {porEntrega}, la fecha de entrega al usuario (el equipo tiene al menos esa edad). Los
        equipos dados de baja no se incluyen. Los {total.tramos["sin-fecha"]} equipos sin ninguna de
        las dos fechas no se cuentan en la edad promedio: puedes completarlas en{" "}
        <Link to="/calidad" className="text-primary underline print:no-underline">
          Calidad de datos
        </Link>{" "}
        o con la planilla de garantías.
      </p>
    </>
  );
}

function Barra({ g, alta }: { g: Grupo; alta?: boolean }) {
  if (g.total === 0) return <div className="text-xs text-muted-foreground">Sin equipos</div>;
  return (
    <div
      className={`flex w-full overflow-hidden rounded ${alta ? "h-6" : "h-3"}`}
      role="img"
      aria-label={TRAMOS.map((t) => `${TEXTO_TRAMO[t]}: ${g.tramos[t]}`).join(", ")}
    >
      {TRAMOS.map((t) =>
        g.tramos[t] ? (
          <div
            key={t}
            className={`${COLOR[t]} flex items-center justify-center text-[10px] font-semibold ${t === "sin-fecha" ? "text-foreground/70" : "text-white"} print:[print-color-adjust:exact]`}
            style={{ width: `${(g.tramos[t] / g.total) * 100}%` }}
            title={`${TEXTO_TRAMO[t]}: ${g.tramos[t]}`}
          >
            {alta && g.tramos[t] / g.total > 0.06 ? g.tramos[t] : ""}
          </div>
        ) : null,
      )}
    </div>
  );
}

function Leyenda() {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {TRAMOS.map((t) => (
        <span key={t} className="flex items-center gap-1.5">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-sm ${COLOR[t]} print:[print-color-adjust:exact]`}
          />
          {TEXTO_TRAMO[t]}
        </span>
      ))}
    </div>
  );
}

function FilaEquipo({ e }: { e: Edad }) {
  const a = e.activo;
  return (
    <tr className="break-inside-avoid border-b last:border-0">
      <td className="py-2 pr-2">
        <Link
          to="/equipo/$id"
          params={{ id: a.id }}
          className="font-mono text-xs text-primary hover:underline"
        >
          {a.id}
        </Link>{" "}
        {a.tipo} {a.marca} {a.modelo}
      </td>
      <td className="px-2 py-2">{[a.usuario, a.area].filter(Boolean).join(" · ") || "—"}</td>
      <td className="px-2 py-2">{a.empresa || "—"}</td>
      <td className="px-2 py-2 tabular-nums">
        {e.compra ? formatFecha(e.compra) : "—"}
        <div className="text-xs text-muted-foreground">
          {e.base === "garantia" ? "por garantía" : "por entrega"}
        </div>
      </td>
      <td className="py-2 pl-2 text-right font-semibold tabular-nums">
        {String(e.anios).replace(".", ",")}
      </td>
    </tr>
  );
}
