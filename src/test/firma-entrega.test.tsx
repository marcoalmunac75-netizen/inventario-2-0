import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
let fija: string | null = "data:image/png;base64,FIJA";
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/FirmaPad", () => ({
  FirmaPad: ({ onCambio }: { onCambio: (s: string) => void }) => <button onClick={() => onCambio("data:image/png;base64,MANO")}>dibujar</button>,
}));
vi.mock("@/lib/mi-firma", async (o) => ({
  ...(await o<typeof import("@/lib/mi-firma")>()),
  useMiFirma: () => ({ data: fija }),
  useGuardarMiFirma: () => ({ mutate, isPending: false }),
}));

import { FirmaEntrega } from "@/components/FirmaEntrega";
import { tinta } from "@/lib/mi-firma";

const onCambio = vi.fn();
const ver = (nombre: string) => <FirmaEntrega userId="u" miNombre="Marco Almuna" nombre={nombre} label="Entrega" onCambio={onCambio} />;

describe("firma fija de quien entrega", () => {
  beforeEach(() => { mutate.mockReset(); onCambio.mockClear(); fija = "data:image/png;base64,FIJA"; });

  it("aparece puesta y se quita si el nombre es de otra persona", () => {
    const { rerender } = render(ver("MARCO  ALMUNA"));
    expect(onCambio).toHaveBeenLastCalledWith("data:image/png;base64,FIJA");
    rerender(ver("OTRA PERSONA"));
    expect(onCambio).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText("Subir imagen de mi firma")).toBeNull();
  });
  it("se puede firmar a mano y volver a la guardada sin que quede el trazo", () => {
    const { rerender } = render(ver("MARCO ALMUNA"));
    fireEvent.click(screen.getByText("Firmar a mano"));
    fireEvent.click(screen.getByText("dibujar"));
    expect(onCambio).toHaveBeenLastCalledWith("data:image/png;base64,MANO");
    fireEvent.click(screen.getByText("Usar mi firma guardada"));
    expect(onCambio).toHaveBeenLastCalledWith("data:image/png;base64,FIJA");
    rerender(ver("OTRA PERSONA"));
    expect(onCambio).toHaveBeenLastCalledWith(null);
  });
  it("sin firma guardada permite dejar fija la que se dibuja", () => {
    fija = null;
    render(ver("MARCO ALMUNA"));
    fireEvent.click(screen.getByText("dibujar"));
    fireEvent.click(screen.getByText("Dejar como mi firma fija"));
    expect(mutate.mock.calls[0]![0]).toBe("data:image/png;base64,MANO");
  });
  it("separa la tinta del papel", () => {
    expect(tinta(255, 255, 255)).toBe(0);
    expect(tinta(200, 200, 200)).toBe(0);
    expect(tinta(20, 30, 90)).toBe(255);
    expect(tinta(0, 0, 0, 0)).toBe(0);
  });
});
