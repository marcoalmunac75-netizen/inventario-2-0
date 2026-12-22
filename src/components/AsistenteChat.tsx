import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { agenteInventario } from "@/lib/agente-inventario.functions";

type Msg = { rol: "user" | "assistant"; texto: string };

/** Preguntas de un clic que se muestran al abrir el chat. */
const RAPIDAS = [
  "¿Cuántos notebooks hay por estado?",
  "¿Qué garantías vencen en los próximos 60 días?",
  "¿Qué equipos conviene renovar primero?",
  "¿Qué notebooks hay en bodega con 16 GB o más?",
  "¿Hay series repetidas o datos faltantes?",
  "¿Qué cambió esta semana y quién lo hizo?",
];

/** Convierte cada código ACT-XXXX en un link a la ficha del activo. */
function ConLinks({ texto }: { texto: string }) {
  const partes = texto.split(/(ACT-\d{3,5})/g);
  return (
    <>
      {partes.map((p, i) =>
        /^ACT-\d{3,5}$/.test(p) ? (
          <Link key={i} to="/historial" search={{ id: p }} className="font-mono font-medium text-primary underline">
            {p}
          </Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export function AsistenteChat() {
  const [abierto, setAbierto] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  const preguntar = useServerFn(agenteInventario);
  const m = useMutation({
    mutationFn: (mensajes: Msg[]) => preguntar({ data: { mensajes } }),
    onSuccess: (r) => setMsgs((p) => [...p, { rol: "assistant", texto: r.error ?? r.texto }]),
    onError: () => setMsgs((p) => [...p, { rol: "assistant", texto: "El asistente no pudo responder. Intenta de nuevo." }]),
  });

  // Con llaves: en Chrome nuevo scrollIntoView devuelve una promesa y React falla si el efecto la retorna.
  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [msgs, m.isPending]);

  const enviar = (pregunta = texto) => {
    const t = pregunta.trim();
    if (!t || m.isPending) return;
    const nuevos: Msg[] = [...msgs, { rol: "user", texto: t }];
    setMsgs(nuevos);
    setTexto("");
    m.mutate(nuevos.slice(-20));
  };

  return (
    <>
      {abierto && (
        <div role="dialog" aria-label="Asistente" className="fixed bottom-20 right-4 z-50 flex h-[min(560px,75vh)] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-xl">
          <div className="flex items-center justify-between bg-shell px-4 py-3 text-shell-foreground">
            <div className="flex items-center gap-2 font-semibold"><Bot className="h-4 w-4" /> Asistente</div>
            <button type="button" aria-label="Cerrar asistente" onClick={() => setAbierto(false)}><X className="h-4 w-4" /></button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {msgs.length === 0 && (
              <div className="space-y-3">
                <p className="text-muted-foreground">Pregúntame por el inventario, por ejemplo "¿qué equipo tiene Juan Soto?" o "historial de ACT-0005". También puedes partir con una de estas:</p>
                <div className="flex flex-col items-start gap-2">
                  {RAPIDAS.map((p) => (
                    <button key={p} type="button" onClick={() => enviar(p)} className="rounded-xl border border-primary/40 px-3 py-2 text-left text-primary hover:bg-primary/5">
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((x, i) => (
              <div key={i} className={x.rol === "user" ? "ml-8 rounded-xl bg-primary px-3 py-2 text-primary-foreground" : "mr-8 whitespace-pre-wrap rounded-xl bg-muted px-3 py-2"}>
                {x.rol === "assistant" ? <ConLinks texto={x.texto} /> : x.texto}
              </div>
            ))}
            {m.isPending && <div className="mr-8 flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Consultando…</div>}
            <div ref={fin} />
          </div>
          <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Pregunta al asistente" />
            <Button type="submit" size="icon" aria-label="Enviar" disabled={m.isPending || !texto.trim()}><Send className="h-4 w-4" /></Button>
          </form>
        </div>
      )}
      <Button className="fixed bottom-4 right-4 z-50 rounded-full shadow-lg" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
        <Bot className="h-4 w-4" /> Asistente
      </Button>
    </>
  );
}
