import { describe, expect, it } from "vitest";
import { cambiosDevolucion, personasConEquipos, type ItemDevolucion } from "@/lib/devolucion";
import type { Activo } from "@/lib/inventory";

const act = (id: string, usuario: string, estado = "OPERATIVO") =>
  ({ id, usuario, estado }) as Activo;

describe("devolución", () => {
  it("lista personas con equipos, sin cuentas genéricas ni dados de baja", () => {
    const p = personasConEquipos([
      act("A", "ANA ROJAS"),
      act("B", "ANA ROJAS "),
      act("C", "PEDRO SOTO"),
      act("D", "BACKUP INFORMATICA"),
      act("E", "INFORMATICA"),
      act("F", "LUIS", "BAJA"),
      act("G", ""),
    ]);
    expect(p).toEqual([
      { nombre: "ANA ROJAS", cantidad: 2 },
      { nombre: "PEDRO SOTO", cantidad: 1 },
    ]);
  });

  it("solo registra los devueltos, con el estado según cómo llegan", () => {
    const items: ItemDevolucion[] = [
      { activo: act("A", "ANA"), devuelto: true, condicion: "buen-estado", observacion: "" },
      {
        activo: act("B", "ANA"),
        devuelto: true,
        condicion: "danado",
        observacion: "pantalla rota",
      },
      { activo: act("C", "ANA"), devuelto: true, condicion: "con-detalles", observacion: "" },
      { activo: act("D", "ANA"), devuelto: false, condicion: "buen-estado", observacion: "" },
    ];
    expect(cambiosDevolucion(items)).toEqual([
      { id: "A", usuario: "BACKUP INFORMATICA", area: "INFORMATICA", estado: "EN BODEGA" },
      { id: "B", usuario: "BACKUP INFORMATICA", area: "INFORMATICA", estado: "DAÑADO" },
      {
        id: "C",
        usuario: "BACKUP INFORMATICA",
        area: "INFORMATICA",
        estado: "PENDIENTE DE VALIDAR",
      },
    ]);
  });
});
