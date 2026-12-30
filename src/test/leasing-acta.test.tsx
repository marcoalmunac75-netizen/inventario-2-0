import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, search }: { children: React.ReactNode; search?: object }) => <a href={JSON.stringify(search)}>{children}</a>,
}));
vi.mock("@/lib/inventory", async (o) => ({
  ...(await o<typeof import("@/lib/inventory")>()),
  useInventory: () => [{ id: "ACT-0400", serie: "INV-1" }],
}));
vi.mock("@/lib/actas", async (o) => ({
  ...(await o<typeof import("@/lib/actas")>()),
  useActas: () => ({ data: [{ id: "u1", activoId: "LEA-ABC1", fecha: "2026-12-30", recibe: "ANA", firmada: true, numero: "", version: 1 }] }),
}));

import { DocumentoActa } from "@/components/ActasGuardadas";
import type { DatosDocumento } from "@/lib/actas";
import { EquiposLeasing } from "@/components/EquiposLeasing";
import { contratoVacio, equipoVacio } from "@/components/LeasingDialog";
import { equipoPorId, idLeasing } from "@/lib/leasing";

const eq = (serie: string, garantia = "") => ({ ...equipoVacio(), marca: "DELL", modelo: "X", serie, garantia });

describe("leasing: garantía y acta", () => {
  it("asocia el acta por la serie y usa el inventario si el equipo ya está ahí", () => {
    render(<EquiposLeasing equipos={[eq("abc-1", "2099-01-01"), eq("INV1", "2020-01-01")]} isAdmin />);
    expect(screen.getByText("Ver acta 30-12-2026").getAttribute("href")).toContain("u1");
    expect(screen.getByText("Hacer acta").getAttribute("href")).toContain("ACT-0400");
    expect(screen.getByText("Vigente")).toBeTruthy();
    expect(screen.getByText("Vencida")).toBeTruthy();
  });
  it("sin ser administrador no muestra actas", () => {
    render(<EquiposLeasing equipos={[eq("abc-1")]} isAdmin={false} />);
    expect(screen.queryByText("Acta de entrega")).toBeNull();
    expect(screen.queryByText(/acta/i)).toBeNull();
  });
  it("encuentra el equipo y prefiere el contrato en curso", () => {
    const c = (id: number, termino: string) => ({ ...contratoVacio(), id, inicio: "2020-01-01", termino, equipos: [eq("ABC1")] });
    expect(equipoPorId([c(1, "2021-01-01"), c(2, "2099-01-01")], idLeasing("abc-1"))?.contrato.id).toBe(2);
    expect(equipoPorId([], "LEA-X")).toBeNull();
  });
});

describe("documento del acta", () => {
  const d: DatosDocumento = {
    activoId: "LEA-1", empresa: "", numero: "N", prestamo: false, fecha: "2026-12-30", devolucion: "", motivo: "", recibe: "ANA",
    rut: "", cargo: "", entrega: "", equipo: [], condicion: "Nuevo", accesorios: [], observaciones: "", compromiso: "",
  };
  it("de leasing muestra el título y el contrato; una antigua queda igual", () => {
    const { unmount } = render(<DocumentoActa d={{ ...d, leasing: "LLANGAR · Contrato N° 1" }} firmas={null} />);
    expect(screen.getByText("ACTA DE ENTREGA DE EQUIPO EN LEASING")).toBeTruthy();
    expect(screen.getByText(/LLANGAR · Contrato N° 1/)).toBeTruthy();
    unmount();
    render(<DocumentoActa d={d} firmas={null} />);
    expect(screen.getByText("ACTA DE ENTREGA DE EQUIPO")).toBeTruthy();
    expect(screen.queryByText("EQUIPO EN LEASING")).toBeNull();
  });
});
