import { sinDato } from "@/lib/calidad";
import { formatFecha, parseFecha, type Activo } from "@/lib/inventory";

export interface DatosActa {
  recibe: string;
  cargo: string;
  /** AAAA-MM-DD */
  fecha: string;
  condicion: string;
  prestamo: boolean;
}

export type CampoActa = "usuario" | "area" | "responsable" | "estado" | "fechaEntrega";
export interface CambioActa {
  campo: CampoActa;
  label: string;
  antes: string;
  despues: string;
}

/** Estados que dejan de tener sentido cuando el equipo se entrega a una persona. */
const SE_VUELVE_OPERATIVO = ["EN BODEGA", "PRÉSTAMO", "PENDIENTE DE VALIDAR", "EQUIPO NUEVO"];

function estadoSegunActa(actual: string, d: DatosActa): string {
  if (d.prestamo) return "PRÉSTAMO";
  if (d.condicion === "Nuevo") return "EQUIPO NUEVO";
  if (d.condicion === "Reacondicionado") return "REACONDICIONADO";
  // Un equipo usado conserva estados como GESTION CAMBIO DE EQUIPO o DAÑADO.
  return sinDato(actual) || SE_VUELVE_OPERATIVO.includes(actual) ? "OPERATIVO" : actual;
}

/** Qué cambia en el inventario al aplicar el acta. Los campos vacíos del acta no borran nada. */
export function cambiosDesdeActa(activo: Activo, d: DatosActa): CambioActa[] {
  const recibe = d.recibe.trim().toUpperCase();
  const cambios: CambioActa[] = [];
  const poner = (campo: CampoActa, label: string, despues: string) => {
    if (despues && despues !== activo[campo])
      cambios.push({ campo, label, antes: activo[campo], despues });
  };
  poner("usuario", "Usuario", recibe);
  poner("area", "Área", d.cargo.trim().toUpperCase());
  // En un préstamo el equipo sigue a cargo de quien ya era responsable.
  if (!d.prestamo) poner("responsable", "Responsable", recibe);
  poner("estado", "Estado", estadoSegunActa(activo.estado, d));
  if (parseFecha(activo.fechaEntrega) !== d.fecha)
    poner("fechaEntrega", "Fecha de entrega", d.fecha);
  return cambios.map((c) =>
    c.campo === "fechaEntrega" ? { ...c, antes: formatFecha(parseFecha(c.antes) ?? c.antes) } : c,
  );
}

/** Valor para mostrar: la fecha guardada es AAAA-MM-DD, pero se lee DD-MM-AAAA. */
export const mostrar = (c: CambioActa) =>
  c.campo === "fechaEntrega" ? formatFecha(c.despues) : c.despues;
