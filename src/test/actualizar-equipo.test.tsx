import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const error = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => error(m) } }));
vi.mock("@/lib/inventory", async (original) => ({
  ...(await original<typeof import("@/lib/inventory")>()),
  useUpdateUsuario: () => ({ mutate, isPending: false }),
}));

import { ActualizarUsuarioDialog } from "@/components/ActualizarUsuarioDialog";
import type { Activo } from "@/lib/inventory";

const activo = (extra: Partial<Activo> = {}): Activo => ({
  id: "ACT-0006", tipo: "NOTEBOOK", marca: "DELL", modelo: "VOSTRO 3401", serie: "9KM3L73", nInventario: "6",
  usuario: "YENNY", area: "CONTABILIDAD", ubicacion: "", estado: "OPERATIVO", fechaEntrega: "", garantia: "", so: "",
  ram: "8", disco: "SIN INFORMACIÓN", ip: "", mac: "", responsable: "MARCO", observaciones: "", empresa: "", ...extra,
});
const abrir = (a: Activo) => render(<ActualizarUsuarioDialog activo={a} usuarios={[]} onClose={() => {}} />);
const escribir = (l: string, value: string) => fireEvent.change(screen.getByLabelText(l), { target: { value } });
const guardar = () => fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

describe("actualizar equipo", () => {
  beforeEach(() => { mutate.mockClear(); error.mockClear(); });

  it("guarda la RAM y el disco", () => {
    abrir(activo());
    escribir("RAM (GB)", "16 GB");
    escribir("Disco (GB)", "500");
    guardar();
    expect(mutate.mock.calls[0]![0]).toEqual({ id: "ACT-0006", usuario: "YENNY", area: "CONTABILIDAD", responsable: "MARCO", ram: "16", disco: "500" });
  });
  it("si no se tocan, no se envían", () => {
    abrir(activo());
    escribir("Usuario", "pedro");
    guardar();
    expect(mutate.mock.calls[0]![0]).toEqual({ id: "ACT-0006", usuario: "PEDRO", area: "CONTABILIDAD", responsable: "MARCO" });
  });
  it("rechaza texto que no es un número", () => {
    abrir(activo());
    escribir("Disco (GB)", "1 TB");
    guardar();
    expect(mutate).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });
  it("guarda la IP y repone los puntos", () => {
    abrir(activo({ ip: "192,168.0.333" }));
    escribir("IP", "192168001094");
    guardar();
    expect(mutate.mock.calls[0]![0]).toEqual({ id: "ACT-0006", usuario: "YENNY", area: "CONTABILIDAD", responsable: "MARCO", ip: "192.168.1.94" });
  });
  it("rechaza una IP imposible, pero no bloquea otros cambios si ya venía mala", () => {
    abrir(activo({ ip: "192,168.0.333" }));
    escribir("Usuario", "pedro");
    guardar();
    expect(mutate).toHaveBeenCalledTimes(1);
    escribir("IP", "192.168.0.334");
    guardar();
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalled();
  });
  it("un monitor no muestra RAM ni disco", () => {
    abrir(activo({ tipo: "MONITOR" }));
    expect(screen.queryByLabelText("RAM (GB)")).toBeNull();
    expect(screen.queryByLabelText("Disco (GB)")).toBeNull();
    expect(screen.queryByLabelText("IP")).toBeNull();
  });
});
