import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const error = vi.fn();
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => error(m) } }));
vi.mock("@/lib/actas", async (original) => ({
  ...(await original<typeof import("@/lib/actas")>()),
  useGuardarActa: () => ({ mutate, isPending: false }),
}));

import { GuardarActa } from "@/components/ActasGuardadas";
import { formatRut, rutValido, type DatosDocumento } from "@/lib/actas";

const datos = (extra: Partial<DatosDocumento> = {}): DatosDocumento => ({
  activoId: "ACT-0003", empresa: "", numero: "ACT-0003-20261229", prestamo: false, fecha: "2026-12-29", devolucion: "",
  motivo: "", recibe: "JIMMY", rut: "12.345.678-5", cargo: "", entrega: "MARCO", equipo: [], condicion: "Nuevo",
  accesorios: [], observaciones: "", compromiso: "", ...extra,
});
const FIRMA = "data:image/png;base64,AAAA";
const boton = (name: string) => screen.getByRole("button", { name });

describe("RUT", () => {
  it("valida el dígito verificador", () => {
    for (const ok of ["12.345.678-5", "123456785", "11111111-1", "10000013-K", "10000013k"]) expect(rutValido(ok)).toBe(true);
    for (const mal of ["12.345.678-9", "123", "", "ABC"]) expect(rutValido(mal)).toBe(false);
  });
  it("le da formato", () => {
    expect(formatRut("123456785")).toBe("12.345.678-5");
    expect(formatRut("7654321k")).toBe("7.654.321-K");
    expect(formatRut(" pasaporte X1 ")).toBe("pasaporte X1");
  });
});

describe("guardar acta", () => {
  beforeEach(() => { mutate.mockReset(); error.mockClear(); });

  it("completa: guarda directo y no permite guardarla dos veces", () => {
    mutate.mockImplementation((_a, o) => o.onSuccess({ id: "x", version: 1 }));
    const { rerender } = render(<GuardarActa datos={datos()} firmaRecibe={FIRMA} firmaEntrega={FIRMA} />);
    fireEvent.click(boton("Guardar acta"));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect((boton("Acta guardada") as HTMLButtonElement).disabled).toBe(true);
    rerender(<GuardarActa datos={datos({ cargo: "BODEGA" })} firmaRecibe={FIRMA} firmaEntrega={FIRMA} />);
    expect((boton("Guardar acta") as HTMLButtonElement).disabled).toBe(false);
  });
  it("sin firma pide confirmación", () => {
    render(<GuardarActa datos={datos()} firmaRecibe={null} firmaEntrega={FIRMA} />);
    fireEvent.click(boton("Guardar acta"));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(boton("Guardar así"));
    expect(mutate).toHaveBeenCalledTimes(1);
  });
  it("rechaza un RUT inválido y un acta sin nombre", () => {
    const { unmount } = render(<GuardarActa datos={datos({ rut: "12.345.678-9" })} firmaRecibe={FIRMA} firmaEntrega={FIRMA} />);
    fireEvent.click(boton("Guardar acta"));
    unmount();
    render(<GuardarActa datos={datos({ recibe: "" })} firmaRecibe={FIRMA} firmaEntrega={FIRMA} />);
    fireEvent.click(boton("Guardar acta"));
    expect(error).toHaveBeenCalledTimes(2);
    expect(mutate).not.toHaveBeenCalled();
  });
});
