import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const error = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => error(m) } }));
vi.mock("@/lib/inventory", async (o) => ({ ...(await o<typeof import("@/lib/inventory")>()), useInventory: () => [] }));
vi.mock("@/lib/leasing", async (o) => ({
  ...(await o<typeof import("@/lib/leasing")>()),
  useAgregarEquipoLeasing: () => ({ mutate, isPending: false }),
}));

import { AgregarEquipoLeasing } from "@/components/AgregarEquipoLeasing";
import { contratoVacio, equipoVacio } from "@/components/LeasingDialog";

const contrato = {
  ...contratoVacio(), id: 1, proveedor: "LLANGAR", numero: "1", empresa: "VIS SPA",
  equipos: [{ ...equipoVacio(), marca: "DELL", modelo: "3450", serie: "YA-1" }],
};
const escribir = (l: string, v: string) => fireEvent.change(screen.getByLabelText(l), { target: { value: v } });
const abrir = () => render(<AgregarEquipoLeasing contrato={contrato} contratos={[contrato]} onClose={() => {}} />);

describe("agregar equipo de leasing", () => {
  beforeEach(() => { mutate.mockReset(); error.mockClear(); });

  it("guarda en mayúsculas y parte con la empresa del contrato", () => {
    abrir();
    escribir("Marca *", "dell"); escribir("Modelo *", "latitude  3450"); escribir("N° de serie *", " abc1 "); escribir("Usuario asignado", "ana perez");
    fireEvent.click(screen.getByRole("button", { name: "Guardar equipo" }));
    expect(mutate.mock.calls[0]![0].equipo).toMatchObject({ marca: "DELL", modelo: "LATITUDE 3450", serie: "ABC1", empresa: "VIS SPA", usuario: "ANA PEREZ" });
  });
  it("no acepta datos faltantes ni una serie repetida en leasing", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Guardar equipo" }));
    escribir("Marca *", "dell"); escribir("Modelo *", "3450");
    fireEvent.click(screen.getByRole("button", { name: "Guardar equipo" }));
    escribir("N° de serie *", "ya1");
    fireEvent.click(screen.getByRole("button", { name: "Guardar equipo" }));
    expect(error).toHaveBeenCalledTimes(3);
    expect(mutate).not.toHaveBeenCalled();
  });
  it("guardar y agregar otro conserva marca, modelo y empresa", () => {
    mutate.mockImplementation((_a, o) => o.onSuccess());
    abrir();
    escribir("Marca *", "dell"); escribir("Modelo *", "3450"); escribir("N° de serie *", "x1"); escribir("Usuario asignado", "ana");
    fireEvent.click(screen.getByRole("button", { name: "Guardar y agregar otro" }));
    const v = (l: string) => (screen.getByLabelText(l) as HTMLInputElement).value;
    expect([v("Marca *"), v("Modelo *"), v("N° de serie *"), v("Usuario asignado")]).toEqual(["DELL", "3450", "", ""]);
  });
});
