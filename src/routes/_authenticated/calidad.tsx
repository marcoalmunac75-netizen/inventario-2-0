import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { PageTitle } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useIsAdmin } from "@/lib/auth";
import {
  CON_HISTORIAL,
  REGLAS,
  REGLAS_POR_DEFECTO,
  agruparPorActivo,
  modeloIgualMarca,
  revisarCalidad,
  seriesRepetidas,
  type Correccion,
  type Regla,
} from "@/lib/calidad";
import { ETIQUETAS } from "@/lib/importar";
import { useCorregirActivos, useInventory } from "@/lib/inventory";

export const Route = createFileRoute("/_authenticated/calidad")({
  head: () => ({
    meta: [
      { title: "Calidad de datos · Inventario TI" },
      {
        name: "description",
        content:
          "Detecta y corrige valores inconsistentes del inventario antes de usarlos en reportes.",
      },
    ],
  }),
  component: Calidad,
});

function Calidad() {
  const list = useInventory();
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const correcciones = useMemo(() => revisarCalidad(list), [list]);
  const repetidas = useMemo(() => seriesRepetidas(list), [list]);
  const igualMarca = useMemo(() => modeloIgualMarca(list), [list]);
  const [activas, setActivas] = useState<Set<Regla>>(() => new Set(REGLAS_POR_DEFECTO));
  const [progreso, setProgreso] = useState(0);
  const corregir = useCorregirActivos();

  const porRegla = useMemo(() => {
    const g = Object.fromEntries(Object.keys(REGLAS).map((r) => [r, [] as Correccion[]])) as Record<
      Regla,
      Correccion[]
    >;
    for (const c of correcciones) g[c.regla].push(c);
    return g;
  }, [correcciones]);

  const elegidas = correcciones.filter((c) => activas.has(c.regla));
  const grupos = agruparPorActivo(elegidas);
  const conHistorial = elegidas.filter((c) => CON_HISTORIAL.includes(c.campo)).length;

  const toggle = (r: Regla, on: boolean) =>
    setActivas((s) => {
      const n = new Set(s);
      if (on) n.add(r);
      else n.delete(r);
      return n;
    });

  const aplicar = () => {
    setProgreso(0);
    corregir.mutate(
      { grupos, onProgreso: setProgreso },
      {
        onSuccess: ({ corregidos, fallidos }) => {
          if (fallidos.length)
            toast.error(
              `${corregidos} equipos corregidos; fallaron ${fallidos.length}: ${fallidos.slice(0, 5).join(", ")}`,
            );
          else toast.success(`${elegidas.length} correcciones aplicadas en ${corregidos} equipos`);
        },
        onError: () => toast.error("No se pudieron aplicar las correcciones"),
      },
    );
  };

  return (
    <>
      <PageTitle
        title="Calidad de datos"
        subtitle="Valores inconsistentes que conviene unificar antes de usar los reportes"
      />

      {correcciones.length === 0 ? (
        <div className="panel flex items-center gap-3 text-sm">
          <CheckCircle2 className="h-5 w-5 text-success" /> No hay correcciones pendientes. Los
          datos están consistentes.
        </div>
      ) : (
        <div className="panel">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Correcciones automáticas</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Elige qué tipos aplicar y revisa cada cambio. Solo se corrige la forma de escribir:
                ningún dato se borra.
              </p>
            </div>
            {isAdmin && (
              <Button onClick={aplicar} disabled={!elegidas.length || corregir.isPending}>
                {corregir.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Corrigiendo {progreso}/
                    {grupos.length}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" /> Aplicar {elegidas.length} correcciones
                  </>
                )}
              </Button>
            )}
          </div>

          <ul className="mt-4 space-y-2">
            {(Object.keys(REGLAS) as Regla[])
              .filter((r) => porRegla[r].length > 0)
              .map((r) => (
                <li key={r} className="rounded-lg border">
                  <div className="flex items-start gap-3 p-3">
                    <Checkbox
                      className="mt-0.5"
                      checked={activas.has(r)}
                      disabled={!isAdmin}
                      onCheckedChange={(v) => toggle(r, v === true)}
                      aria-label={REGLAS[r].titulo}
                    />
                    <details className="min-w-0 flex-1">
                      <summary className="cursor-pointer">
                        <span className="font-medium">{REGLAS[r].titulo}</span>{" "}
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">
                          {porRegla[r].length}
                        </span>
                        <div className="text-xs text-muted-foreground">{REGLAS[r].detalle}</div>
                      </summary>
                      <ul className="mt-2 max-h-64 space-y-0.5 overflow-y-auto font-mono text-xs">
                        {porRegla[r].map((c) => (
                          <li key={`${c.id}-${c.campo}`}>
                            <Link
                              to="/historial"
                              search={{ id: c.id.trim() }}
                              className="text-primary hover:underline"
                            >
                              {c.id}
                            </Link>{" "}
                            <span className="text-muted-foreground">
                              {ETIQUETAS[c.campo as keyof typeof ETIQUETAS] ?? c.campo}:
                            </span>{" "}
                            "{c.antes}" → "{c.despues}"
                          </li>
                        ))}
                      </ul>
                    </details>
                  </div>
                </li>
              ))}
          </ul>

          {isAdmin && conHistorial > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {conHistorial} de estas correcciones son de estado, usuario, área, responsable,
              ubicación o empresa: quedarán anotadas en el historial de cada equipo.
            </p>
          )}
          {!isAdmin && (
            <p className="mt-3 text-xs text-muted-foreground">
              Solo un administrador puede aplicar las correcciones.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <h2 className="font-semibold">N° de serie repetido ({repetidas.length})</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Dos registros con la misma serie suelen ser el mismo equipo anotado dos veces, o un
            error al copiar la serie. Revísalos y corrige o elimina el que sobre.
          </p>
          <ul className="mt-3 divide-y text-sm">
            {repetidas.map((g) => (
              <li key={g[0]!.id} className="py-2">
                <div className="font-mono text-xs text-muted-foreground">
                  Serie {g[0]!.serie.trim()}
                </div>
                {g.map((a) => (
                  <div key={a.id}>
                    <Link
                      to="/historial"
                      search={{ id: a.id.trim() }}
                      className="font-mono text-xs text-primary hover:underline"
                    >
                      {a.id}
                    </Link>{" "}
                    · {a.tipo} {a.marca} {a.modelo} · {a.usuario || "sin usuario"}
                  </div>
                ))}
              </li>
            ))}
            {repetidas.length === 0 && (
              <li className="py-4 text-center text-muted-foreground">No hay series repetidas.</li>
            )}
          </ul>
        </div>

        <div className="panel">
          <h2 className="font-semibold">Modelo igual a la marca ({igualMarca.length})</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            El modelo real no está registrado. Búscalo en la etiqueta del equipo.
          </p>
          <ul className="mt-3 divide-y text-sm">
            {igualMarca.map((a) => (
              <li key={a.id} className="py-2">
                <Link
                  to="/historial"
                  search={{ id: a.id.trim() }}
                  className="font-mono text-xs text-primary hover:underline"
                >
                  {a.id}
                </Link>{" "}
                · {a.tipo} · marca "{a.marca}", modelo "{a.modelo}" · {a.usuario || "sin usuario"}
              </li>
            ))}
            {igualMarca.length === 0 && (
              <li className="py-4 text-center text-muted-foreground">Ninguno.</li>
            )}
          </ul>
        </div>
      </div>
    </>
  );
}
