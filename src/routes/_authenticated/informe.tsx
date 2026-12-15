import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { FileDown, Search } from "lucide-react";
import { PageTitle } from "@/components/AppHeader";
import { FirmaPad } from "@/components/FirmaPad";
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
import { Textarea } from "@/components/ui/textarea";
import { useProfile } from "@/lib/auth";
import { sinDato } from "@/lib/calidad";
import { formatFechaHora, tituloEvento, useEventos } from "@/lib/eventos";
import { diasHasta, estadoGarantia, hoyISO, terminoGarantia } from "@/lib/garantia";
import { formatFecha, useInventory, type Activo } from "@/lib/inventory";
import { TIPOS_COMPUTADOR } from "@/lib/renovacion";

export const Route = createFileRoute("/_authenticated/informe")({
  head: () => ({
    meta: [
      { title: "Informe de equipo · Inventario TI" },
      {
        name: "description",
        content:
          "Ficha e historial de un equipo en PDF, también como informe para reclamo de garantía.",
      },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { id?: string; tipo?: TipoDoc } => ({
    ...(typeof s["id"] === "string" && s["id"] ? { id: s["id"] } : {}),
    ...(s["tipo"] === "garantia" || s["tipo"] === "ficha" ? { tipo: s["tipo"] } : {}),
  }),
  component: Informe,
});

type TipoDoc = "ficha" | "garantia";
const TITULOS: Record<TipoDoc, string> = {
  ficha: "FICHA DE EQUIPO",
  garantia: "INFORME PARA RECLAMO DE GARANTÍA",
};

const ddmmaaaa = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
};
const dato = (v: string | undefined) => (v && !sinDato(v) ? v : "");

function Informe() {
  const list = useInventory();
  const { id, tipo } = Route.useSearch();
  const navigate = useNavigate({ from: "/informe" });
  const { user } = Route.useRouteContext();
  const profile = useProfile(user.id);
  const activo = useMemo(() => list.find((a) => a.id === id) ?? null, [list, id]);

  return (
    <>
      <div className="print:hidden">
        <PageTitle
          title="Informe de equipo"
          subtitle="Ficha e historial en PDF, o informe para reclamar la garantía al proveedor"
        />
      </div>
      {!activo ? (
        <Elegir
          list={list}
          buscado={id}
          onElegir={(a) => navigate({ search: (s) => ({ ...s, id: a.id }) })}
        />
      ) : (
        <Documento
          key={activo.id}
          activo={activo}
          tipoInicial={tipo ?? "ficha"}
          autor={profile?.full_name || user.email || ""}
        />
      )}
    </>
  );
}

function Elegir({
  list,
  buscado,
  onElegir,
}: {
  list: Activo[];
  buscado: string | undefined;
  onElegir: (a: Activo) => void;
}) {
  const [q, setQ] = useState("");
  const res = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return list
      .filter((a) =>
        [a.id, a.serie, a.usuario, a.marca, a.modelo].some((v) => v.toLowerCase().includes(s)),
      )
      .slice(0, 12);
  }, [list, q]);
  return (
    <div className="panel mx-auto max-w-xl">
      {buscado && list.length > 0 && (
        <p className="mb-3 text-sm text-destructive">No existe el activo {buscado}.</p>
      )}
      <Label htmlFor="inf-buscar">¿De qué equipo?</Label>
      <div className="relative mt-1.5">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="inf-buscar"
          className="pl-9"
          placeholder="ID, serie, usuario, modelo…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
      </div>
      <ul className="mt-3 divide-y">
        {res.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="w-full px-1 py-2.5 text-left hover:bg-muted/60"
              onClick={() => onElegir(a)}
            >
              <div className="font-mono text-xs">{a.id}</div>
              <div className="text-sm">
                {a.tipo} · {a.marca} {a.modelo}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {a.usuario || "Sin usuario"} · {a.serie || "sin serie"}
              </div>
            </button>
          </li>
        ))}
        {q.trim() && res.length === 0 && (
          <li className="py-6 text-center text-sm text-muted-foreground">Sin coincidencias</li>
        )}
      </ul>
    </div>
  );
}

function Documento({
  activo: a,
  tipoInicial,
  autor: autorPorDefecto,
}: {
  activo: Activo;
  tipoInicial: TipoDoc;
  autor: string;
}) {
  const eventos = useEventos(a.id);
  const [tipo, setTipo] = useState<TipoDoc>(tipoInicial);
  const [proveedor, setProveedor] = useState("");
  const [caso, setCaso] = useState("");
  const [deteccion, setDeteccion] = useState(hoyISO);
  const [falla, setFalla] = useState("");
  const [diagnostico, setDiagnostico] = useState("");
  const [conHistorial, setConHistorial] = useState(true);
  const [conRed, setConRed] = useState(tipoInicial === "ficha");
  const [autor, setAutor] = useState(autorPorDefecto);
  const hoy = hoyISO();

  useEffect(() => {
    if (autorPorDefecto) setAutor((v) => v || autorPorDefecto);
  }, [autorPorDefecto]);
  const cambiarTipo = (t: TipoDoc) => {
    setTipo(t);
    // Para un documento que sale de la empresa, por defecto sin IP ni MAC.
    setConRed(t === "ficha");
  };

  const t = terminoGarantia(a.garantia);
  const eg = estadoGarantia(a.garantia, hoy);
  const dias = t ? diasHasta(t, hoy) : 0;
  const garantiaTexto = t
    ? `${formatFecha(t)} · ${eg === "vencida" ? `vencida hace ${-dias} días` : eg === "por-vencer" ? `vigente, vence en ${dias} días` : `vigente (quedan ${dias} días)`}`
    : dato(a.garantia) || "Sin información";
  const enGarantia = !!t && dias >= 0;
  const esComputador = TIPOS_COMPUTADOR.includes(a.tipo.toUpperCase());
  const empresa = dato(a.empresa);
  const numero = `${tipo === "garantia" ? "RG" : "FE"}-${hoy.replaceAll("-", "")}-${a.id}`;

  const descargar = () => {
    const anterior = document.title;
    document.title = `${tipo === "garantia" ? "Reclamo garantia" : "Ficha"} ${a.id} ${hoy}`;
    window.print();
    document.title = anterior;
  };

  const filas = (pares: [string, string][]) => pares.filter(([, v]) => v);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] print:block">
      <div className="panel h-fit space-y-3 print:hidden">
        <div className="grid gap-1.5">
          <Label>Documento</Label>
          <Select value={tipo} onValueChange={(v) => cambiarTipo(v as TipoDoc)}>
            <SelectTrigger aria-label="Tipo de documento">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ficha">Ficha del equipo</SelectItem>
              <SelectItem value="garantia">Informe para reclamo de garantía</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {tipo === "garantia" && (
          <>
            {!enGarantia && (
              <p className="rounded-md bg-warning/15 p-2 text-xs text-warning">
                {t
                  ? `La garantía venció el ${formatFecha(t)}.`
                  : "Este equipo no tiene fecha de término de garantía registrada."}{" "}
                Revisa antes de enviar el reclamo.
              </p>
            )}
            <Campo
              id="i-prov"
              label="Proveedor o servicio técnico"
              value={proveedor}
              onChange={setProveedor}
              placeholder="Ej. Dell Chile"
            />
            <Campo id="i-caso" label="N° de caso o ticket" value={caso} onChange={setCaso} />
            <div className="grid gap-1.5">
              <Label htmlFor="i-det">Fecha en que se detectó la falla</Label>
              <Input
                id="i-det"
                type="date"
                value={deteccion}
                onChange={(e) => setDeteccion(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="i-falla">Descripción de la falla</Label>
              <Textarea
                id="i-falla"
                rows={4}
                value={falla}
                onChange={(e) => setFalla(e.target.value)}
                placeholder="Qué pasa, desde cuándo, cómo se reproduce…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="i-diag">Diagnóstico y pruebas realizadas</Label>
              <Textarea
                id="i-diag"
                rows={3}
                value={diagnostico}
                onChange={(e) => setDiagnostico(e.target.value)}
                placeholder="Ej. Se probó con otro cargador; el equipo no enciende."
              />
            </div>
          </>
        )}

        <Campo id="i-autor" label="Elaborado por" value={autor} onChange={setAutor} />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={conHistorial} onCheckedChange={(v) => setConHistorial(v === true)} />
          Incluir historial de cambios
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={conRed} onCheckedChange={(v) => setConRed(v === true)} />
          Incluir datos de red (IP y MAC)
        </label>
        <Button className="w-full" onClick={descargar}>
          <FileDown className="h-4 w-4" /> Descargar PDF
        </Button>
        <p className="text-xs text-muted-foreground">
          En la ventana de impresión elige <strong>"Guardar como PDF"</strong>.
        </p>
        <Link
          to="/equipo/$id"
          params={{ id: a.id }}
          className="block text-xs text-primary underline"
        >
          Volver a la ficha de {a.id}
        </Link>
      </div>

      <article className="acta-doc rounded-xl border bg-white p-8 text-[13px] leading-relaxed text-slate-900 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
          <div>
            <div className="text-xs uppercase tracking-wide text-slate-500">
              {empresa ? `${empresa} · ` : ""}Gerencia de Informática
            </div>
            <h2 className="text-lg font-bold">{TITULOS[tipo]}</h2>
          </div>
          <div className="text-right text-xs">
            <div>
              N° <span className="font-mono">{numero}</span>
            </div>
            <div>Emitido: {ddmmaaaa(hoy)}</div>
          </div>
        </header>

        {tipo === "garantia" && (proveedor || caso) && (
          <p className="mt-3">
            {proveedor && (
              <>
                <span className="text-slate-500">Para: </span>
                <b>{proveedor}</b>
              </>
            )}
            {proveedor && caso && " · "}
            {caso && (
              <>
                <span className="text-slate-500">N° de caso: </span>
                <b>{caso}</b>
              </>
            )}
          </p>
        )}

        <Seccion n={1} titulo="Identificación del equipo">
          <Tabla
            filas={filas([
              ["Tipo", a.tipo],
              ["Marca", a.marca],
              ["Modelo", a.modelo],
              ["N° de serie", dato(a.serie) || "Sin información"],
              ["ID inventario", a.id],
              ["N° de inventario", dato(a.nInventario)],
            ])}
          />
        </Seccion>

        <Seccion n={2} titulo="Garantía">
          <Tabla
            filas={filas([
              ["Término de garantía", garantiaTexto],
              ["Fecha de entrega al usuario", a.fechaEntrega ? formatFecha(a.fechaEntrega) : ""],
            ])}
          />
        </Seccion>

        {tipo === "garantia" && (
          <Seccion n={3} titulo="Falla reportada">
            <Tabla filas={filas([["Detectada el", ddmmaaaa(deteccion)]])} />
            <p className="mt-2 whitespace-pre-wrap">{falla.trim() || "—"}</p>
            {diagnostico.trim() && (
              <>
                <h4 className="mt-3 font-medium">Diagnóstico y pruebas realizadas</h4>
                <p className="whitespace-pre-wrap">{diagnostico.trim()}</p>
              </>
            )}
          </Seccion>
        )}

        <Seccion n={tipo === "garantia" ? 4 : 3} titulo="Asignación y estado actual">
          <Tabla
            filas={filas([
              ["Estado", a.estado],
              ["Usuario", dato(a.usuario)],
              ["Área", dato(a.area)],
              ["Ubicación", dato(a.ubicacion)],
              ["Responsable", dato(a.responsable)],
            ])}
          />
        </Seccion>

        {(esComputador || conRed) && (
          <Seccion n={tipo === "garantia" ? 5 : 4} titulo="Características técnicas">
            <Tabla
              filas={filas([
                ...(esComputador
                  ? ([
                      ["Sistema operativo", dato(a.so)],
                      ["RAM", dato(a.ram) ? `${a.ram} GB` : ""],
                      ["Disco", dato(a.disco) ? `${a.disco} GB` : ""],
                    ] as [string, string][])
                  : []),
                ...(conRed
                  ? ([
                      ["IP", dato(a.ip)],
                      ["MAC", dato(a.mac)],
                    ] as [string, string][])
                  : []),
              ])}
            />
            {dato(a.observaciones) && (
              <p className="mt-2">
                <span className="text-slate-500">Observaciones: </span>
                {a.observaciones}
              </p>
            )}
          </Seccion>
        )}

        {conHistorial && (
          <section className="mt-4">
            <h3 className="mb-1 font-semibold">Historial de cambios</h3>
            {eventos.isLoading ? (
              <p className="text-slate-500">Cargando…</p>
            ) : eventos.isError ? (
              <p className="text-slate-500">No se pudo leer el historial.</p>
            ) : (eventos.data ?? []).length === 0 ? (
              <p className="text-slate-500">
                Sin cambios registrados desde que se lleva el historial.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-400 text-slate-500">
                    <th className="w-32 py-1 pr-2 font-medium">Fecha</th>
                    <th className="py-1 pr-2 font-medium">Cambio</th>
                    <th className="py-1 font-medium">Registrado por</th>
                  </tr>
                </thead>
                <tbody>
                  {(eventos.data ?? []).map((e) => (
                    <tr
                      key={e.id}
                      className="break-inside-avoid border-b border-slate-200 align-top"
                    >
                      <td className="py-1 pr-2 tabular-nums">{formatFechaHora(e.creado_at)}</td>
                      <td className="py-1 pr-2">{tituloEvento(e)}</td>
                      <td className="py-1">{e.usuario_email || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        <section className="mt-8 grid grid-cols-2 gap-8 break-inside-avoid">
          <FirmaPad label="Gerencia de Informática" nombre={autor} />
          <div className="self-end text-xs text-slate-500">
            Documento generado desde el Inventario TI el {formatFechaHora(new Date().toISOString())}
            . Los datos corresponden al registro a esa fecha.
          </div>
        </section>
      </article>
    </div>
  );
}

function Seccion({
  n,
  titulo,
  children,
}: {
  n: number;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-4 break-inside-avoid">
      <h3 className="mb-1 font-semibold">
        {n}. {titulo}
      </h3>
      {children}
    </section>
  );
}

function Tabla({ filas }: { filas: [string, string][] }) {
  return (
    <table className="w-full border-collapse text-left">
      <tbody>
        {filas.map(([k, v]) => (
          <tr key={k} className="border-b border-slate-200">
            <th className="w-48 py-1 pr-3 font-normal text-slate-500">{k}</th>
            <td className="py-1">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Campo({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? ""}
      />
    </div>
  );
}
