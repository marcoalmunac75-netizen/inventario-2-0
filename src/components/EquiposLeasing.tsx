import { Link } from "@tanstack/react-router";
import { ddmmaaaa } from "@/components/ActasGuardadas";
import { useActas } from "@/lib/actas";
import { diasHasta, estadoGarantia, hoyISO } from "@/lib/garantia";
import { mismaSerie } from "@/lib/importar";
import { formatFecha, useInventory } from "@/lib/inventory";
import { idLeasing, type EquipoLeasing } from "@/lib/leasing";

/** Equipos de un contrato, con su garantía y la última acta de entrega (se asocia por la serie). */
export function EquiposLeasing({
  equipos,
  isAdmin,
}: {
  equipos: EquipoLeasing[];
  isAdmin: boolean;
}) {
  const inventario = useInventory();
  // Las actas tienen RUT y firmas: solo las ven los administradores.
  const { data: actas } = useActas(undefined, isAdmin);
  const titulos = [
    "Equipo",
    "Serie",
    "Empresa",
    "Usuario asignado",
    "Garantía hasta",
    ...(isAdmin ? ["Acta de entrega"] : []),
  ];
  return (
    <table className="w-full text-xs">
      <thead className="text-left text-muted-foreground">
        <tr>
          {titulos.map((t) => (
            <th key={t} className="py-1 pr-3 font-medium">
              {t}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {equipos.map((eq, i) => {
          const ids = eq.serie
            ? [...mismaSerie(inventario, eq.serie).map((a) => a.id), idLeasing(eq.serie)]
            : [];
          const acta = actas?.find((a) => ids.includes(a.activoId));
          return (
            <tr key={i} className="align-top">
              <td className="py-1.5 pr-3 font-medium">
                {eq.tipo} {eq.marca} {eq.modelo}
              </td>
              <td className="py-1.5 pr-3 font-mono">{eq.serie || "sin serie"}</td>
              <td className="py-1.5 pr-3">{eq.empresa || "—"}</td>
              <td className="py-1.5 pr-3">
                {eq.usuario || "Sin asignar"}
                <span className="block text-muted-foreground">
                  {[eq.area, eq.ubicacion].filter(Boolean).join(" · ")}
                </span>
              </td>
              <td className="py-1.5 pr-3">
                <Garantia fecha={eq.garantia} />
              </td>
              {isAdmin && (
                <td className="py-1.5">
                  {acta && (
                    <Link
                      to="/acta"
                      search={{ guardada: acta.id }}
                      className="block text-primary underline"
                    >
                      Ver acta {ddmmaaaa(acta.fecha)}
                    </Link>
                  )}
                  {acta && (
                    <span className="block text-muted-foreground">
                      {acta.recibe}
                      {!acta.firmada && " · Falta firma"}
                    </span>
                  )}
                  {ids.length ? (
                    <Link
                      to="/acta"
                      search={{ id: ids[0]! }}
                      className="block text-primary underline"
                    >
                      {acta ? "Hacer otra" : "Hacer acta"}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">Falta la serie</span>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Garantia({ fecha }: { fecha: string }) {
  const hoy = hoyISO();
  const e = estadoGarantia(fecha, hoy);
  if (e === "sin-fecha") return <span className="text-muted-foreground">Sin fecha</span>;
  return (
    <>
      {formatFecha(fecha)}
      <span
        className={`block ${e === "vencida" ? "text-destructive" : e === "por-vencer" ? "text-warning" : "text-success"}`}
      >
        {e === "vencida"
          ? "Vencida"
          : e === "por-vencer"
            ? `Vence en ${diasHasta(fecha, hoy)} días`
            : "Vigente"}
      </span>
    </>
  );
}
