import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const error = vi.fn();
const info = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => error(m), info: (m: string) => info(m) } }));
vi.mock("@/lib/inventory", async (original) => ({
  ...(await original<typeof import("@/lib/inventory")>()),
  useActualizarDesdeActa: () => ({ mutate, isPending: false }),
}));

import { ActualizarRegistros } from "@/components/ActualizarRegistros";
import { cambiosDesdeActa, type DatosActa } from "@/lib/acta";
import type { Activo } from "@/lib/inventory";

const activo = (extra: Partial<Activo> = {}): Activo => ({
  id: "ACT-0003", tipo: "MONITOR", marca: "LG", modelo: "LG", serie: "24MP58VQ-P", nInventario: "3",
  usuario: "DAVID", area: "BODEGA REPUESTOS", ubicacion: "BODEGA SANTIAGO", estado: "PENDIENTE DE VALIDAR",
  fechaEntrega: "SIN INFORMACIÓN", garantia: "", so: "", ram: "", disco: "", ip: "", mac: "", responsable: "DAVID",
  observaciones: "", empresa: "", ...extra,
});
const datos = (extra: Partial<DatosActa> = {}): DatosActa => ({
  recibe: "Jimmy Fernandez ", cargo: "bodega repuestos", fecha: "2026-12-29", condicion: "Usado en buen estado", prestamo: false, ...extra,
});
const resumen = (a: Activo, d: DatosActa) => Object.fromEntries(cambiosDesdeActa(a, d).map((c) => [c.campo, c.despues]));

describe("actualizar registros desde el acta", () => {
  beforeEach(() => { mutate.mockClear(); error.mockClear(); info.mockClear(); });

  it("asignación: cambia solo lo distinto", () => {
    expect(resumen(activo(), datos())).toEqual({ usuario: "JIMMY FERNANDEZ", responsable: "JIMMY FERNANDEZ", estado: "OPERATIVO", fechaEntrega: "2026-12-29" });
  });
  it("préstamo: mantiene al responsable y queda en PRÉSTAMO", () => {
    const r = resumen(activo(), datos({ prestamo: true }));
    expect(r["estado"]).toBe("PRÉSTAMO");
    expect(r["responsable"]).toBeUndefined();
  });
  it("no pisa GESTION CAMBIO DE EQUIPO ni borra datos con campos vacíos", () => {
    const r = resumen(activo({ estado: "GESTION CAMBIO DE EQUIPO" }), datos({ cargo: "" }));
    expect(r["estado"]).toBeUndefined();
    expect(r["area"]).toBeUndefined();
  });
  it("la misma fecha en otro formato no es un cambio", () => {
    expect(resumen(activo({ fechaEntrega: "29/12/2026" }), datos())["fechaEntrega"]).toBeUndefined();
  });
  it("pide confirmación antes de guardar", () => {
    render(<ActualizarRegistros activo={activo()} datos={datos()} />);
    fireEvent.click(screen.getByRole("button", { name: "Actualizar registros" }));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(mutate.mock.calls[0]![0].id).toBe("ACT-0003");
    expect(mutate.mock.calls[0]![0].cambios).toHaveLength(4);
  });
  it("sin nombre no guarda, y si está al día lo dice", () => {
    const { unmount } = render(<ActualizarRegistros activo={activo()} datos={datos({ recibe: " " })} />);
    fireEvent.click(screen.getByRole("button", { name: "Actualizar registros" }));
    expect(error).toHaveBeenCalled();
    unmount();
    const al_dia = activo({ usuario: "JIMMY FERNANDEZ", responsable: "JIMMY FERNANDEZ", estado: "OPERATIVO", fechaEntrega: "2026-12-29" });
    render(<ActualizarRegistros activo={al_dia} datos={datos()} />);
    fireEvent.click(screen.getByRole("button", { name: "Actualizar registros" }));
    expect(info).toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });
});
