import {
  sumarMeses,
  cuotasPorAnio,
  calendarioCuotas,
  montoCuotas,
  textoCuotas,
  type Contrato,
  type EstadoCuotas,
} from "@/lib/leasing";
import { formatFecha } from "@/lib/inventory";

/** Avance de las cuotas en poco espacio: barra, próxima y última, y totales por año. */
export function ResumenCuotas({ contrato: c, plan }: { contrato: Contrato; plan: EstadoCuotas }) {
  const quedan = plan.total - plan.actual;
  const datos: [string, string, string][] = [
    ...(quedan > 0
      ? [
          [
            "Próxima",
            formatFecha(sumarMeses(plan.primera, plan.actual)),
            `Cuota ${plan.actual + 1}`,
          ] as [string, string, string],
        ]
      : []),
    ["Última", formatFecha(plan.ultima), `Cuota ${plan.total}`],
    ["Por venir", montoCuotas(c, quedan), quedan === 1 ? "1 cuota" : `${quedan} cuotas`],
    ["Total", montoCuotas(c, plan.total), plan.total === 1 ? "1 cuota" : `${plan.total} cuotas`],
  ];
  return (
    <div className="mb-3 max-w-3xl rounded-lg border bg-card p-3 text-xs">
      <div className="flex items-center gap-3">
        <span className="shrink-0 font-medium">{textoCuotas(plan)}</span>
        <div
          role="progressbar"
          aria-label="Avance de las cuotas"
          aria-valuemin={0}
          aria-valuemax={plan.total}
          aria-valuenow={plan.actual}
          className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${(plan.actual / plan.total) * 100}%` }}
          />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {datos.map(([t, v, d]) => (
          <div key={t}>
            <dt className="text-muted-foreground">{t}</dt>
            <dd className="font-medium tabular-nums">{v}</dd>
            <dd className="text-muted-foreground">{d}</dd>
          </div>
        ))}
      </dl>
      <details className="mt-3">
        <summary className="cursor-pointer text-primary hover:underline">
          Ver cuotas por año
        </summary>
        <ul className="mt-1 divide-y">
          {cuotasPorAnio(plan).map((a) => (
            <li key={a.anio}>
              <details>
                <summary className="flex cursor-pointer items-center justify-between gap-3 py-1.5 tabular-nums hover:bg-muted/50">
                  <span className="w-12 font-medium">{a.anio}</span>
                  <span className="flex-1 text-muted-foreground">
                    {a.desde === a.hasta ? `Cuota ${a.desde}` : `Cuotas ${a.desde} a ${a.hasta}`}
                  </span>
                  <span className="font-medium">{montoCuotas(c, a.hasta - a.desde + 1)}</span>
                </summary>
                <p className="pb-2 pl-12 leading-relaxed text-muted-foreground">
                  {calendarioCuotas(plan)
                    .slice(a.desde - 1, a.hasta)
                    .map((q) => `${q.n}: ${formatFecha(q.fecha).slice(0, 5)}`)
                    .join(" · ")}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
