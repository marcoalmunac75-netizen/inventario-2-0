import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUpdateUsuario, type Activo } from "@/lib/inventory";
import { ipEstandar, sinDato } from "@/lib/calidad";
import { TIPOS_COMPUTADOR } from "@/lib/renovacion";

/** Lo que se muestra al abrir: los "SIN INFORMACIÓN" aparecen como campo vacío. */
const inicial = (v: string) => (sinDato(v) ? "" : v);
/** "16 gb" → "16". */
const limpiar = (v: string) => v.trim().replace(/\s*gb$/i, "");
const esGb = (v: string) => v === "" || /^\d+([.,]\d+)?$/.test(v);

export function ActualizarUsuarioDialog({ activo, usuarios, onClose }: { activo: Activo | null; usuarios: string[]; onClose: () => void }) {
  const [usuario, setUsuario] = useState("");
  const [area, setArea] = useState("");
  const [responsable, setResponsable] = useState("");
  const [ram, setRam] = useState("");
  const [disco, setDisco] = useState("");
  const [ip, setIp] = useState("");
  const upd = useUpdateUsuario();
  const navigate = useNavigate();

  useEffect(() => {
    if (activo) {
      setUsuario(activo.usuario);
      setArea(activo.area);
      setResponsable(activo.responsable);
      setRam(inicial(activo.ram));
      setDisco(inicial(activo.disco));
      setIp(inicial(activo.ip));
    }
  }, [activo]);

  // La RAM y el disco solo corresponden a computadores, no a monitores ni impresoras.
  const esComputador = !!activo && TIPOS_COMPUTADOR.includes(activo.tipo.trim().toUpperCase());

  const conIp = !!activo && activo.tipo.trim().toUpperCase() !== "MONITOR";

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activo) return;
    // Solo se envían si se modificaron, para no tocar el dato original al cambiar de usuario.
    const hardware: { ram?: string; disco?: string; ip?: string } = {};
    if (esComputador && ram !== inicial(activo.ram)) hardware.ram = limpiar(ram);
    if (esComputador && disco !== inicial(activo.disco)) hardware.disco = limpiar(disco);
    if (!esGb(hardware.ram ?? "") || !esGb(hardware.disco ?? "")) {
      toast.error("RAM y disco van en GB y solo con números. Por ejemplo, 1 TB es 1000.");
      return;
    }
    if (conIp && ip !== inicial(activo.ip)) {
      const corregida = ip.trim() ? ipEstandar(ip) : "";
      if (corregida === null) {
        toast.error("La IP no es válida. Son cuatro números de 0 a 255 separados por puntos, como 192.168.1.94.");
        return;
      }
      hardware.ip = corregida;
    }
    const nuevoUsuario = usuario.trim().toUpperCase();
    upd.mutate(
      { id: activo.id, usuario: nuevoUsuario, area: area.trim().toUpperCase(), responsable: responsable.trim().toUpperCase(), ...hardware },
      {
        onSuccess: () => {
          const id = activo.id;
          // El acta solo tiene sentido cuando el equipo cambia de manos.
          const cambioUsuario = nuevoUsuario !== activo.usuario.trim().toUpperCase();
          toast.success(
            `${id} actualizado`,
            cambioUsuario
              ? { action: { label: "Generar acta", onClick: () => navigate({ to: "/acta", search: { id } }) } }
              : undefined,
          );
          onClose();
        },
        onError: () => toast.error("No se pudo actualizar el equipo"),
      },
    );
  };

  return (
    <Dialog open={!!activo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Actualizar equipo · {activo?.id}</DialogTitle>
        </DialogHeader>
        {activo && (
          <form onSubmit={guardar} className="space-y-3">
            <p className="text-sm text-muted-foreground">{activo.tipo} · {activo.marca} {activo.modelo} · {activo.serie || "sin serie"}</p>
            <div className="grid gap-1.5">
              <Label htmlFor="u-usuario">Usuario</Label>
              <Input id="u-usuario" list="u-usuarios" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="u-area">Área</Label>
              <Input id="u-area" value={area} onChange={(e) => setArea(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="u-resp">Responsable</Label>
              <Input id="u-resp" list="u-usuarios" value={responsable} onChange={(e) => setResponsable(e.target.value)} />
            </div>
            {esComputador && (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="u-ram">RAM (GB)</Label>
                  <Input id="u-ram" inputMode="numeric" placeholder="Ej. 16" value={ram} onChange={(e) => setRam(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="u-disco">Disco (GB)</Label>
                  <Input id="u-disco" inputMode="numeric" placeholder="Ej. 500" value={disco} onChange={(e) => setDisco(e.target.value)} />
                </div>
              </div>
            )}
            {conIp && (
              <div className="grid gap-1.5">
                <Label htmlFor="u-ip">IP</Label>
                <Input id="u-ip" placeholder="Ej. 192.168.1.94" value={ip} onChange={(e) => setIp(e.target.value)} />
              </div>
            )}
            <datalist id="u-usuarios">{usuarios.map((v) => <option key={v} value={v} />)}</datalist>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={upd.isPending}>Guardar</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
