import type { Activo } from "@/lib/inventory";

/** Estado en que se recibe cada equipo devuelto. */
export type Condicion = "buen-estado" | "con-detalles" | "danado";

export const CONDICIONES: Record<Condicion, { texto: string; estado: string }> = {
  "buen-estado": { texto: "Buen estado", estado: "EN BODEGA" },
  "con-detalles": { texto: "Con detalles (revisar)", estado: "PENDIENTE DE VALIDAR" },
  danado: { texto: "Dañado", estado: "DAÑADO" },
};

/** A quién quedan asignados los equipos devueltos (la convención del inventario). */
export const DESTINO_USUARIO = "BACKUP INFORMATICA";
export const DESTINO_AREA = "INFORMATICA";

export interface ItemDevolucion {
  activo: Activo;
  devuelto: boolean;
  condicion: Condicion;
  observacion: string;
}

export const MOTIVOS = [
  "Término de relación laboral",
  "Cambio de equipo",
  "Cambio de área",
  "Licencia o permiso prolongado",
  "Otro",
] as const;

/** Personas con equipos asignados, de más a menos equipos (sin las cuentas genéricas de TI). */
export function personasConEquipos(list: Activo[]): { nombre: string; cantidad: number }[] {
  const c = new Map<string, number>();
  for (const a of list) {
    const u = a.usuario.trim();
    if (
      !u ||
      /^(BACKUP INFORMATICA|INFORMATICA|SIN INFORMACI[OÓ]N)$/i.test(u) ||
      a.estado === "BAJA"
    )
      continue;
    c.set(u, (c.get(u) ?? 0) + 1);
  }
  return [...c]
    .map(([nombre, cantidad]) => ({ nombre, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre));
}

/** Cambios a registrar en el sistema: solo los equipos marcados como devueltos. */
export function cambiosDevolucion(
  items: ItemDevolucion[],
  usuario = DESTINO_USUARIO,
  area = DESTINO_AREA,
) {
  return items
    .filter((i) => i.devuelto)
    .map((i) => ({ id: i.activo.id, usuario, area, estado: CONDICIONES[i.condicion].estado }));
}
