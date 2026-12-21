import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Mail } from "lucide-react";
import { PageTitle } from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/lib/auth";
import type { Evento } from "@/lib/eventos";
import { useUltimasLecturas } from "@/lib/impresoras-vivo";
import { useInventory } from "@/lib/inventory";
import { useEventosEntre } from "@/lib/movimientos";
import { armarResumen } from "@/lib/resumen";
import { enviarResumenAhora } from "@/lib/resumen.functions";

export const Route = createFileRoute("/_authenticated/resumen-semanal")({
  head: () => ({
    meta: [
      { title: "Resumen semanal · Inventario TI" },
      { name: "description", content: "Vista previa y envío del resumen semanal por correo." },
    ],
  }),
  component: ResumenSemanal,
});

const PEDIDO_LOVABLE =
  "Crea un cron job semanal, los lunes a las 8:30 hora de Chile (America/Santiago), " +
  "que haga POST a la ruta /api/public/resumen-semanal de esta app.";

function ResumenSemanal() {
  const list = useInventory();
  const { user } = Route.useRouteContext();
  const isAdmin = useIsAdmin(user.id);
  const [ahora] = useState(() => new Date());
  const desde = useMemo(() => new Date(ahora.getTime() - 7 * 86_400_000).toISOString(), [ahora]);
  const eventos = useEventosEntre(desde, ahora.toISOString());
  const lecturas = useUltimasLecturas();
  const enPrestamo = useMemo(
    () => list.filter((a) => /^PR[EÉ]STAMO$/i.test(a.estado.trim())).map((a) => a.id),
    [list],
  );
  const eventosPrestamo = useQuery({
    queryKey: ["eventos-prestamo", enPrestamo.join(",")],
    enabled: enPrestamo.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activo_eventos")
        .select("*")
        .eq("campo", "estado")
        .in("activo_id", enPrestamo);
      if (error) throw error;
      return (data ?? []) as Evento[];
    },
  });
  const enviar = useServerFn(enviarResumenAhora);
  const [enviando, setEnviando] = useState(false);

  const listo =
    list.length > 0 && eventos.isSuccess && (enPrestamo.length === 0 || eventosPrestamo.isSuccess);
  const resumen = useMemo(
    () =>
      listo
        ? armarResumen({
            activos: list,
            eventosSemana: eventos.data ?? [],
            eventosPrestamo: eventosPrestamo.data ?? [],
            lecturas: lecturas.data ?? [],
            ahora,
            url: window.location.origin,
          })
        : null,
    [listo, list, eventos.data, eventosPrestamo.data, lecturas.data, ahora],
  );

  const enviarAhora = async () => {
    setEnviando(true);
    try {
      const r = await enviar({ data: { origen: window.location.origin } });
      if (r.enviado) toast.success("Resumen enviado a tu correo");
      else toast.error(`No se envió: ${r.motivo ?? "error desconocido"}`);
    } catch {
      toast.error("No se pudo enviar el resumen");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <PageTitle
        title="Resumen semanal"
        subtitle="Garantías por vencer, préstamos, impresoras con problemas y movimientos de los últimos 7 días"
        action={
          isAdmin && (
            <Button onClick={enviarAhora} disabled={enviando}>
              <Mail className="h-4 w-4" /> {enviando ? "Enviando…" : "Enviarme el resumen ahora"}
            </Button>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="panel overflow-hidden p-0">
          <div className="border-b px-4 py-2 text-sm">
            <span className="text-muted-foreground">Asunto: </span>
            <b>{resumen?.asunto ?? "…"}</b>
          </div>
          {resumen ? (
            <iframe
              title="Vista previa del correo"
              srcDoc={`<!doctype html><meta charset="utf-8"><base target="_blank"><body style="margin:16px">${resumen.html}</body>`}
              className="h-[720px] w-full bg-white"
              sandbox="allow-popups"
            />
          ) : (
            <div className="p-8 text-center text-muted-foreground">Preparando la vista previa…</div>
          )}
        </div>

        <div className="space-y-4">
          <div className="panel">
            <h2 className="mb-2 flex items-center gap-2 font-semibold">
              <CalendarClock className="h-4 w-4" /> Envío automático cada lunes
            </h2>
            <p className="text-sm text-muted-foreground">
              El correo se envía a <b>{"marco.almuna@grupocabal.cl"}</b> (el mismo destinatario de
              las alertas) cuando una tarea programada llama a la dirección{" "}
              <code>/api/public/resumen-semanal</code>. Esa dirección exige una clave secreta: nadie
              más puede gatillar el correo.
            </p>
            <h3 className="mt-3 text-sm font-semibold">Opción recomendada: Lovable</h3>
            <p className="text-sm text-muted-foreground">Pídele a Lovable, una sola vez:</p>
            <p className="mt-1 rounded bg-muted p-2 text-xs">{PEDIDO_LOVABLE}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() =>
                navigator.clipboard.writeText(PEDIDO_LOVABLE).then(
                  () => toast.success("Texto copiado"),
                  () => toast.error("No se pudo copiar"),
                )
              }
            >
              Copiar el pedido
            </Button>
            <h3 className="mt-3 text-sm font-semibold">Alternativa: Cloudflare</h3>
            <p className="text-sm text-muted-foreground">
              Un Worker gratuito con cron llama a esa dirección cada lunes. Los pasos están en{" "}
              <code>RESUMEN-SEMANAL-CLOUDFLARE.md</code> del repositorio.
            </p>
          </div>
          {resumen && (
            <div className="panel text-sm">
              <h2 className="mb-2 font-semibold">Esta semana</h2>
              <ul className="space-y-1">
                <li>
                  Garantías por vencer o recién vencidas: <b>{resumen.conteo.garantias}</b>
                </li>
                <li>
                  Préstamos de 30 días o más: <b>{resumen.conteo.prestamos}</b>
                </li>
                <li>
                  Impresoras con problemas: <b>{resumen.conteo.impresoras}</b>
                </li>
                <li>
                  Movimientos: <b>{resumen.conteo.movimientos}</b>
                </li>
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
