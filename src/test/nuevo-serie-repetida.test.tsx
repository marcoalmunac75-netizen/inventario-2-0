import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// jsdom no trae ResizeObserver, que usa el checkbox dentro de un formulario.
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const mutate = vi.fn();
const lista = [
  { id: "ACT-0112", tipo: "NOTEBOOK", marca: "LENOVO", modelo: "81N7", serie: "MP1J7G8X", usuario: "PAULINA", estado: "OPERATIVO", area: "", responsable: "", ram: "8", disco: "", ip: "" },
  { id: "ACT-0200", tipo: "MONITOR", marca: "LG", modelo: "LG", serie: "SIN INFORMACIÓN", usuario: "ANA", estado: "OPERATIVO", area: "", responsable: "", ram: "", disco: "", ip: "" },
];
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(), createFileRoute: () => (o: unknown) => ({ options: o }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/AppHeader", () => ({ PageTitle: () => null }));
vi.mock("@/lib/inventory", async (original) => ({
  ...(await original<typeof import("@/lib/inventory")>()),
  useInventory: () => lista,
  useAddActivo: () => ({ mutate }),
  useUpdateUsuario: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { Route } from "@/routes/_authenticated/nuevo";

const Nuevo = (Route as unknown as { options: { component: ComponentType } }).options.component;
const llenar = (serie: string) => {
  const { container } = render(<Nuevo />);
  const campo = (id: string, value: string) => fireEvent.change(container.querySelector(`#${id}`)!, { target: { value } });
  campo("marca", "LENOVO");
  campo("serie", serie);
  return campo;
};
const guardar = () => fireEvent.click(screen.getByRole("button", { name: "Guardar activo" }));

describe("nuevo activo con serie repetida", () => {
  beforeEach(() => mutate.mockClear());

  it.each(["mp1j7g8x", " MP1J-7G8X", "NB-MP1J7G8X"])("avisa y no guarda: %s", (s) => {
    llenar(s);
    expect(screen.getByRole("alert").textContent).toContain("ACT-0112");
    guardar();
    expect(mutate).not.toHaveBeenCalled();
  });
  it("permite crearlo si se confirma, y vuelve a preguntar si la serie cambia", () => {
    const campo = llenar("MP1J7G8X");
    fireEvent.click(screen.getByRole("checkbox"));
    campo("serie", "MP1J-7G8X");
    guardar();
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    guardar();
    expect(mutate).toHaveBeenCalledTimes(1);
  });
  it("abre la actualización del equipo existente", () => {
    llenar("MP1J7G8X");
    fireEvent.click(screen.getByRole("button", { name: "Actualizar ACT-0112" }));
    expect(screen.getByText(/Actualizar equipo · ACT-0112/)).toBeTruthy();
  });
  it.each(["NUEVA123", "SIN INFORMACIÓN"])("no avisa con %s", (s) => {
    llenar(s);
    expect(screen.queryByRole("alert")).toBeNull();
    guardar();
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
