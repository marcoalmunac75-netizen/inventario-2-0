import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Firma } from "@/components/ActasGuardadas";
import { FirmaPad } from "@/components/FirmaPad";
import { faltaTabla } from "@/lib/actas";
import { firmaDesdeImagen, useGuardarMiFirma, useMiFirma } from "@/lib/mi-firma";

const igual = (a: string, b: string) => {
  const n = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();
  return !!n(a) && n(a) === n(b);
};

/**
 * Firma de quien entrega. Si es la misma persona que tiene la sesión abierta y guardó su firma,
 * aparece puesta. Con otro nombre se firma a mano: nadie firma por otro.
 */
export function FirmaEntrega({
  userId,
  miNombre,
  nombre,
  label,
  onCambio,
}: {
  userId: string;
  miNombre: string;
  nombre: string;
  label: string;
  onCambio: (png: string | null) => void;
}) {
  const { data: fija } = useMiFirma(userId);
  const guardar = useGuardarMiFirma(userId);
  const [manual, setManual] = useState(false);
  const [trazo, setTrazo] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const esMia = igual(nombre, miNombre);
  const usarFija = !!fija && esMia && !manual;
  const firma = usarFija ? fija : trazo;

  useEffect(() => onCambio(firma), [firma, onCambio]);
  // El recuadro para dibujar vuelve vacío, así que el trazo anterior ya no vale.
  useEffect(() => {
    if (usarFija) setTrazo(null);
  }, [usarFija]);

  const dejarFija = (png: string | null) =>
    guardar.mutate(png, {
      onSuccess: () => {
        setManual(false);
        toast.success(png ? "Tu firma quedó guardada" : "Se quitó tu firma guardada");
      },
      onError: (e) =>
        toast.error(
          faltaTabla(e)
            ? "Falta crear la tabla en la base de datos: ejecuta Firma-fija-tabla.sql en Lovable."
            : "No se pudo guardar la firma. Intenta de nuevo.",
        ),
    });

  const subir = async (f: File | undefined) => {
    if (archivo.current) archivo.current.value = "";
    if (!f) return;
    try {
      dejarFija(await firmaDesdeImagen(f));
    } catch (e) {
      toast.error(
        e instanceof Error && e.message.startsWith("No se distingue")
          ? e.message
          : "No se pudo leer la imagen. Usa un archivo JPG o PNG.",
      );
    }
  };

  const boton = "text-primary underline disabled:opacity-50";
  return (
    <div>
      {usarFija ? (
        <Firma png={fija} nombre={nombre} label={label} />
      ) : (
        <FirmaPad label={label} nombre={nombre} onCambio={setTrazo} />
      )}
      {esMia && (
        <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs print:hidden">
          {usarFija ? (
            <>
              <button type="button" className={boton} onClick={() => setManual(true)}>
                Firmar a mano
              </button>
              <button
                type="button"
                className={boton}
                disabled={guardar.isPending}
                onClick={() => dejarFija(null)}
              >
                Quitar firma guardada
              </button>
            </>
          ) : (
            <>
              {trazo && (
                <button
                  type="button"
                  className={boton}
                  disabled={guardar.isPending}
                  onClick={() => dejarFija(trazo)}
                >
                  Dejar como mi firma fija
                </button>
              )}
              <button
                type="button"
                className={boton}
                disabled={guardar.isPending}
                onClick={() => archivo.current?.click()}
              >
                Subir imagen de mi firma
              </button>
              {fija && (
                <button type="button" className={boton} onClick={() => setManual(false)}>
                  Usar mi firma guardada
                </button>
              )}
            </>
          )}
          <input
            ref={archivo}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            aria-label="Imagen de mi firma"
            onChange={(e) => void subir(e.target.files?.[0])}
          />
        </div>
      )}
    </div>
  );
}
